import { Db } from "./client";

export interface KbDocumentRow {
  id: string;
  title: string;
  content: string;
  chunk_count: number;
  created_at: number;
  updated_at: number;
}

export class KbRepo {
  constructor(private readonly db: Db) {}

  async listAll(): Promise<KbDocumentRow[]> {
    return this.db.all<KbDocumentRow>(
      "SELECT * FROM kb_documents ORDER BY updated_at DESC",
    );
  }

  async getById(id: string): Promise<KbDocumentRow | null> {
    return this.db.first<KbDocumentRow>(
      "SELECT * FROM kb_documents WHERE id = ?",
      [id],
    );
  }

  async upsert(input: {
    id?: string;
    title: string;
    content: string;
    chunkCount?: number;
  }): Promise<KbDocumentRow> {
    const id = input.id || crypto.randomUUID();
    const now = Date.now();
    await this.db.run(
      `INSERT INTO kb_documents (id, title, content, chunk_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         content = excluded.content,
         chunk_count = excluded.chunk_count,
         updated_at = excluded.updated_at`,
      [id, input.title.trim(), input.content.trim(), input.chunkCount ?? 0, now, now],
    );
    const row = await this.db.first<KbDocumentRow>(
      "SELECT * FROM kb_documents WHERE id = ?",
      [id],
    );
    if (!row) throw new Error("No se pudo guardar documento KB");
    return row;
  }

  async updateChunkCount(id: string, chunkCount: number): Promise<void> {
    await this.db.run(
      "UPDATE kb_documents SET chunk_count = ?, updated_at = ? WHERE id = ?",
      [chunkCount, Date.now(), id],
    );
  }

  async remove(id: string): Promise<void> {
    await this.db.run("DELETE FROM kb_documents WHERE id = ?", [id]);
  }

  async searchTextFallback(query: string, limit = 4): Promise<KbDocumentRow[]> {
    const docs = await this.listAll();
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    if (terms.length === 0) return docs.slice(0, limit);

    return docs
      .map((doc) => {
        const hay = `${doc.title} ${doc.content}`.toLowerCase();
        const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
        return { doc, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item) => item.doc);
  }
}
