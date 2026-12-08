import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Env } from "../env";
import { hmacSha256Hex, timingSafeEqual } from "../channels/crypto";
import { Db } from "../db/client";
import { AdminUsersRepo, toSessionUser } from "../db/users";
import {
  ALL_SECTION_KEYS,
  firstAllowedHref,
  sectionForPath,
  userCan,
  type AdminSessionUser,
} from "./permissions";
import { escapeHtml } from "../public/privacy";

export const ADMIN_USERNAME = "admin";
const SESSION_COOKIE = "admin_session";
const LOGOUT_COOKIE = "admin_logged_out";
const SESSION_TTL_MS = 12 * 3600_000;

export const SUPER_ADMIN_USER: AdminSessionUser = {
  id: ADMIN_USERNAME,
  username: ADMIN_USERNAME,
  displayName: "Administrador",
  roleLabel: "Super Admin",
  isSuperAdmin: true,
  permissions: [...ALL_SECTION_KEYS],
};

function decodeBase64(b64: string): string | null {
  try {
    if (typeof atob === "function") return atob(b64);
    return Buffer.from(b64, "base64").toString("utf-8");
  } catch {
    return null;
  }
}

export function parseBasicCredentials(
  headerValue: string | null | undefined,
): { user: string; pass: string } | null {
  if (!headerValue) return null;
  const m = /^Basic\s+(.+)$/i.exec(headerValue.trim());
  if (!m) return null;
  const decoded = decodeBase64(m[1].trim());
  if (!decoded) return null;
  const sep = decoded.indexOf(":");
  if (sep === -1) return null;
  return {
    user: decoded.slice(0, sep),
    pass: decoded.slice(sep + 1),
  };
}

export function checkBasicCredentials(
  headerValue: string | null | undefined,
  password: string | undefined,
): boolean {
  if (!password) return false;
  const creds = parseBasicCredentials(headerValue);
  if (!creds) return false;
  return timingSafeEqual(creds.user, ADMIN_USERNAME) && timingSafeEqual(creds.pass, password);
}

async function signSessionToken(secret: string, subId: string, exp: number): Promise<string> {
  const sig = await hmacSha256Hex(secret, `${subId}:${exp}`);
  return `${subId}.${exp}.${sig}`;
}

async function verifySessionToken(
  token: string | undefined,
  secret: string | undefined,
  now = Date.now(),
): Promise<{ subId: string } | null> {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length === 3) {
    const [subId, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!subId || !Number.isFinite(exp) || exp < now) return null;
    const expected = await hmacSha256Hex(secret, `${subId}:${exp}`);
    return timingSafeEqual(expected, sig) ? { subId } : null;
  }
  if (parts.length === 2) {
    const exp = Number(parts[0]);
    if (!Number.isFinite(exp) || exp < now) return null;
    const expected = await hmacSha256Hex(secret, `admin:${exp}`);
    return timingSafeEqual(expected, parts[1]) ? { subId: ADMIN_USERNAME } : null;
  }
  return null;
}

export async function setAdminSessionCookie(
  c: Context<{ Bindings: Env }>,
  user: AdminSessionUser,
): Promise<void> {
  const secret = c.env.APP_SECRET?.trim() || c.env.DASHBOARD_PASSWORD;
  if (!secret) return;
  const exp = Date.now() + SESSION_TTL_MS;
  const token = await signSessionToken(secret, user.id, exp);
  deleteCookie(c, LOGOUT_COOKIE, { path: "/" });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: new URL(c.req.url).protocol === "https:",
  });
}

export function clearAdminSession(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/admin" });
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  setCookie(c, LOGOUT_COOKIE, "1", {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 86400,
  });
}

export async function resolveAdminUser(
  c: Context<{ Bindings: Env }>,
): Promise<AdminSessionUser | null> {
  const pass = c.env.DASHBOARD_PASSWORD;
  if (!pass) return null;

  const cookieToken = getCookie(c, SESSION_COOKIE);
  const sessionSecret = c.env.APP_SECRET?.trim() || pass;
  const verified = await verifySessionToken(cookieToken, sessionSecret);
  if (verified) {
    if (verified.subId === ADMIN_USERNAME) {
      return SUPER_ADMIN_USER;
    }
    try {
      const row = await new AdminUsersRepo(new Db(c.env.DB)).getById(verified.subId);
      if (row && row.active === 1) {
        return toSessionUser(row);
      }
    } catch {
      // Si aún no existe la tabla o falla D1, la cookie de sub-usuario no autentica
    }
  }

  if (getCookie(c, LOGOUT_COOKIE) === "1") {
    return null;
  }

  const creds = parseBasicCredentials(c.req.header("Authorization"));
  if (!creds) return null;
  if (timingSafeEqual(creds.user, ADMIN_USERNAME) && timingSafeEqual(creds.pass, pass)) {
    return SUPER_ADMIN_USER;
  }

  try {
    const row = await new AdminUsersRepo(new Db(c.env.DB)).verifyCredentials(creds.user, creds.pass);
    if (row) return toSessionUser(row);
  } catch {
    // Tabla de usuarios opcional antes de primera inicialización
  }
  return null;
}

export async function isAdminAuthenticated(c: Context<{ Bindings: Env }>): Promise<boolean> {
  return Boolean(await resolveAdminUser(c));
}

