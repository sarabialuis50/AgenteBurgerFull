export const DEFAULT_TIMEZONE = "America/Bogota";

/** Valida que una cadena sea una zona IANA aceptada por Intl. */
export function isValidTimezone(timezone: string | undefined | null): boolean {
  const value = timezone?.trim();
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/** Devuelve la zona recibida si es válida; si no, la zona por defecto. */
export function normalizeTimezone(timezone: string | undefined | null): string {
  const value = timezone?.trim();
  return value && isValidTimezone(value) ? value : DEFAULT_TIMEZONE;
}

function timezoneOffsetMs(timezone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  const hour = get("hour") === 24 ? 0 : get("hour");
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    hour,
    get("minute"),
    get("second"),
  );
  return asUtc - date.getTime();
}

/** Fecha YYYY-MM-DD correspondiente a "hoy" en la zona indicada. */
export function todayIso(timezone: string, now = new Date()): string {
  const tz = normalizeTimezone(timezone);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Milisegundos epoch del inicio del día actual en la zona indicada.
 * Se usa para que los contadores "de hoy" no dependan de la medianoche UTC.
 */
export function startOfDayMs(timezone: string, now = new Date()): number {
  const tz = normalizeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");

  const utcMidnightGuess = Date.UTC(get("year"), get("month") - 1, get("day"));
  const offsetAtGuess = timezoneOffsetMs(tz, new Date(utcMidnightGuess));
  return utcMidnightGuess - offsetAtGuess;
}
