import { Db } from "./db/client";

export interface WhatsAppUsageCounts {
  usedMonth: number;
  usedBeforeTodayInMonth: number;
  usedToday: number;
  used30d: number;
}

export interface WhatsAppUsageStats {
  freeLimit: number;
  unitCostUsd: number;
  usedMonth: number;
  freeRemaining: number;
  overageMonth: number;
  usedToday: number;
  billableToday: number;
  todayCostUsd: number;
  used30d: number;
  billable30d: number;
  cost30dUsd: number;
  monthCostUsd: number;
}

export function calculateWhatsAppUsage(
  counts: WhatsAppUsageCounts,
  opts?: { freeLimit?: number; unitCostUsd?: number },
): WhatsAppUsageStats {
  const freeLimit = Math.max(0, opts?.freeLimit ?? 1000);
  const unitCostUsd = Math.max(0, opts?.unitCostUsd ?? 0.0125);

  const usedMonth = Math.max(0, counts.usedMonth);
  const freeRemaining = Math.max(0, freeLimit - usedMonth);
  const overageMonth = Math.max(0, usedMonth - freeLimit);

  const usedToday = Math.max(0, counts.usedToday);
  const beforeToday = Math.max(0, counts.usedBeforeTodayInMonth);
  // Mensajes de hoy que exceden los 1,000 gratis del mes
  const billableToday =
    Math.max(0, beforeToday + usedToday - freeLimit) -
    Math.max(0, beforeToday - freeLimit);

  const used30d = Math.max(0, counts.used30d);
  const billable30d = Math.max(0, used30d - freeLimit);

  return {
    freeLimit,
    unitCostUsd,
    usedMonth,
    freeRemaining,
    overageMonth,
    usedToday,
    billableToday,
    todayCostUsd: billableToday * unitCostUsd,
    used30d,
    billable30d,
    cost30dUsd: billable30d * unitCostUsd,
    monthCostUsd: overageMonth * unitCostUsd,
  };
}

/** Inicio del mes calendario actual en la zona horaria dada (en ms UTC). */
export function startOfMonthMs(timezone: string, now = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(now));
    const y = Number(parts.find((p) => p.type === "year")?.value);
    const m = Number(parts.find((p) => p.type === "month")?.value);
    if (Number.isFinite(y) && Number.isFinite(m)) {
      return Date.UTC(y, m - 1, 1, 0, 0, 0, 0);
    }
  } catch {
    // fallback UTC
  }
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
}

export async function getWhatsAppUsage(
  db: Db,
  opts: { freeLimit?: number; unitCostUsd?: number; timezone?: string },
  now = Date.now(),
): Promise<WhatsAppUsageStats> {
  const monthStart = startOfMonthMs(opts.timezone || "America/Bogota", now);
  const since24h = now - 24 * 3600_000;
  const since30d = now - 30 * 24 * 3600_000;

  const row = await db.first<{
    used_month: number | null;
    used_before_today: number | null;
    used_today: number | null;
    used_30d: number | null;
  }>(
    `SELECT
       SUM(CASE WHEN m.created_at >= ? THEN 1 ELSE 0 END) as used_month,
       SUM(CASE WHEN m.created_at >= ? AND m.created_at < ? THEN 1 ELSE 0 END) as used_before_today,
       SUM(CASE WHEN m.created_at >= ? THEN 1 ELSE 0 END) as used_today,
       SUM(CASE WHEN m.created_at >= ? THEN 1 ELSE 0 END) as used_30d
     FROM messages m
     INNER JOIN conversations c ON c.id = m.conversation_id
     WHERE c.channel = 'whatsapp'
       AND m.role IN ('assistant', 'owner')
       AND m.created_at >= ?`,
    [monthStart, monthStart, since24h, since24h, since30d, Math.min(monthStart, since30d)],
  );

  return calculateWhatsAppUsage(
    {
      usedMonth: row?.used_month ?? 0,
      usedBeforeTodayInMonth: row?.used_before_today ?? 0,
      usedToday: row?.used_today ?? 0,
      used30d: row?.used_30d ?? 0,
    },
    opts,
  );
}
