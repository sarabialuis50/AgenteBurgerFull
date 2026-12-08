import { Db } from "./client";

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  now?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Rate limit de ventana fija respaldado en D1 (tabla web_rate_limits).
 * Es suficientemente atómico para formularios y endpoints públicos; la
 * comprobación y el incremento no están en una sola transacción.
 */
export async function hitRateLimit(
  db: Db,
  key: string,
  opts: RateLimitOptions,
): Promise<RateLimitResult> {
  const now = opts.now ?? Date.now();
  const row = await db.first<{ count: number; window_start: number }>(
    "SELECT count, window_start FROM web_rate_limits WHERE key = ?",
    [key],
  );

  if (!row || row.window_start > now || now - row.window_start >= opts.windowMs) {
    await db.run(
      `INSERT INTO web_rate_limits (key, count, window_start)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start`,
      [key, now],
    );
    return { allowed: true, remaining: Math.max(0, opts.max - 1), retryAfterMs: 0 };
  }

  if (row.count >= opts.max) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, opts.windowMs - (now - row.window_start)),
    };
  }

  await db.run("UPDATE web_rate_limits SET count = count + 1 WHERE key = ?", [key]);
  return { allowed: true, remaining: Math.max(0, opts.max - row.count - 1), retryAfterMs: 0 };
}

export async function clearRateLimit(db: Db, key: string): Promise<void> {
  await db.run("DELETE FROM web_rate_limits WHERE key = ?", [key]);
}
