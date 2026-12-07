import { Db } from "./db/client";

export const SPAM_SNOOZE_MS = 60 * 60_000;
export const DAILY_CAP_SNOOZE_MS = 12 * 3600_000;

const SPAM_LOOKBACK = 5;
const SPAM_PREVIOUS_MATCHES = 2; // + mensaje entrante = 3 idénticos en los últimos 5

export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const OPT_OUT_REGEX =
  /\b(no,?\s*gracias|ya no|no me interesa|no quiero nada|no quiero m[aá]s|no molestar|dejar de recibir)\b/i;

export function isOptOut(text: string): boolean {
  return OPT_OUT_REGEX.test(text);
}

const HANDOFF_KEYWORDS: { pattern: RegExp; label: string }[] = [
  { pattern: /\b(hablar con (alguien|un humano|una persona|asesor|encargado))\b/i, label: "hablar_con_humano" },
  { pattern: /\b(persona real|atenci[oó]n humana|p[aá]same con)\b/i, label: "hablar_con_humano" },
  { pattern: /\b(gerente|administrador|supervisor)\b/i, label: "gerente" },
  { pattern: /\b(queja|reclamo|p[eé]simo servicio|mala atenci[oó]n)\b/i, label: "queja" },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchHandoffKeyword(text: string, customKeywords: string[] = []): string | null {
  for (const item of HANDOFF_KEYWORDS) {
    if (item.pattern.test(text)) return item.label;
  }
  if (customKeywords.length > 0) {
    const normText = normalizeText(text);
    for (const rawKw of customKeywords) {
      const trimmed = rawKw.trim();
      const normKw = normalizeText(trimmed);
      if (!normKw) continue;
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(normKw)}($|[^a-z0-9])`, "i");
      if (re.test(normText)) return trimmed;
    }
  }
  return null;
}

export async function isRepeatSpam(
  db: Db,
  conversationId: string,
  incomingText: string,
): Promise<boolean> {
  const norm = normalizeText(incomingText);
  if (norm.length < 2) return false;
  const recent = await db.all<{ content: string }>(
    `SELECT content FROM messages
     WHERE conversation_id = ? AND role = 'user'
     ORDER BY created_at DESC LIMIT ?`,
    [conversationId, SPAM_LOOKBACK],
  );
  const matches = recent.filter((r) => normalizeText(r.content) === norm).length;
  return matches >= SPAM_PREVIOUS_MATCHES;
}

export async function isOverDailyCap(
  db: Db,
  conversationId: string,
  cap = 50,
  now = Date.now(),
): Promise<boolean> {
  const row = await db.first<{ n: number }>(
    `SELECT COUNT(*) as n FROM messages
     WHERE conversation_id = ? AND role = 'user' AND created_at > ?`,
    [conversationId, now - 24 * 3600_000],
  );
  return (row?.n ?? 0) >= cap;
}
