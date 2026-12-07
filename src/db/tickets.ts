import { Db } from "./client";

export interface TicketRow {
  id: string;
  conversation_id: string;
  reason: string;
  summary: string | null;
  status: string;
  created_at: number;
  resolved_at: number | null;
}

export class TicketsRepo {
  constructor(private readonly db: Db) {}

  async create(input: {
    conversationId: string;
    reason: string;
    summary?: string | null;
  }): Promise<string> {
    const id = crypto.randomUUID();
    await this.db.run(
      `INSERT INTO tickets (id, conversation_id, reason, summary, status, created_at)
       VALUES (?, ?, ?, ?, 'abierto', ?)`,
      [id, input.conversationId, input.reason, input.summary ?? null, Date.now()],
    );
    return id;
  }

  async resolve(id: string): Promise<void> {
    await this.db.run(
      "UPDATE tickets SET status = 'resuelto', resolved_at = ? WHERE id = ?",
      [Date.now(), id],
    );
  }

  async listOpen(limit = 50): Promise<TicketRow[]> {
    return this.db.all<TicketRow>(
      "SELECT * FROM tickets WHERE status = 'abierto' ORDER BY created_at DESC LIMIT ?",
      [limit],
    );
  }

  async countOpen(): Promise<number> {
    const row = await this.db.first<{ n: number }>(
      "SELECT COUNT(*) as n FROM tickets WHERE status = 'abierto'",
    );
    return row?.n ?? 0;
  }
}

export async function logKeywordHit(
  db: Db,
  conversationId: string,
  keyword: string,
): Promise<void> {
  await db.run(
    "INSERT INTO keyword_hits (id, conversation_id, keyword, created_at) VALUES (?, ?, ?, ?)",
    [crypto.randomUUID(), conversationId, keyword.toLowerCase(), Date.now()],
  );
}

export async function createLead(
  db: Db,
  input: {
    conversationId: string;
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    interest?: string | null;
  },
): Promise<string> {
  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO leads (id, conversation_id, name, phone, email, interest, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'nuevo', ?)`,
    [
      id,
      input.conversationId,
      input.name ?? null,
      input.phone ?? null,
      input.email ?? null,
      input.interest ?? null,
      Date.now(),
    ],
  );
  return id;
}
