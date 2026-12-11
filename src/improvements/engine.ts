import { generateText } from "ai";
import type { Env } from "../env";
import { loadRestaurantConfig } from "../config";
import { Db } from "../db/client";
import { ImprovementsRepo } from "../db/improvements";
import { KbRepo } from "../db/kb";
import { deleteKbVectors, indexKbDocument } from "../kb/index";
import { createModel } from "../llm/provider";

const MAX_ACTIVE_LESSONS = 15;

const BOT_BLOCKED_RE =
  /(no tengo esa informaci[oó]n|no encontr[eé]|no lo tenemos|inconveniente t[eé]cnico|comunicar[aá]n contigo|no estoy seguro|no pude)/i;

function hasAnyLlmKey(env: Env, cfgApiKey?: string): boolean {
  return Boolean(
    (cfgApiKey && cfgApiKey.trim()) ||
      env.OPENAI_API_KEY ||
      env.ANTHROPIC_API_KEY ||
      env.GOOGLE_API_KEY,
  );
}

function summarizeSnippet(text: string, maxLen = 140): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

async function draftLessonWithLlm(
  env: Env,
  cfg: Awaited<ReturnType<typeof loadRestaurantConfig>>,
  userQuestion: string,
  ownerAnswer: string,
): Promise<{ title: string; content: string } | null> {
  if (!hasAnyLlmKey(env, cfg.llmApiKey)) return null;
  try {
    const resolved = createModel(env, {
      provider: cfg.llmProvider,
      model: cfg.llmModel,
      apiKey: cfg.llmApiKey,
    });
    const res = await generateText({
      model: resolved.model,
      system:
        "Eres un auditor de calidad para un bot de restaurante. Redacta UNA regla breve y accionable en español para que el bot mejore en futuras conversaciones basándose en cómo respondió el encargado. Responde SOLO JSON válido: {\"title\":\"...\",\"content\":\"...\"}.",
      prompt: `Pregunta del cliente: ${userQuestion}\nRespuesta del humano del restaurante: ${ownerAnswer}`,
    });
    const raw = (res.text ?? "").trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(raw) as { title?: string; content?: string };
    if (parsed.title?.trim() && parsed.content?.trim()) {
      return {
        title: parsed.title.trim().slice(0, 140),
        content: parsed.content.trim().slice(0, 300),
      };
    }
  } catch {
    // fallback determinístico si falla el LLM
  }
  return null;
}

async function draftKbWithLlm(
  env: Env,
  cfg: Awaited<ReturnType<typeof loadRestaurantConfig>>,
  userQuestion: string,
  ownerAnswer?: string,
): Promise<{ title: string; content: string } | null> {
  if (!hasAnyLlmKey(env, cfg.llmApiKey)) return null;
  try {
    const resolved = createModel(env, {
      provider: cfg.llmProvider,
      model: cfg.llmModel,
      apiKey: cfg.llmApiKey,
    });
    const res = await generateText({
      model: resolved.model,
      system:
        "Redacta una entrada corta y clara para la Base de Conocimiento (KB) de un restaurante en español. Si no conoces un dato concreto (como un precio o dirección faltante), déjalo indicado entre corchetes [COMPLETAR]. Responde SOLO JSON válido: {\"title\":\"...\",\"content\":\"...\"}.",
      prompt: `Consulta donde el bot se bloqueó: ${userQuestion}${
        ownerAnswer ? `\nRespuesta que dio el dueño: ${ownerAnswer}` : ""
      }`,
    });
    const raw = (res.text ?? "").trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(raw) as { title?: string; content?: string };
    if (parsed.title?.trim() && parsed.content?.trim()) {
      return {
        title: parsed.title.trim().slice(0, 120),
        content: parsed.content.trim().slice(0, 1500),
      };
    }
  } catch {
    // fallback determinístico
  }
  return null;
}

