import type { Env } from "../env";
import { Db } from "../db/client";
import { KbRepo } from "../db/kb";

const EMBEDDING_MODEL = "@cf/baai/bge-base-en-v1.5"; // 768 dimensiones
const CHUNK_SIZE = 600;
const CHUNK_OVERLAP = 80;
const VECTOR_BATCH = 50;

export function chunkText(text: string): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (clean.length <= CHUNK_SIZE) return [clean];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + CHUNK_SIZE);
    if (end < clean.length) {
      const breakAt = clean.lastIndexOf("\n", end);
      const spaceAt = clean.lastIndexOf(" ", end);
      if (breakAt > start + CHUNK_SIZE * 0.5) end = breakAt;
      else if (spaceAt > start + CHUNK_SIZE * 0.5) end = spaceAt;
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

export async function indexKbDocument(
  env: Env,
  doc: { id: string; title: string; content: string },
): Promise<number> {
  const chunks = chunkText(doc.content);
  const repo = new KbRepo(new Db(env.DB));

  if (!env.AI || !env.KB || chunks.length === 0) {
    await repo.updateChunkCount(doc.id, chunks.length);
    return chunks.length;
  }

  for (let i = 0; i < chunks.length; i += VECTOR_BATCH) {
    const slice = chunks.slice(i, i + VECTOR_BATCH);
    const res = (await env.AI.run(EMBEDDING_MODEL as any, {
      text: slice.map((c) => `${doc.title}\n${c}`),
    })) as { data?: number[][] };
    const embeddings = res?.data ?? [];

    const vectors: VectorizeVector[] = slice
      .map((content, idx) => {
        const values = embeddings[idx];
        if (!values) return null;
        return {
          id: `${doc.id}::${i + idx}`,
          values,
          metadata: {
            docId: doc.id,
            title: doc.title,
            content,
          },
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);

    if (vectors.length > 0) {
      await env.KB.upsert(vectors);
    }
  }

  await repo.updateChunkCount(doc.id, chunks.length);
  return chunks.length;
}

export async function deleteKbVectors(
  env: Env,
  docId: string,
  chunkCount: number,
): Promise<void> {
  if (!env.KB || chunkCount <= 0) return;
  const ids = Array.from({ length: chunkCount }, (_, i) => `${docId}::${i}`);
  try {
    await env.KB.deleteByIds(ids);
  } catch (e) {
    console.warn("[kb] deleteByIds failed:", e instanceof Error ? e.message : String(e));
  }
}

export async function reindexAllKb(env: Env): Promise<{ docs: number; chunks: number }> {
  const docs = await new KbRepo(new Db(env.DB)).listAll();
  let totalChunks = 0;
  for (const doc of docs) {
    totalChunks += await indexKbDocument(env, doc);
  }
  return { docs: docs.length, chunks: totalChunks };
}

export async function searchKnowledgeBase(
  env: Env,
  query: string,
  topK = 4,
): Promise<{ title: string; content: string; score: number }[]> {
  if (env.AI && env.KB) {
    try {
      const emb = (await env.AI.run(EMBEDDING_MODEL as any, { text: [query] })) as {
        data?: number[][];
      };
      const vec = emb?.data?.[0];
      if (vec) {
        const matches = await env.KB.query(vec, { topK, returnMetadata: "all" });
        const results = (matches.matches ?? [])
          .filter((m) => m.score >= 0.35)
          .map((m) => ({
            title: String(m.metadata?.title ?? "Base de conocimiento"),
            content: String(m.metadata?.content ?? ""),
            score: m.score,
          }))
          .filter((r) => r.content.length > 0);
        if (results.length > 0) return results;
      }
    } catch (e) {
      console.warn("[kb] vectorize fallback to D1:", e instanceof Error ? e.message : String(e));
    }
  }

  const fallbackDocs = await new KbRepo(new Db(env.DB)).searchTextFallback(query, topK);
  return fallbackDocs.map((d) => ({
    title: d.title,
    content: d.content.slice(0, 800),
    score: 0.7,
  }));
}
