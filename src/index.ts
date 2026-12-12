import { Hono } from "hono";
import type { Env } from "./env";
import { loadRestaurantConfig } from "./config";
import { Db } from "./db/client";
import { claimMessageId } from "./db/dedup";
import { ConversationsRepo } from "./db/conversations";
import { MessagesRepo } from "./db/messages";
import { verifyMetaSignature, timingSafeEqual } from "./channels/crypto";
import {
  fetchWhatsAppMedia,
  parseWhatsAppEvents,
  verifyWaMediaSignature,
  type WaWebhookBody,
} from "./channels/whatsapp";
import { parseMetaEvents, type MetaWebhookBody } from "./channels/meta";
import {
  parseTelegramUpdate,
  verifyTelegramSecret,
  type TelegramUpdate,
} from "./channels/telegram";
import { checkWebRateLimit, renderWidgetJs, generateWebSessionId, signWebSession, verifyWebSession } from "./channels/web";
import { hitRateLimit } from "./db/rateLimit";
import { getClientIp } from "./request";
import type { IncomingMessage } from "./channels/types";
import { renderPrivacyPage } from "./public/privacy";
import { renderPublicLockedPage } from "./public/locked";
import { renderPaymentCardPage } from "./public/paymentCard";
import { renderTableMenuPage } from "./public/tableMenu";
import { planAllowsSection } from "./plans";
import { PaymentsRepo, decodeDataUrl } from "./db/payments";
import { TablesRepo } from "./db/tables";
import { MenuRepo } from "./db/menu";
import { createValidatedOrder } from "./tools/crearPedido";
import { adminApp } from "./admin/routes";
import { kitchenApp } from "./kitchen/routes";
import { runDailyCron } from "./cron/daily";

export { SupportAgent } from "./agent";

export const app = new Hono<{ Bindings: Env }>();

async function routeToAgent(env: Env, msg: IncomingMessage, origin?: string): Promise<void> {
  const db = new Db(env.DB);
  const fresh = await claimMessageId(db, msg.providerMessageId, msg.channel);
  if (!fresh) return;

  const doName = `${msg.channel}:${msg.channelUserId}`;
  const id = env.AGENT.idFromName(doName);
  const stub = env.AGENT.get(id);
  await stub.fetch("https://agent/ingest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      channel: msg.channel,
      channelUserId: msg.channelUserId,
      displayName: msg.displayName,
      text: msg.text,
      audioUrl: msg.audioUrl,
      imageUrl: msg.imageUrl,
      origin,
    }),
  });
}

app.get("/", (c) => c.redirect("/admin", 302));
app.get("/health", (c) => c.text("ok", 200));

app.get("/privacidad", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  return c.html(renderPrivacyPage(cfg));
});

app.get("/pagos/:slug/qr", async (c) => {
  const method = await new PaymentsRepo(new Db(c.env.DB)).getBySlug(c.req.param("slug"));
  const decoded = decodeDataUrl(method?.qr_data_url);
  if (!decoded) {
    return c.text("QR no encontrado", 404);
  }
  return new Response(decoded.bytes, {
    status: 200,
    headers: {
      "Content-Type": decoded.contentType,
      "Cache-Control": "public, max-age=300",
    },
  });
});

app.get("/pagos/:slug", async (c) => {
  const db = new Db(c.env.DB);
  const repo = new PaymentsRepo(db);
  await repo.ensureDefaults();
  const method = await repo.getBySlug(c.req.param("slug"));
  if (!method) {
    return c.text("Medio de pago no encontrado", 404);
  }
  const cfg = await loadRestaurantConfig(c.env);
  const totalRaw = Number(c.req.query("total") ?? "");
  const total = Number.isFinite(totalRaw) && totalRaw > 0 ? totalRaw : undefined;
  const pedidoId = c.req.query("pedido")?.trim() || undefined;
  const preview = c.req.query("preview") === "1";
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");

  return c.html(
    renderPaymentCardPage({
      restaurantName: cfg.restaurantName,
      method,
      total,
      pedidoId,
      currency: cfg.currency,
      baseUrl,
      preview,
    }),
  );
});