export async function detectImprovements(
  env: Env,
  lookbackDays = 14,
  now = Date.now(),
): Promise<{ created: number; lessons: number; knowledge: number }> {
  const db = new Db(env.DB);
  const repo = new ImprovementsRepo(db);
  const cfg = await loadRestaurantConfig(env);
  const sinceMs = now - lookbackDays * 24 * 3600_000;

  let lessonsCreated = 0;
  let knowledgeCreated = 0;

  // 1. Intervenciones humanas recientes -> Lecciones para el prompt
  const ownerRows = await db.all<{
    conversation_id: string;
    content: string;
    created_at: number;
    display_name: string | null;
    channel: string;
    channel_user_id: string;
  }>(
    `SELECT m.conversation_id, m.content, m.created_at, c.display_name, c.channel, c.channel_user_id
     FROM messages m
     INNER JOIN conversations c ON c.id = m.conversation_id
     WHERE m.role = 'owner' AND m.created_at >= ?
     ORDER BY m.created_at DESC
     LIMIT 25`,
    [sinceMs],
  );

  const seenOwnerConvs = new Set<string>();
  for (const row of ownerRows) {
    if (seenOwnerConvs.has(row.conversation_id)) continue;
    seenOwnerConvs.add(row.conversation_id);

    if (await repo.existsForSource("leccion", row.conversation_id)) continue;

    const prevUser = await db.first<{ content: string }>(
      `SELECT content FROM messages
       WHERE conversation_id = ? AND role = 'user' AND created_at <= ?
       ORDER BY created_at DESC LIMIT 1`,
      [row.conversation_id, row.created_at],
    );

    const userQ = prevUser?.content?.trim() || "Consulta del cliente";
    const ownerA = row.content.trim();
    if (ownerA.length < 4) continue;

    const llmDraft = await draftLessonWithLlm(env, cfg, userQ, ownerA);
    const title =
      llmDraft?.title ||
      `Responder proactivamente ante consultas como: "${summarizeSnippet(userQ, 65)}"`;
    const content =
      llmDraft?.content ||
      `Cuando un cliente pregunte algo similar a "${summarizeSnippet(userQ, 90)}", responde siguiendo este criterio del encargado: "${summarizeSnippet(ownerA, 180)}".`;

    const who = row.display_name || `${row.channel}:${row.channel_user_id}`;
    await repo.create({
      kind: "leccion",
      title,
      content,
      evidence: `De tu intervención en la conversación con ${who}.`,
      sourceConversationId: row.conversation_id,
      needsHumanInput: false,
    });
    lessonsCreated++;
  }

  // 2. Bloqueos / tickets o respuestas donde el bot no supo responder -> Conocimiento
  const blockedConvs = await db.all<{
    conversation_id: string;
    display_name: string | null;
    channel: string;
    channel_user_id: string;
    reason: string | null;
    bot_reply: string | null;
    created_at: number;
  }>(
    `SELECT c.id as conversation_id, c.display_name, c.channel, c.channel_user_id,
            t.reason as reason,
            (SELECT content FROM messages m2 WHERE m2.conversation_id = c.id AND m2.role = 'assistant' ORDER BY m2.created_at DESC LIMIT 1) as bot_reply,
            c.last_message_at as created_at
     FROM conversations c
     LEFT JOIN tickets t ON t.conversation_id = c.id
     WHERE c.last_message_at >= ?
     ORDER BY c.last_message_at DESC
     LIMIT 30`,
    [sinceMs],
  );

  for (const conv of blockedConvs) {
    const hasTicket = Boolean(conv.reason);
    const botUncertain = Boolean(conv.bot_reply && BOT_BLOCKED_RE.test(conv.bot_reply));
    if (!hasTicket && !botUncertain) continue;

    if (await repo.existsForSource("conocimiento", conv.conversation_id)) continue;

    const lastUser = await db.first<{ content: string }>(
      `SELECT content FROM messages
       WHERE conversation_id = ? AND role = 'user'
       ORDER BY created_at DESC LIMIT 1`,
      [conv.conversation_id],
    );
    const ownerFollowup = await db.first<{ content: string }>(
      `SELECT content FROM messages
       WHERE conversation_id = ? AND role = 'owner'
       ORDER BY created_at DESC LIMIT 1`,
      [conv.conversation_id],
    );

    const userQ = lastUser?.content?.trim() || conv.reason || "Consulta sin respuesta";
    const ownerAns = ownerFollowup?.content?.trim();
    const llmDraft = await draftKbWithLlm(env, cfg, userQ, ownerAns);

    const title =
      llmDraft?.title ||
      (conv.reason ? `Atención: ${summarizeSnippet(conv.reason, 70)}` : `Tema: ${summarizeSnippet(userQ, 65)}`);
    const content =
      llmDraft?.content ||
      (ownerAns
        ? `Ante consultas sobre "${summarizeSnippet(userQ, 90)}", el restaurante responde: ${ownerAns}`
        : `Un cliente preguntó: "${summarizeSnippet(userQ, 140)}". [COMPLETAR aquí la respuesta oficial del restaurante para que el bot pueda responder automáticamente].`);

    await repo.create({
      kind: "conocimiento",
      title,
      content,
      evidence: hasTicket
        ? `Se generó ticket humano (${conv.reason}) porque el bot no pudo resolverlo.`
        : `1 cliente preguntó esto y el bot no supo responder con seguridad.`,
      sourceConversationId: conv.conversation_id,
      // Si el dueño ya dio la respuesta en el chat, está completa; si falta dato, queda en cola manual
      needsHumanInput: !ownerAns && content.includes("[COMPLETAR"),
    });
    knowledgeCreated++;
  }

  return {
    created: lessonsCreated + knowledgeCreated,
    lessons: lessonsCreated,
    knowledge: knowledgeCreated,
  };
}

