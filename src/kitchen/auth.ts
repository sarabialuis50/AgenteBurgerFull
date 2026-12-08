import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { resolveAdminUser } from "../admin/auth";
import { userCan } from "../admin/permissions";
import { hmacSha256Hex, timingSafeEqual } from "../channels/crypto";
import type { RestaurantConfig } from "../config";
import type { KitchenStation } from "../db/orders";
import type { Env } from "../env";
import { escapeHtml } from "../public/privacy";

const SESSION_TTL_MS = 16 * 3600_000;

export function kitchenCookieName(station: KitchenStation): string {
  return station === "cocina_oculta" ? "kitchen_session_cocina_oculta" : "kitchen_session_cocina_local";
}

export function kitchenLockCookieName(station: KitchenStation): string {
  return station === "cocina_oculta" ? "kitchen_locked_cocina_oculta" : "kitchen_locked_cocina_local";
}

export function kitchenCookiePath(station: KitchenStation): string {
  return station === "cocina_oculta" ? "/cocina/oculta" : "/cocina/local";
}

function signingSecret(env: Env, station: KitchenStation, pin: string): string {
  const base = env.APP_SECRET?.trim() || env.DASHBOARD_PASSWORD?.trim();
  if (!base) {
    throw new Error("Falta APP_SECRET o DASHBOARD_PASSWORD para firmar la sesión de cocina");
  }
  return `${base}:${station}:${pin}`;
}

export async function signKitchenToken(
  env: Env,
  station: KitchenStation,
  pin: string,
  exp: number,
): Promise<string> {
  const sig = await hmacSha256Hex(signingSecret(env, station, pin), `${station}:${exp}`);
  return `${exp}.${sig}`;
}

export async function verifyKitchenToken(
  env: Env,
  station: KitchenStation,
  pin: string,
  token: string | undefined,
  now = Date.now(),
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = await hmacSha256Hex(signingSecret(env, station, pin), `${station}:${exp}`);
  return timingSafeEqual(expected, parts[1]);
}

export function expectedKitchenPin(station: KitchenStation, cfg: RestaurantConfig): string {
  return station === "cocina_oculta" ? cfg.kitchenOcultaPin : cfg.kitchenLocalPin;
}

export async function isKitchenAuthorized(
  c: Context<{ Bindings: Env }>,
  station: KitchenStation,
  cfg: RestaurantConfig,
): Promise<boolean> {
  const pin = expectedKitchenPin(station, cfg);
  const token = getCookie(c, kitchenCookieName(station));
  if (await verifyKitchenToken(c.env, station, pin, token)) {
    return true;
  }
  if (getCookie(c, kitchenLockCookieName(station)) === "1") {
    return false;
  }
  const user = await resolveAdminUser(c);
  if (!user) return false;
  const required = station === "cocina_oculta" ? "kds-oculta" : "kds-local";
  return userCan(user, required);
}

export async function setKitchenSessionCookie(
  c: Context<{ Bindings: Env }>,
  station: KitchenStation,
  pin: string,
): Promise<void> {
  const exp = Date.now() + SESSION_TTL_MS;
  const token = await signKitchenToken(c.env, station, pin, exp);
  deleteCookie(c, kitchenLockCookieName(station), { path: kitchenCookiePath(station) });
  setCookie(c, kitchenCookieName(station), token, {
    httpOnly: true,
    sameSite: "Lax",
    path: kitchenCookiePath(station),
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: new URL(c.req.url).protocol === "https:",
  });
}

export function clearKitchenSessionCookie(c: Context<{ Bindings: Env }>, station: KitchenStation): void {
  const path = kitchenCookiePath(station);
  deleteCookie(c, kitchenCookieName(station), { path });
  setCookie(c, kitchenLockCookieName(station), "1", {
    httpOnly: true,
    sameSite: "Lax",
    path,
    maxAge: 86400,
  });
}

export function renderKitchenPinPage(
  station: KitchenStation,
  restaurantName: string,
  error?: string,
): string {
  const isOculta = station === "cocina_oculta";
  const title = isOculta ? "Cocina Oculta · Domicilios" : "Cocina Local · Mesas y Recoger";
  const subtitle = isOculta
    ? "Pantalla exclusiva de preparación y despacho de domicilios."
    : "Pantalla de comandas en mesa, pedidos para recoger, salón y reservas.";
  const accent = isOculta ? "bg-orange-500 hover:bg-orange-400 text-stone-950" : "bg-emerald-500 hover:bg-emerald-400 text-stone-950";
  const badgeCls = isOculta
    ? "bg-orange-500/15 text-orange-300 border-orange-500/40"
    : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40";
  const action = `${kitchenCookiePath(station)}/login`;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Acceso ${escapeHtml(title)} · ${escapeHtml(restaurantName)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen flex items-center justify-center p-4">
  <div class="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-6 space-y-5 shadow-xl">
    <div class="space-y-2 text-center">
      <span class="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${badgeCls}">
        ${escapeHtml(restaurantName)}
      </span>
      <h1 class="text-xl font-bold text-stone-100">${escapeHtml(title)}</h1>
      <p class="text-xs text-stone-400">${escapeHtml(subtitle)}</p>
    </div>

    ${error ? `<div class="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 text-center">${escapeHtml(error)}</div>` : ""}

    <form method="POST" action="${action}" class="space-y-3">
      <div>
        <label class="text-xs text-stone-400 block mb-1">PIN de estación</label>
        <input name="pin" type="password" inputmode="numeric" autofocus required placeholder="Ingresa tu PIN" class="w-full h-11 px-4 rounded-xl bg-stone-950 border border-stone-700 text-center text-lg font-mono tracking-widest text-stone-100 focus:outline-none focus:border-orange-500" />
      </div>
      <button type="submit" class="w-full h-11 rounded-xl font-bold text-xs uppercase tracking-wider cursor-pointer transition ${accent}">
        Ingresar a Pantalla de Cocina
      </button>
    </form>

    <div class="text-center pt-1">
      <a href="/admin/overview" class="text-[11px] text-stone-500 hover:text-stone-300 transition">← Volver al Panel Admin</a>
    </div>
  </div>
</body>
</html>`;
}
