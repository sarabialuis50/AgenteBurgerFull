import type { Env } from "../env";
import type { ChannelAdapter, OutgoingReply, SendResult } from "./types";
import { Db } from "../db/client";
import { hitRateLimit } from "../db/rateLimit";
import { hmacSha256Hex, timingSafeEqual } from "./crypto";

const RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const WEB_SESSION_TTL_MS = 24 * 3600_000;

function webSessionSecret(env: Env): string | null {
  return env.APP_SECRET?.trim() || env.DASHBOARD_PASSWORD?.trim() || null;
}

/** Id de sesión generado por el servidor (no por el navegador). */
export function generateWebSessionId(): string {
  return `web_${crypto.randomUUID().replace(/-/g, "")}`;
}

/** Token firmado que acredita la propiedad de un sessionId del chat web. */
export async function signWebSession(
  env: Env,
  sessionId: string,
  now = Date.now(),
): Promise<string | null> {
  const secret = webSessionSecret(env);
  if (!secret) return null;
  const exp = now + WEB_SESSION_TTL_MS;
  const sig = await hmacSha256Hex(secret, `web:${sessionId}:${exp}`);
  return `${exp}.${sig}`;
}

export async function verifyWebSession(
  env: Env,
  sessionId: string,
  token: string | undefined | null,
  now = Date.now(),
): Promise<boolean> {
  const secret = webSessionSecret(env);
  if (!secret || !token) return false;
  const [expStr, sig] = token.split(".");
  if (!expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = await hmacSha256Hex(secret, `web:${sessionId}:${exp}`);
  return timingSafeEqual(expected, sig);
}

/**
 * El canal web funciona por polling (/web/poll), por lo que SupportAgent ya
 * persiste la respuesta en D1 (`messages`). Este adapter no necesita push externo.
 */
export const webAdapter: ChannelAdapter = {
  channel: "web",
  async sendReply(_reply: OutgoingReply, _env: Env): Promise<SendResult> {
    return { ok: true };
  },
};

export async function checkWebRateLimit(
  db: Db,
  ip: string,
  sessionId: string,
  now = Date.now(),
): Promise<boolean> {
  const ipResult = await hitRateLimit(db, `ip:${ip}`, {
    max: RATE_LIMIT_MAX_REQUESTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
    now,
  });
  if (!ipResult.allowed) return false;

  const sessionResult = await hitRateLimit(db, `sess:${sessionId}`, {
    max: RATE_LIMIT_MAX_REQUESTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
    now,
  });
  return sessionResult.allowed;
}

export function renderWidgetJs(origin: string, restaurantName: string): string {
  const safeBase = origin.replace(/\/$/, "");
  const safeTitle = JSON.stringify(restaurantName);
  return `(function(){
  if (window.__restauranteWidgetLoaded) return;
  window.__restauranteWidgetLoaded = true;
  var BASE = ${JSON.stringify(safeBase)};
  var TITLE = ${safeTitle};
  var STORAGE_KEY = "restaurante_chat_session";
  var lastTs = 0;
  var session = null;
  try { session = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (e) {}
  if (!session || !session.sessionId || !session.token) session = null;
  var sid = session ? session.sessionId : "";
  var token = session ? session.token : "";
  var sessionPromise = null;

  function ensureSession() {
    if (sid && token) return Promise.resolve({ sessionId: sid, token: token });
    if (sessionPromise) return sessionPromise;
    sessionPromise = fetch(BASE + "/web/session", { method: "POST" })
      .then(function(r) {
        if (!r.ok) throw new Error("session");
        return r.json();
      })
      .then(function(data) {
        if (!data || !data.sessionId || !data.token) throw new Error("session");
        sid = data.sessionId;
        token = data.token;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessionId: sid, token: token }));
        } catch (e) {}
        sessionPromise = null;
        return { sessionId: sid, token: token };
      })
      .catch(function(err) {
        sessionPromise = null;
        throw err;
      });
    return sessionPromise;
  }

  function resetSession() {
    sid = "";
    token = "";
    lastTs = 0;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  var wrap = document.createElement("div");
  wrap.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:99999;font-family:system-ui,-apple-system,sans-serif;";
  var btn = document.createElement("button");
  btn.textContent = "Chat · " + TITLE;
  btn.style.cssText = "background:#ea580c;color:#fff;border:none;border-radius:9999px;padding:12px 18px;font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.22);";
  var box = document.createElement("div");
  box.style.cssText = "display:none;width:340px;max-width:92vw;height:460px;background:#fff;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.24);flex-direction:column;overflow:hidden;margin-bottom:10px;";
  box.innerHTML = '<div style="background:#1c1917;color:#fff;padding:12px 14px;font-weight:600;display:flex;justify-content:space-between;align-items:center;"><span></span><button type="button" style="background:none;border:none;color:#d6d3d1;cursor:pointer;font-size:18px;">×</button></div>' +
    '<div id="rc-msgs" style="flex:1;overflow-y:auto;padding:12px;background:#fafaf9;display:flex;flex-direction:column;gap:8px;font-size:14px;"></div>' +
    '<form id="rc-form" style="display:flex;border-top:1px solid #e5e7eb;padding:8px;gap:6px;background:#fff;"><input id="rc-input" placeholder="Escribe tu mensaje..." style="flex:1;border:1px solid #d6d3d1;border-radius:8px;padding:8px 10px;font-size:14px;" /><button type="submit" style="background:#ea580c;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:600;cursor:pointer;">Enviar</button></form>';
  box.querySelector("span").textContent = TITLE;
  wrap.appendChild(box);
  wrap.appendChild(btn);
  document.body.appendChild(wrap);

  var msgsEl = box.querySelector("#rc-msgs");
  function appendMsg(role, text) {
    var d = document.createElement("div");
    d.textContent = text;
    d.style.cssText = role === "user"
      ? "align-self:flex-end;background:#ea580c;color:#fff;padding:8px 11px;border-radius:12px 12px 2px 12px;max-width:82%;white-space:pre-wrap;"
      : "align-self:flex-start;background:#fff;border:1px solid #e7e5e4;color:#1c1917;padding:8px 11px;border-radius:12px 12px 12px 2px;max-width:82%;white-space:pre-wrap;";
    msgsEl.appendChild(d);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  btn.onclick = function(){ box.style.display = box.style.display === "none" ? "flex" : "none"; };
  box.querySelector("div button").onclick = function(){ box.style.display = "none"; };

  box.querySelector("#rc-form").onsubmit = function(e){
    e.preventDefault();
    var input = box.querySelector("#rc-input");
    var txt = input.value.trim();
    if (!txt) return;
    input.value = "";
    appendMsg("user", txt);
    ensureSession().then(function(s) {
      return fetch(BASE + "/web/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: s.sessionId, token: s.token, text: txt })
      });
    }).then(function(r) {
      if (r.status === 401) resetSession();
    }).catch(function(){});
  };

  setInterval(function(){
    if (box.style.display === "none" || !sid || !token) return;
    fetch(BASE + "/web/poll?sessionId=" + encodeURIComponent(sid) + "&since=" + lastTs, {
      headers: { "X-Web-Token": token }
    })
      .then(function(r) {
        if (r.status === 401) { resetSession(); return null; }
        return r.json();
      })
      .then(function(data){
        if (!data || !Array.isArray(data.messages)) return;
        data.messages.forEach(function(m){
          appendMsg("bot", m.content);
          if (m.created_at > lastTs) lastTs = m.created_at;
        });
      }).catch(function(){});
  }, 2500);
})();`;
}