export async function applyImprovement(
  env: Env,
  id: string,
  appliedBy: "admin" | "copilot" = "admin",
): Promise<{ ok: boolean; error?: string }> {
  const db = new Db(env.DB);
  const repo = new ImprovementsRepo(db);
  const item = await repo.getById(id);
  if (!item) return { ok: false, error: "Mejora no encontrada" };
  if (item.status === "applied") return { ok: true };

  if (item.kind === "leccion") {
    // Las lecciones modifican el comportamiento del bot: siempre requieren revisión humana,
    // incluso cuando el modo copiloto está activo.
    if (appliedBy === "copilot") {
      return {
        ok: false,
        error: "Las lecciones requieren aprobación manual del administrador.",
      };
    }
    const active = await repo.listActiveLessons(MAX_ACTIVE_LESSONS + 1);
    if (active.length >= MAX_ACTIVE_LESSONS) {
      return {
        ok: false,
        error: `Ya tienes ${MAX_ACTIVE_LESSONS} lecciones activas en el prompt. Revierte una antes de aplicar otra.`,
      };
    }
    await repo.markApplied(item.id, appliedBy, null);
    return { ok: true };
  }

  // kind === 'conocimiento' -> crear documento en kb_documents e indexar
  const kbRepo = new KbRepo(db);
  const doc = await kbRepo.upsert({
    title: item.title,
    content: item.content,
  });
  await indexKbDocument(env, doc);
  await repo.markApplied(item.id, appliedBy, doc.id);
  return { ok: true };
}

export async function revertImprovement(env: Env, id: string): Promise<void> {
  const db = new Db(env.DB);
  const repo = new ImprovementsRepo(db);
  const item = await repo.getById(id);
  if (!item) return;

  if (item.kind === "conocimiento" && item.applied_kb_doc_id) {
    const kbRepo = new KbRepo(db);
    const doc = await kbRepo.getById(item.applied_kb_doc_id);
    if (doc) {
      await deleteKbVectors(env, doc.id, doc.chunk_count);
      await kbRepo.remove(doc.id);
    }
  }

  await repo.markReverted(id);
}

export async function runCopilotAutoApply(env: Env): Promise<{ applied: number }> {
  const cfg = await loadRestaurantConfig(env);
  if (cfg.improvementsMode !== "copilot") {
    return { applied: 0 };
  }

  const repo = new ImprovementsRepo(new Db(env.DB));
  const pending = await repo.listPending(30);
  let applied = 0;

  for (const item of pending) {
    if (item.needs_human_input === 1) continue;
    // Las lecciones nunca se auto-aplican: pueden alterar el prompt del bot.
    if (item.kind === "leccion") continue;
    const res = await applyImprovement(env, item.id, "copilot");
    if (res.ok) applied++;
  }
  return { applied };
}
