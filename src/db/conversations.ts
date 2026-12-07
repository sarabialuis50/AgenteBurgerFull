import { Db } from "./client";

export interface ConversationRow {
  id: string;
  channel: string;
  channel_user_id: string;
  display_name: string | null;
  started_at: number;
  last_message_at: number;
  paused_until: number | null;
  open_ticket_id: string | null;
  no_followup: number;
  metadata: string | null;
}

export interface ConversationMetadata {
  tags?: string[];
  [key: string]: unknown;
}

export function parseMetadata(raw: string | null | undefined): ConversationMetadata {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export class ConversationsRepo {
  constructor(private readonly db: Db) {}

  async getById(id: string): Promise<ConversationRow | null> {
    return this.db.first<ConversationRow>(
      "SELECT * FROM conversations WHERE id = ?",
      [id],
    );
  }

  async getByChannelUser(channel: string, channelUserId: string): Promise<ConversationRow | null> {
    return this.db.first<ConversationRow>(
      "SELECT * FROM conversations WHERE channel = ? AND channel_user_id = ?",
      [channel, channelUserId],
    );
  }

  async getOrCreate(
    channel: string,
    channelUserId: string,
    displayName?: string | null,
  ): Promise<ConversationRow> {
    const existing = await this.getByChannelUser(channel, channelUserId);
    if (existing) {
      if (displayName && displayName !== existing.display_name) {
        await this.db.run(
          "UPDATE conversations SET display_name = ? WHERE id = ?",
          [displayName, existing.id],
        );
        return { ...existing, display_name: displayName };
      }
      return existing;
    }

    const id = crypto.randomUUID();
    const now = Date.now();
    await this.db.run(
      `INSERT INTO conversations (id, channel, channel_user_id, display_name, started_at, last_message_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(channel, channel_user_id) DO NOTHING`,
      [id, channel, channelUserId, displayName ?? null, now, now],
    );

    const row = await this.getByChannelUser(channel, channelUserId);
    if (!row) {
      throw new Error("No se pudo crear ni recuperar la conversación");
    }
    return row;
  }

  async touchLastMessage(id: string, at = Date.now()): Promise<void> {
    await this.db.run(
      "UPDATE conversations SET last_message_at = ? WHERE id = ?",
      [at, id],
    );
  }

  async isPaused(id: string, now = Date.now()): Promise<boolean> {
    const row = await this.db.first<{ paused_until: number | null }>(
      "SELECT paused_until FROM conversations WHERE id = ?",
      [id],
    );
    return Boolean(row?.paused_until && row.paused_until > now);
  }

  async pause(id: string, minutes: number, ticketId?: string): Promise<number> {
    const until = Date.now() + minutes * 60_000;
    if (ticketId !== undefined) {
      await this.db.run(
        "UPDATE conversations SET paused_until = ?, open_ticket_id = ? WHERE id = ?",
        [until, ticketId, id],
      );
    } else {
      await this.db.run(
        "UPDATE conversations SET paused_until = ? WHERE id = ?",
        [until, id],
      );
    }
    return until;
  }

  async resume(id: string): Promise<void> {
    await this.db.run(
      "UPDATE conversations SET paused_until = NULL, open_ticket_id = NULL WHERE id = ?",
      [id],
    );
  }

  async markNoFollowup(id: string): Promise<void> {
    await this.db.run(
      "UPDATE conversations SET no_followup = 1 WHERE id = ?",
      [id],
    );
  }

  async setTags(id: string, tags: string[]): Promise<void> {
    const row = await this.getById(id);
    const meta = parseMetadata(row?.metadata);
    const clean = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
    meta.tags = clean;
    await this.db.run(
      "UPDATE conversations SET metadata = ? WHERE id = ?",
      [JSON.stringify(meta), id],
    );
  }

  async listRecent(limit = 50, channel?: string): Promise<ConversationRow[]> {
    if (channel && channel !== "all") {
      return this.db.all<ConversationRow>(
        "SELECT * FROM conversations WHERE channel = ? ORDER BY last_message_at DESC LIMIT ?",
        [channel, limit],
      );
    }
    return this.db.all<ConversationRow>(
      "SELECT * FROM conversations ORDER BY last_message_at DESC LIMIT ?",
      [limit],
    );
  }
}