export function getCurrentAdminUser(c: Context<{ Bindings: Env }>): AdminSessionUser | undefined {
  return c.get("adminUser" as never) as AdminSessionUser | undefined;
}

export function renderAdminLoginPage(
  restaurantName: string,
  opts: { error?: string; next?: string; username?: string } = {},
): string {
  const safeNext =
    opts.next && opts.next.startsWith("/") && !opts.next.startsWith("//")
      ? opts.next
      : "/admin";

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Iniciar sesión · ${escapeHtml(restaurantName)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen flex items-center justify-center p-4">
  <div class="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-6 space-y-5 shadow-2xl">
    <div class="text-center space-y-2">
      <div class="w-11 h-11 rounded-xl bg-orange-600/20 border border-orange-500/40 flex items-center justify-center mx-auto text-orange-400 font-mono font-bold text-base">
        &gt;_
      </div>
      <div class="text-[10px] font-mono uppercase tracking-[0.16em] text-stone-400">${escapeHtml(restaurantName)}</div>
      <h1 class="text-xl font-bold text-stone-100">Acceso al Panel</h1>
      <p class="text-xs text-stone-400">Ingresa con tu usuario asignado o como administrador.</p>
    </div>

    ${
      opts.error
        ? `<div class="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 text-center">${escapeHtml(opts.error)}</div>`
        : ""
    }

    <form method="POST" action="/admin/login" class="space-y-3.5">
      <input type="hidden" name="next" value="${escapeHtml(safeNext)}" />
      <div>
        <label class="text-xs text-stone-400 block mb-1">Usuario</label>
        <input name="username" type="text" autocomplete="username" autofocus required
          value="${escapeHtml(opts.username || "")}"
          placeholder="admin o tu usuario"
          class="w-full h-10 px-3.5 rounded-xl bg-stone-950 border border-stone-700 text-sm text-stone-100 focus:outline-none focus:border-orange-500" />
      </div>
      <div>
        <label class="text-xs text-stone-400 block mb-1">Contraseña</label>
        <input name="password" type="password" autocomplete="current-password" required
          placeholder="••••••••"
          class="w-full h-10 px-3.5 rounded-xl bg-stone-950 border border-stone-700 text-sm text-stone-100 focus:outline-none focus:border-orange-500" />
      </div>
      <button type="submit" class="w-full h-10 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs uppercase tracking-wider cursor-pointer transition">
        Ingresar al Panel
      </button>
    </form>
  </div>
</body>
</html>`;
}

export function renderForbiddenPage(
  user: AdminSessionUser,
  homeHref: string,
  restaurantName = "Panel Restaurante",
): string {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Sin permiso · ${escapeHtml(restaurantName)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen flex items-center justify-center p-4">
  <div class="w-full max-w-md bg-stone-900 border border-stone-800 rounded-2xl p-6 text-center space-y-4 shadow-xl">
    <div class="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto font-bold text-lg">
      403
    </div>
    <h1 class="text-xl font-bold text-stone-100">Sección no habilitada</h1>
    <p class="text-xs text-stone-400 leading-relaxed">
      Tu usuario <strong class="text-stone-200">@${escapeHtml(user.username)}</strong> (${escapeHtml(user.roleLabel)}) no tiene permiso asignado para acceder a esta sección.
    </p>
    <div class="flex items-center justify-center gap-3 pt-2">
      ${
        homeHref !== "/admin/sin-acceso"
          ? `<a href="${escapeHtml(homeHref)}" class="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white">Ir a mi panel →</a>`
          : ""
      }
      <a href="/admin/logout" class="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200">Cerrar sesión</a>
    </div>
  </div>
</body>
</html>`;
}

export function adminAuthMiddleware(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const cleanPath = c.req.path.replace(/^\/admin/, "") || "/";
    if (cleanPath === "/login" || cleanPath === "/logout") {
      return next();
    }

    const pass = c.env.DASHBOARD_PASSWORD;
    if (!pass) {
      return c.text("DASHBOARD_PASSWORD no configurado", 401);
    }

    const user = await resolveAdminUser(c);
    if (!user) {
      const accept = c.req.header("Accept") || "";
      if (c.req.method === "GET" && accept.includes("text/html")) {
        const url = new URL(c.req.url);
        const nextPath = `${c.req.path}${url.search}`;
        return c.redirect(`/admin/login?next=${encodeURIComponent(nextPath)}`, 302);
      }
      c.header("WWW-Authenticate", 'Basic realm="Panel Restaurante", charset="UTF-8"');
      return c.text("No autorizado", 401);
    }

    const cookieToken = getCookie(c, SESSION_COOKIE);
    const sessionSecret = c.env.APP_SECRET?.trim() || pass;
    const verified = await verifySessionToken(cookieToken, sessionSecret);
    if (!verified || verified.subId !== user.id) {
      await setAdminSessionCookie(c, user);
    }

    c.set("adminUser" as never, user as never);

    const reqSection = sectionForPath(c.req.path);
    if (reqSection && !userCan(user, reqSection)) {
      const accept = c.req.header("Accept") || "";
      if (c.req.method === "GET" && accept.includes("text/html")) {
        return c.html(renderForbiddenPage(user, firstAllowedHref(user)), 403);
      }
      return c.json({ error: "No tienes permiso para acceder a esta sección." }, 403);
    }

    return next();
  };
}
