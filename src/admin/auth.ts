import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Env } from "../env";
import { hmacSha256Hex, timingSafeEqual } from "../channels/crypto";

export const ADMIN_USERNAME = "admin";
const SESSION_COOKIE = "admin_session";
const SESSION_TTL_MS = 12 * 3600_000;

function decodeBase64(b64: string): string | null {
  try {
    if (typeof atob === "function") return atob(b64);
    return Buffer.from(b64, "base64").toString("utf-8");
  } catch {
    return null;
  }
}

export function checkBasicCredentials(
  headerValue: string | null | undefined,
  password: string | undefined,
): boolean {
  if (!password || !headerValue) return false;
  const m = /^Basic\s+(.+)$/i.exec(headerValue.trim());
  if (!m) return false;
  const decoded = decodeBase64(m[1].trim());
  if (!decoded) return false;
  const sep = decoded.indexOf(":");
  if (sep === -1) return false;
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  return timingSafeEqual(user, ADMIN_USERNAME) && timingSafeEqual(pass, password);
}

async function signSessionToken(secret: string, exp: number): Promise<string> {
  const sig = await hmacSha256Hex(secret, `admin:${exp}`);
  return `${exp}.${sig}`;
}

async function verifySessionToken(
  token: string | undefined,
  secret: string | undefined,
  now = Date.now(),
): Promise<boolean> {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = await hmacSha256Hex(secret, `admin:${exp}`);
  return timingSafeEqual(expected, parts[1]);
}

export async function isAdminAuthenticated(c: Context<{ Bindings: Env }>): Promise<boolean> {
  const pass = c.env.DASHBOARD_PASSWORD;
  if (!pass) return false;
  const cookieToken = getCookie(c, SESSION_COOKIE);
  if (await verifySessionToken(cookieToken, pass)) return true;
  const authHeader = c.req.header("Authorization");
  return checkBasicCredentials(authHeader, pass);
}

export function adminAuthMiddleware(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const pass = c.env.DASHBOARD_PASSWORD;
    if (!pass) {
      return c.text("DASHBOARD_PASSWORD no configurado", 401);
    }

    const cookieToken = getCookie(c, SESSION_COOKIE);
    if (await verifySessionToken(cookieToken, pass)) {
      return next();
    }

    const authHeader = c.req.header("Authorization");
    if (checkBasicCredentials(authHeader, pass)) {
      const exp = Date.now() + SESSION_TTL_MS;
      const token = await signSessionToken(pass, exp);
      setCookie(c, SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: "Lax",
        path: "/admin",
        maxAge: Math.floor(SESSION_TTL_MS / 1000),
      });
      return next();
    }

    c.header("WWW-Authenticate", 'Basic realm="Panel Restaurante", charset="UTF-8"');
    return c.text("No autorizado", 401);
  };
}

export function clearAdminSession(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/admin" });
}
