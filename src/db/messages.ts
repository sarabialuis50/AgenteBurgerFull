import { Db } from "./client";

export type MessageRole = "user" | "assistant" | "owner" | "tool";

export interface MessageRow {
  id: string;
  conversation_id: string;
  role: MessageRole;
  content: string;
  tool_calls: string | null;
  model_used: string | null;
  input_tokens: number;
  output_tokens: number;
  created_at: number;
}

export interface AppendMessageInput {
  conversationId: string;
  role: MessageRole;
  content: string;
  toolCalls?: unknown;
  modelUsed?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  createdAt?: number;
}

export class MessagesRepo {
  constructor(private readonly db: Db) {}

  async append(input: AppendMessageInput): Promise<string> {
    const id = crypto.randomUUID();
    const now = input.createdAt ?? Date.now();
    await this.db.run(
      `INSERT INTO messages (id, conversation_id, role, content, tool_calls, model_used, input_tokens, output_tokens, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.conversationId,
        input.role,
        input.content,
        input.toolCalls !== undefined ? JSON.stringify(input.toolCalls) : null,
        input.modelUsed ?? null,
        input.inputTokens ?? 0,
        input.outputTokens ?? 0,
        now,
      ],
    );
    return id;
  }

  async lastN(conversationId: string, limit = 20): Promise<MessageRow[]> {
    const rows = await this.db.all<MessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [conversationId, limit],
    );
    return rows.reverse();
  }

  async since(conversationId: string, sinceMs: number): Promise<MessageRow[]> {
    return this.db.all<MessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = ? AND created_at > ? AND role IN ('assistant', 'owner')
       ORDER BY created_at ASC`,
      [conversationId, sinceMs],
    );
  }

  async lastReplyAt(conversationId: string): Promise<number | null> {
    const row = await this.db.first<{ last_at: number | null }>(
      `SELECT MAX(created_at) as last_at
       FROM messages
       WHERE conversation_id = ? AND role IN ('assistant', 'owner')`,
      [conversationId],
    );
    return row?.last_at ?? null;
  }

  async purgeOlderThan(cutoffMs: number): Promise<number> {
    const res = await this.db.run(
      "DELETE FROM messages WHERE created_at < ?",
      [cutoffMs],
    );
    return res.meta?.changes ?? 0;
  }
}