// ── Vista previa pública de la Carta Digital (/menu) ─────────────────────────
app.get("/menu", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const menuItems = await new MenuRepo(db).listAvailableCached(true);
  const paymentsRepo = new PaymentsRepo(db);
  await paymentsRepo.ensureDefaults();
  const paymentMethods = await paymentsRepo.listEnabled();
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");

  return c.html(
    renderTableMenuPage({
      restaurantName: cfg.restaurantName,
      currency: cfg.currency,
      table: {
        id: "preview",
        name: "Carta Digital",
        zone: "",
        capacity: 0,
        status: "disponible",
        notes: "",
        sort: 0,
        updated_at: 0,
      },
      menuItems,
      paymentMethods,
      baseUrl,
      preview: true,
    }),
  );
});

// ── Carta Pública QR por Mesa (/mesa/:tableId) ───────────────────────────────
app.get("/mesa/:tableId", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!planAllowsSection(cfg.plan, "tables")) {
    return c.html(
      renderPublicLockedPage({
        restaurantName: cfg.restaurantName,
        title: "Carta por mesa",
        message:
          "La carta digital con código QR por mesa está disponible en el Plan PRO. Por ahora puedes pedir a domicilio o para recoger.",
        requiredPlan: "pro",
      }),
      404,
    );
  }
  const db = new Db(c.env.DB);
  const table = await new TablesRepo(db).getById(c.req.param("tableId"));
  if (!table || table.status === "inactiva") {
    return c.text("Mesa no encontrada o inactiva", 404);
  }
  const menuItems = await new MenuRepo(db).listAvailableCached(true);
  const paymentsRepo = new PaymentsRepo(db);
  await paymentsRepo.ensureDefaults();
  const paymentMethods = await paymentsRepo.listEnabled();
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");

  return c.html(
    renderTableMenuPage({
      restaurantName: cfg.restaurantName,
      currency: cfg.currency,
      table,
      menuItems,
      paymentMethods,
      baseUrl,
    }),
  );
});

app.post("/mesa/:tableId/order", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!planAllowsSection(cfg.plan, "tables")) {
    return c.json(
      { ok: false, error: "La carta por mesa está disponible en el Plan PRO." },
      404,
    );
  }
  const db = new Db(c.env.DB);
  const table = await new TablesRepo(db).getById(c.req.param("tableId"));
  if (!table || table.status === "inactiva") {
    return c.json({ ok: false, error: "Mesa no encontrada o inactiva" }, 404);
  }

  const ip = getClientIp(c);
  const limit = await hitRateLimit(db, `mesa-order:${ip}`, {
    max: 35,
    windowMs: 10 * 60_000,
  });
  if (!limit.allowed) {
    return c.json({ ok: false, error: "Demasiados pedidos, espera unos minutos" }, 429);
  }

  const body = (await c.req.json().catch(() => null)) as {
    customerName?: string;
    customerPhone?: string;
    deliveryType?: string;
    notes?: string;
    items?: { producto: string; cantidad: number; notas?: string }[];
  } | null;

  const items = Array.isArray(body?.items) ? body.items : [];
  const tipo = body?.deliveryType === "recoger" ? "recoger" : "mesa";

  const result = await createValidatedOrder(c.env, {
    nombre: body?.customerName?.trim() || table.name,
    telefono: body?.customerPhone?.trim() || undefined,
    tipo,
    tableId: table.id,
    tableName: table.name,
    kitchenStation: "cocina_local",
    source: "qr_mesa",
    notas: body?.notes?.trim() || undefined,
    items,
  });

  if (!result.ok) {
    return c.json(result, 400);
  }

  const paymentsRepo = new PaymentsRepo(db);
  await paymentsRepo.ensureDefaults();
  const enabledPayments = await paymentsRepo.listEnabled();
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
  const shortId = result.pedidoId!.slice(0, 8).toUpperCase();

  return c.json(
    {
      ok: true,
      pedidoId: result.pedidoId,
      shortId,
      total: result.total,
      currency: result.moneda,
      tableName: table.name,
      items: result.items,
      paymentLinks: enabledPayments.map((p) => ({
        name: p.name,
        url: `${baseUrl}/pagos/${encodeURIComponent(p.slug)}?total=${result.total}&pedido=${encodeURIComponent(shortId)}`,
      })),
    },
    200,
  );
});

