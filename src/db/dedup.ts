import { Db } from "./client";

const DEDUP_TTL_MS = 10 * 60_000;

/**
 * Registra un message_id entrante. Devuelve `true` si es nuevo y `false` si ya
 * se había visto dentro de la ventana de 10 minutos.
 */
export async function claimMessageId(
  db: Db,
  messageId: string | undefined | null,
  channel: string,
  now = Date.now(),
): Promise<boolean> {
  if (!messageId) return true;
  const existing = await db.first<{ expires_at: number }>(
    "SELECT expires_at FROM message_dedup WHERE message_id = ?",
    [messageId],
  );
  if (existing && existing.expires_at > now) {
    return false;
  }
  const expiresAt = now + DEDUP_TTL_MS;
  await db.run(
    `INSERT INTO message_dedup (message_id, channel, expires_at)
     VALUES (?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET expires_at = excluded.expires_at, channel = excluded.channel`,
    [messageId, channel, expiresAt],
  );
  return true;
}

export async function purgeExpiredDedup(db: Db, now = Date.now()): Promise<number> {
  const res = await db.run(
    "DELETE FROM message_dedup WHERE expires_at < ?",
    [now],
  );
  return res.meta?.changes ?? 0;
}