// ── WhatsApp Cloud API ───────────────────────────────────────────────────────
app.get("/webhooks/whatsapp", (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge") ?? "";
  if (
    mode === "subscribe" &&
    c.env.WHATSAPP_VERIFY_TOKEN &&
    token &&
    timingSafeEqual(token, c.env.WHATSAPP_VERIFY_TOKEN)
  ) {
    return c.text(challenge, 200);
  }
  return c.text("Forbidden", 403);
});

app.post("/webhooks/whatsapp", async (c) => {
  const rawBody = await c.req.text();
  const sig = c.req.header("X-Hub-Signature-256");
  const valid = await verifyMetaSignature(rawBody, sig, c.env.APP_SECRET);
  if (!valid) {
    return c.text("Invalid signature", 403);
  }

  let body: WaWebhookBody;
  try {
    body = JSON.parse(rawBody) as WaWebhookBody;
  } catch {
    return c.text("Bad JSON", 400);
  }

  const origin = new URL(c.req.url).origin;
  const events = await parseWhatsAppEvents(body, c.env, origin);
  for (const ev of events) {
    await routeToAgent(c.env, ev, origin);
  }
  return c.json({ ok: true, received: events.length });
});

app.get("/webhooks/whatsapp/media/:id", async (c) => {
  const mediaId = c.req.param("id");
  const exp = c.req.query("exp");
  const sig = c.req.query("sig");
  const ok = await verifyWaMediaSignature(mediaId, exp, sig, c.env.APP_SECRET);
  if (!ok) {
    return c.text("Forbidden", 403);
  }
  if (!c.env.WHATSAPP_ACCESS_TOKEN) {
    return c.text("Not configured", 503);
  }
  const media = await fetchWhatsAppMedia(mediaId, c.env.WHATSAPP_ACCESS_TOKEN);
  return new Response(media.body, {
    status: 200,
    headers: { "Content-Type": media.contentType },
  });
});

// ── Messenger + Instagram (Meta) ─────────────────────────────────────────────
app.get("/webhooks/meta", (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge") ?? "";
  if (
    mode === "subscribe" &&
    c.env.META_VERIFY_TOKEN &&
    token &&
    timingSafeEqual(token, c.env.META_VERIFY_TOKEN)
  ) {
    return c.text(challenge, 200);
  }
  return c.text("Forbidden", 403);
});

app.post("/webhooks/meta", async (c) => {
  const rawBody = await c.req.text();
  const sig = c.req.header("X-Hub-Signature-256");
  const valid = await verifyMetaSignature(rawBody, sig, c.env.APP_SECRET);
  if (!valid) {
    return c.text("Invalid signature", 403);
  }

  let body: MetaWebhookBody;
  try {
    body = JSON.parse(rawBody) as MetaWebhookBody;
  } catch {
    return c.text("Bad JSON", 400);
  }

  const origin = new URL(c.req.url).origin;
  const events = parseMetaEvents(body);
  for (const ev of events) {
    await routeToAgent(c.env, ev, origin);
  }
  return c.json({ ok: true, received: events.length });
});

// ── Telegram ─────────────────────────────────────────────────────────────────
app.post("/webhooks/telegram", async (c) => {
  const headerSecret = c.req.header("X-Telegram-Bot-Api-Secret-Token");
  if (!verifyTelegramSecret(headerSecret, c.env.TELEGRAM_WEBHOOK_SECRET)) {
    return c.text("Forbidden", 403);
  }

  let body: TelegramUpdate;
  try {
    body = (await c.req.json()) as TelegramUpdate;
  } catch {
    return c.text("Bad JSON", 400);
  }

  const ev = await parseTelegramUpdate(body, c.env);
  if (ev) {
    await routeToAgent(c.env, ev, new URL(c.req.url).origin);
  }
  return c.json({ ok: true });
});

// ── Chat Web embebible ───────────────────────────────────────────────────────
function webCorsHeaders(c: { env: Env; req: { header: (k: string) => string | undefined; url: string } }) {
  const allowed = c.env.WEB_ALLOWED_ORIGINS?.trim() || "";
  const reqOrigin = c.req.header("Origin");
  let allowOrigin: string | null = null;

  if (allowed === "*") {
    allowOrigin = "*";
  } else if (reqOrigin) {
    if (allowed) {
      const list = allowed
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (list.includes(reqOrigin)) allowOrigin = reqOrigin;
    } else if (reqOrigin === new URL(c.req.url).origin) {
      // Sin configuración explícita solo se permite el mismo origen.
      allowOrigin = reqOrigin;
    }
  }

  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Web-Token",
  };
  if (allowOrigin) headers["Access-Control-Allow-Origin"] = allowOrigin;
  if (allowOrigin && allowOrigin !== "*") headers["Vary"] = "Origin";
  return headers;
}

app.options("/web/*", (c) => new Response(null, { status: 204, headers: webCorsHeaders(c) }));

app.post("/web/session", async (c) => {
  const headers = webCorsHeaders(c);
  const db = new Db(c.env.DB);
  const ip = getClientIp(c);
  const limit = await hitRateLimit(db, `web-session:${ip}`, {
    max: 60,
    windowMs: 60 * 60_000,
  });
  if (!limit.allowed) {
    return c.json({ error: "Demasiadas sesiones, intenta más tarde" }, 429, headers);
  }

  const sessionId = generateWebSessionId();
  const token = await signWebSession(c.env, sessionId);
  if (!token) {
    return c.json({ error: "Chat web no configurado" }, 503, headers);
  }
  return c.json({ sessionId, token }, 200, headers);
});

app.get("/widget.js", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const origin = new URL(c.req.url).origin;
  return new Response(renderWidgetJs(origin, cfg.restaurantName), {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
});

app.post("/web/send", async (c) => {
  const headers = webCorsHeaders(c);
  const payload = (await c.req.json().catch(() => null)) as {
    sessionId?: string;
    token?: string;
    text?: string;
    displayName?: string;
  } | null;

  const sessionId = payload?.sessionId?.trim();
  const token = payload?.token?.trim();
  const text = payload?.text?.trim();
  if (!sessionId || !token || !text) {
    return c.json({ error: "sessionId, token y text requeridos" }, 400, headers);
  }
  if (sessionId.length > 120 || text.length > 2000) {
    return c.json({ error: "Mensaje o sesión demasiado largos" }, 400, headers);
  }
  if (!(await verifyWebSession(c.env, sessionId, token))) {
    return c.json({ error: "Sesión de chat inválida o expirada" }, 401, headers);
  }

  const ip = getClientIp(c);
  const allowed = await checkWebRateLimit(new Db(c.env.DB), ip, sessionId);
  if (!allowed) {
    return c.json({ error: "Demasiados mensajes, espera unos minutos" }, 429, headers);
  }

  await routeToAgent(
    c.env,
    {
      channel: "web",
      channelUserId: sessionId,
      displayName: payload?.displayName,
      text,
      receivedAt: Date.now(),
    },
    new URL(c.req.url).origin,
  );

  return c.json({ ok: true }, 200, headers);
});

app.get("/web/poll", async (c) => {
  const headers = webCorsHeaders(c);
  const sessionId = c.req.query("sessionId")?.trim();
  const token = c.req.header("X-Web-Token")?.trim() || c.req.query("token")?.trim();
  const since = Number(c.req.query("since") ?? "0") || 0;
  if (!sessionId) {
    return c.json({ messages: [] }, 200, headers);
  }
  if (!(await verifyWebSession(c.env, sessionId, token))) {
    return c.json({ error: "Sesión de chat inválida o expirada" }, 401, headers);
  }

  const db = new Db(c.env.DB);
  const conv = await new ConversationsRepo(db).getByChannelUser("web", sessionId);
  if (!conv) {
    return c.json({ messages: [] }, 200, headers);
  }

  const messages = await new MessagesRepo(db).since(conv.id, since);
  return c.json(
    {
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        created_at: m.created_at,
      })),
    },
    200,
    headers,
  );
});

// ── Pantallas de Cocina Separadas (KDS) ──────────────────────────────────────
app.route("/cocina", kitchenApp);

// ── Panel Administrativo ─────────────────────────────────────────────────────
app.route("/admin", adminApp);

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDailyCron(env));
  },
};
