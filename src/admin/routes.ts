import { Hono } from "hono";
import type { Env } from "../env";
import { costOfUsage, loadRestaurantConfig, TONE_DESCRIPTIONS, type MessageStyle, type TonePreset } from "../config";
import { getWhatsAppUsage } from "../whatsappUsage";
import { Db } from "../db/client";
import { ConversationsRepo } from "../db/conversations";
import { MessagesRepo } from "../db/messages";
import { MenuRepo, validateMenuImportRows } from "../db/menu";
import { TablesRepo, type TableStatus } from "../db/tables";
import { ReservationsRepo } from "../db/reservations";
import { OrdersRepo } from "../db/orders";
import { PaymentsRepo } from "../db/payments";
import { TicketsRepo } from "../db/tickets";
import { KbRepo } from "../db/kb";
import { ImprovementsRepo } from "../db/improvements";
import {
  applyImprovement,
  detectImprovements,
  revertImprovement,
  runCopilotAutoApply,
} from "../improvements/engine";
import { SETTING_KEYS, SettingsRepo, type WeeklySchedule } from "../db/settings";
import { deleteKbVectors, indexKbDocument, reindexAllKb } from "../kb/index";
import { chunkReply, pickAdapter } from "../channels/router";
import type { ChannelId } from "../channels/types";
import { adminAuthMiddleware, clearAdminSession } from "./auth";
import { renderAdminLayout } from "./views/layout";
import { renderOverviewView } from "./views/overview";
import { renderConversationsView } from "./views/conversations";
import { MENU_SHEETJS_HEAD, renderMenuView } from "./views/menu";
import { TABLES_QR_HEAD, renderTablesView } from "./views/tables";
import { renderReservationsView } from "./views/reservations";
import { renderOrdersView } from "./views/orders";
import { renderPaymentsView } from "./views/payments";
import { renderKbEditorView, renderKbView } from "./views/kb";
import { renderAgentSettingsView } from "./views/agentSettings";
import { renderImprovementsView } from "./views/improvements";
import { computeConnectionsStatus, renderConnectionsView } from "./views/connections";
import { renderSettingsView } from "./views/settings";
import { renderMetricsView } from "./views/metrics";
import { renderCostsView } from "./views/costs";
import {
  askAiConsultant,
  computeAiAnalytics,
  normalizeKitchenFilter,
  normalizePeriod,
  normalizeTab,
} from "./aiAnalytics";
import { AI_ANALYTICS_HEAD, renderAiAnalyticsView } from "./views/aiAnalytics";

export const adminApp = new Hono<{ Bindings: Env }>();

adminApp.use("*", adminAuthMiddleware());

adminApp.get("/", (c) => c.redirect("/admin/overview", 302));

adminApp.get("/logout", (c) => {
  clearAdminSession(c);
  return c.text("Sesión cerrada", 401);
});

adminApp.get("/overview", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const since24h = Date.now() - 24 * 3600_000;

  const counts = await db.first<{
    convs: number;
    leads: number;
    openTickets: number;
    reservationsToday: number;
    ordersToday: number;
    activeMenu: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM conversations WHERE last_message_at > ?) as convs,
       (SELECT COUNT(*) FROM leads) as leads,
       (SELECT COUNT(*) FROM tickets WHERE status = 'abierto') as openTickets,
       (SELECT COUNT(*) FROM reservations WHERE created_at > ?) as reservationsToday,
       (SELECT COUNT(*) FROM orders WHERE created_at > ?) as ordersToday,
       (SELECT COUNT(*) FROM menu_items WHERE available = 1) as activeMenu`,
    [since24h, since24h, since24h],
  );

  const todayUsage = await db.all<{ model_used: string | null; input_tokens: number; output_tokens: number }>(
    "SELECT model_used, input_tokens, output_tokens FROM messages WHERE role = 'assistant' AND created_at > ?",
    [since24h],
  );
  const iaCostTodayUsd = todayUsage.reduce(
    (sum, r) => sum + costOfUsage(r.model_used, r.input_tokens, r.output_tokens),
    0,
  );
  const recentTickets = await new TicketsRepo(db).listOpen(10);
  const whatsapp = await getWhatsAppUsage(db, {
    freeLimit: cfg.waFreeMonthlyLimit,
    unitCostUsd: cfg.waMsgCostUsd,
    timezone: cfg.timezone,
  });

  return c.html(
    renderAdminLayout({
      title: "Resumen",
      activeTab: "overview",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderOverviewView({
        conversationsToday: counts?.convs ?? 0,
        leadsTotal: counts?.leads ?? 0,
        openTickets: counts?.openTickets ?? 0,
        reservationsToday: counts?.reservationsToday ?? 0,
        ordersToday: counts?.ordersToday ?? 0,
        iaCostTodayUsd,
        activeMenuCount: counts?.activeMenu ?? 0,
        whatsapp,
        recentTickets,
      }),
    }),
  );
});

adminApp.post("/tickets/:id/resolve", async (c) => {
  await new TicketsRepo(new Db(c.env.DB)).resolve(c.req.param("id"));
  return c.redirect("/admin/overview", 303);
});

adminApp.get("/conversations", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const channelFilter = c.req.query("channel") || "all";
  const selectedId = c.req.query("id");

  const convsRepo = new ConversationsRepo(db);
  const conversations = await convsRepo.listRecent(60, channelFilter);
  const selected = selectedId
    ? await convsRepo.getById(selectedId)
    : conversations[0] ?? null;
  const messages = selected ? await new MessagesRepo(db).lastN(selected.id, 60) : [];

  return c.html(
    renderAdminLayout({
      title: "Chats",
      activeTab: "conversations",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderConversationsView({ conversations, selected, messages, channelFilter }),
    }),
  );
});

adminApp.post("/conversations/:id/reply", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const text = String(body.text ?? "").trim();
  if (!text) return c.redirect(`/admin/conversations?id=${encodeURIComponent(id)}`, 303);

  const db = new Db(c.env.DB);
  const convs = new ConversationsRepo(db);
  const conv = await convs.getById(id);
  if (!conv) return c.text("Conversación no encontrada", 404);

  const cfg = await loadRestaurantConfig(c.env);
  await new MessagesRepo(db).append({
    conversationId: conv.id,
    role: "owner",
    content: text,
  });
  await convs.touchLastMessage(conv.id);
  await convs.pause(conv.id, cfg.takeoverMinutes);

  const ch = conv.channel as ChannelId;
  await pickAdapter(ch)
    .sendReply({ channel: ch, channelUserId: conv.channel_user_id, chunks: chunkReply(text) }, c.env)
    .catch((e) => console.warn("[admin reply] send failed:", e instanceof Error ? e.message : String(e)));

  return c.redirect(`/admin/conversations?id=${encodeURIComponent(id)}`, 303);
});

adminApp.post("/conversations/:id/pause", async (c) => {
  const id = c.req.param("id");
  const cfg = await loadRestaurantConfig(c.env);
  await new ConversationsRepo(new Db(c.env.DB)).pause(id, cfg.takeoverMinutes);
  return c.redirect(`/admin/conversations?id=${encodeURIComponent(id)}`, 303);
});

adminApp.post("/conversations/:id/resume", async (c) => {
  const id = c.req.param("id");
  await new ConversationsRepo(new Db(c.env.DB)).resume(id);
  return c.redirect(`/admin/conversations?id=${encodeURIComponent(id)}`, 303);
});

adminApp.post("/conversations/:id/tags", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const tags = String(body.tags ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  await new ConversationsRepo(new Db(c.env.DB)).setTags(id, tags);
  return c.redirect(`/admin/conversations?id=${encodeURIComponent(id)}`, 303);
});

// ── Menú / Inventario ────────────────────────────────────────────────────────
adminApp.get("/menu", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const items = await new MenuRepo(db).listAll();
  return c.html(
    renderAdminLayout({
      title: "Menú",
      activeTab: "menu",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      extraHead: MENU_SHEETJS_HEAD,
      body: renderMenuView(items, cfg.currency),
    }),
  );
});

adminApp.post("/menu", async (c) => {
  const body = await c.req.parseBody();
  await new MenuRepo(new Db(c.env.DB)).create({
    category: String(body.category ?? "General"),
    name: String(body.name ?? "").trim(),
    description: String(body.description ?? ""),
    price: Number(body.price ?? 0),
    available: body.available === "1" || body.available === "on",
    notes: String(body.notes ?? ""),
    sort: Number(body.sort ?? 0),
  });
  return c.redirect("/admin/menu", 303);
});

adminApp.post("/menu/import", async (c) => {
  const payload = (await c.req.json()) as {
    mode?: "replace" | "upsert";
    rows?: Record<string, unknown>[];
  };
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  if (rows.length === 0) {
    return c.json({ error: "No hay filas para importar" }, 400);
  }
  const { valid, errors } = validateMenuImportRows(rows);
  if (errors.length > 0) {
    return c.json({ error: "Errores de validación", errors }, 400);
  }
  const mode = payload.mode === "replace" ? "replace" : "upsert";
  const result = await new MenuRepo(new Db(c.env.DB)).bulkImport(valid, mode);
  return c.json({ ok: true, ...result });
});

adminApp.post("/menu/:id", async (c) => {
  const body = await c.req.parseBody();
  await new MenuRepo(new Db(c.env.DB)).update(c.req.param("id"), {
    category: String(body.category ?? "General"),
    name: String(body.name ?? "").trim(),
    description: String(body.description ?? ""),
    price: Number(body.price ?? 0),
    available: body.available === "1" || body.available === "on",
    notes: String(body.notes ?? ""),
    sort: Number(body.sort ?? 0),
  });
  return c.redirect("/admin/menu", 303);
});

adminApp.post("/menu/:id/toggle", async (c) => {
  const available = await new MenuRepo(new Db(c.env.DB)).toggleAvailable(c.req.param("id"));
  return c.json({ ok: true, available });
});

adminApp.post("/menu/:id/delete", async (c) => {
  await new MenuRepo(new Db(c.env.DB)).remove(c.req.param("id"));
  return c.redirect("/admin/menu", 303);
});

// ── Mesas ────────────────────────────────────────────────────────────────────
const VALID_TABLE_STATUSES = new Set<TableStatus>(["disponible", "ocupada", "reservada", "inactiva"]);

adminApp.get("/mesas", (c) => c.redirect("/admin/tables", 302));

adminApp.get("/tables", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const tables = await new TablesRepo(new Db(c.env.DB)).listAll();
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
  return c.html(
    renderAdminLayout({
      title: "Mesas",
      activeTab: "tables",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      extraHead: TABLES_QR_HEAD,
      body: renderTablesView(tables, { restaurantName: cfg.restaurantName, baseUrl }),
    }),
  );
});

adminApp.post("/tables", async (c) => {
  const body = await c.req.parseBody();
  const rawStatus = String(body.status ?? "disponible") as TableStatus;
  const status: TableStatus = VALID_TABLE_STATUSES.has(rawStatus) ? rawStatus : "disponible";
  await new TablesRepo(new Db(c.env.DB)).create({
    name: String(body.name ?? "").trim(),
    zone: String(body.zone ?? "Salón").trim(),
    capacity: Number(body.capacity ?? 4),
    status,
    notes: String(body.notes ?? ""),
    sort: Number(body.sort ?? 0),
  });
  return c.redirect("/admin/tables", 303);
});

adminApp.post("/tables/:id", async (c) => {
  const body = await c.req.parseBody();
  const rawStatus = String(body.status ?? "disponible") as TableStatus;
  const status: TableStatus = VALID_TABLE_STATUSES.has(rawStatus) ? rawStatus : "disponible";
  await new TablesRepo(new Db(c.env.DB)).update(c.req.param("id"), {
    name: String(body.name ?? "").trim(),
    zone: String(body.zone ?? "Salón").trim(),
    capacity: Number(body.capacity ?? 4),
    status,
    notes: String(body.notes ?? ""),
    sort: Number(body.sort ?? 0),
  });
  return c.redirect("/admin/tables", 303);
});

adminApp.post("/tables/:id/toggle", async (c) => {
  const status = await new TablesRepo(new Db(c.env.DB)).toggleOccupied(c.req.param("id"));
  return c.json({ ok: true, status });
});

adminApp.post("/tables/:id/status", async (c) => {
  const body = await c.req.parseBody();
  const rawStatus = String(body.status ?? "disponible") as TableStatus;
  if (VALID_TABLE_STATUSES.has(rawStatus)) {
    await new TablesRepo(new Db(c.env.DB)).setStatus(c.req.param("id"), rawStatus);
  }
  return c.redirect("/admin/tables", 303);
});

adminApp.post("/tables/:id/delete", async (c) => {
  await new TablesRepo(new Db(c.env.DB)).remove(c.req.param("id"));
  return c.redirect("/admin/tables", 303);
});

// ── Reservas ─────────────────────────────────────────────────────────────────
adminApp.get("/reservations", async (c) => {
  const status = c.req.query("status") || "all";
  const cfg = await loadRestaurantConfig(c.env);
  const rows = await new ReservationsRepo(new Db(c.env.DB)).listRecent(100, status);
  return c.html(
    renderAdminLayout({
      title: "Reservas",
      activeTab: "reservations",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderReservationsView(rows, status),
    }),
  );
});

adminApp.post("/reservations/:id/status", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "pendiente");
  const db = new Db(c.env.DB);
  const resRepo = new ReservationsRepo(db);
  const current = await resRepo.getById(id);
  await resRepo.updateStatus(id, nextStatus);

  if ((nextStatus === "cancelada" || nextStatus === "completada") && current?.table_id) {
    const tablesRepo = new TablesRepo(db);
    const tbl = await tablesRepo.getById(current.table_id);
    if (tbl?.status === "reservada") {
      await tablesRepo.setStatus(tbl.id, "disponible");
    }
  }

  return c.redirect("/admin/reservations", 303);
});

// ── Pedidos ──────────────────────────────────────────────────────────────────
adminApp.get("/orders", async (c) => {
  const status = c.req.query("status") || "all";
  const kitchen = c.req.query("kitchen") || "all";
  const cfg = await loadRestaurantConfig(c.env);
  const rows = await new OrdersRepo(new Db(c.env.DB)).listRecent(100, status, kitchen);
  return c.html(
    renderAdminLayout({
      title: "Pedidos",
      activeTab: "orders",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderOrdersView(rows, status, cfg.currency, kitchen),
    }),
  );
});

adminApp.post("/orders/:id/status", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "nuevo");
  const db = new Db(c.env.DB);
  const ordersRepo = new OrdersRepo(db);
  const existing = await ordersRepo.getById(id);
  await ordersRepo.updateStatus(id, nextStatus);

  if (
    nextStatus === "entregado" &&
    existing &&
    existing.status !== "entregado" &&
    existing.conversation_id
  ) {
    const cfg = await loadRestaurantConfig(c.env);
    if (cfg.superpowers.reviews && cfg.reviewUrl) {
      const convs = new ConversationsRepo(db);
      const conv = await convs.getById(existing.conversation_id);
      if (conv && conv.no_followup === 0) {
        const customerName = (existing.customer_name || conv.display_name || "").trim();
        const greeting = customerName ? `¡Hola ${customerName}!` : "¡Hola!";
        const reviewMsg = `${greeting} Esperamos que hayas disfrutado tu pedido en ${cfg.restaurantName}. Si quedaste contento, nos ayudaría muchísimo que nos dejes tu reseña en Google aquí: ${cfg.reviewUrl}`;
        const now = Date.now();

        await new MessagesRepo(db).append({
          conversationId: conv.id,
          role: "assistant",
          content: reviewMsg,
        });
        await convs.touchLastMessage(conv.id);
        await db.run(
          "INSERT OR REPLACE INTO survey_sends (conversation_id, sent_at) VALUES (?, ?)",
          [conv.id, now],
        );

        const ch = conv.channel as ChannelId;
        await pickAdapter(ch)
          .sendReply(
            { channel: ch, channelUserId: conv.channel_user_id, chunks: [reviewMsg] },
            c.env,
          )
          .catch((e) =>
            console.warn(
              "[orders review invite] send failed:",
              e instanceof Error ? e.message : String(e),
            ),
          );
      }
    }
  }

  return c.redirect("/admin/orders", 303);
});

// ── Medios de pago ───────────────────────────────────────────────────────────
adminApp.get("/medios-de-pago", (c) => c.redirect("/admin/payments", 302));

adminApp.get("/payments", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const repo = new PaymentsRepo(db);
  await repo.ensureDefaults();
  const methods = await repo.listAll();
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
  return c.html(
    renderAdminLayout({
      title: "Medios de pago",
      activeTab: "payments",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderPaymentsView(methods, baseUrl),
    }),
  );
});

adminApp.post("/payments", async (c) => {
  const body = await c.req.parseBody();
  const name = String(body.name ?? "").trim();
  if (name) {
    await new PaymentsRepo(new Db(c.env.DB)).create({
      name,
      accountLabel: String(body.account_label ?? "Número / Cuenta"),
      accountNumber: String(body.account_number ?? ""),
      holderName: String(body.holder_name ?? ""),
      enabled: body.enabled === "1" || body.enabled === "on",
    });
  }
  return c.redirect("/admin/payments", 303);
});

adminApp.post("/payments/:id", async (c) => {
  const id = c.req.param("id");
  const payload = (await c.req.json().catch(() => null)) as {
    accountNumber?: string;
    holderName?: string;
    instructions?: string;
    qrDataUrl?: string | null;
  } | null;
  if (!payload) {
    return c.json({ error: "JSON inválido" }, 400);
  }
  try {
    await new PaymentsRepo(new Db(c.env.DB)).update(id, {
      accountNumber: payload.accountNumber,
      holderName: payload.holderName,
      instructions: payload.instructions,
      qrDataUrl: payload.qrDataUrl,
    });
    return c.json({ ok: true });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Error al guardar" }, 400);
  }
});

adminApp.post("/payments/:id/toggle", async (c) => {
  const enabled = await new PaymentsRepo(new Db(c.env.DB)).toggleEnabled(c.req.param("id"));
  return c.json({ ok: true, enabled });
});

adminApp.post("/payments/:id/delete", async (c) => {
  await new PaymentsRepo(new Db(c.env.DB)).remove(c.req.param("id"));
  return c.redirect("/admin/payments", 303);
});

// ── Conocimiento ─────────────────────────────────────────────────────────────
adminApp.get("/kb", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const docs = await new KbRepo(new Db(c.env.DB)).listAll();
  const msg = c.req.query("msg");
  return c.html(
    renderAdminLayout({
      title: "Conocimiento",
      activeTab: "kb",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderKbView(docs, msg),
    }),
  );
});

adminApp.get("/kb/new", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  return c.html(
    renderAdminLayout({
      title: "Nuevo documento",
      activeTab: "kb",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderKbEditorView(null),
    }),
  );
});

adminApp.get("/kb/:id/edit", async (c) => {
  const doc = await new KbRepo(new Db(c.env.DB)).getById(c.req.param("id"));
  if (!doc) return c.text("Documento no encontrado", 404);
  const cfg = await loadRestaurantConfig(c.env);
  return c.html(
    renderAdminLayout({
      title: "Editar documento",
      activeTab: "kb",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderKbEditorView(doc),
    }),
  );
});

adminApp.post("/kb", async (c) => {
  const form = await c.req.parseBody();
  const title = String(form.title ?? "").trim();
  let content = String(form.content ?? "").trim().slice(0, 24_000);

  const file = form.file;
  if (file && typeof file === "object" && "text" in file && typeof file.text === "function") {
    const fileText = (await file.text()).trim().slice(0, 24_000);
    if (fileText) content = fileText;
  }

  if (!title || !content) {
    return c.redirect("/admin/kb?msg=Falta+t%C3%ADtulo+o+contenido", 303);
  }

  const doc = await new KbRepo(new Db(c.env.DB)).upsert({ title, content });
  const chunks = await indexKbDocument(c.env, doc);
  return c.redirect(`/admin/kb?msg=Documento+guardado+e+indexado+(${chunks}+fragmentos)`, 303);
});

adminApp.post("/kb/reindex", async (c) => {
  const res = await reindexAllKb(c.env);
  return c.redirect(`/admin/kb?msg=Reindexados+${res.docs}+documentos+(${res.chunks}+fragmentos)`, 303);
});

adminApp.post("/kb/:id", async (c) => {
  const id = c.req.param("id");
  const db = new Db(c.env.DB);
  const repo = new KbRepo(db);
  const existing = await repo.getById(id);
  if (!existing) return c.text("Documento no encontrado", 404);

  const form = await c.req.parseBody();
  const title = String(form.title ?? "").trim();
  let content = String(form.content ?? "").trim().slice(0, 24_000);

  const file = form.file;
  if (file && typeof file === "object" && "text" in file && typeof file.text === "function") {
    const fileText = (await file.text()).trim().slice(0, 24_000);
    if (fileText) content = fileText;
  }

  if (!title || !content) {
    return c.redirect(`/admin/kb/${encodeURIComponent(id)}/edit`, 303);
  }

  await deleteKbVectors(c.env, existing.id, existing.chunk_count);
  const updated = await repo.upsert({ id: existing.id, title, content });
  const chunks = await indexKbDocument(c.env, updated);
  return c.redirect(`/admin/kb?msg=Documento+actualizado+(${chunks}+fragmentos)`, 303);
});

adminApp.post("/kb/:id/delete", async (c) => {
  const id = c.req.param("id");
  const db = new Db(c.env.DB);
  const repo = new KbRepo(db);
  const target = await repo.getById(id);
  if (target) {
    await deleteKbVectors(c.env, target.id, target.chunk_count);
    await repo.remove(id);
  }
  return c.redirect("/admin/kb?msg=Documento+eliminado", 303);
});

// ── Ajustes del Agente ───────────────────────────────────────────────────────
adminApp.get("/ajustes", (c) => c.redirect("/admin/agent-settings", 302));

adminApp.get("/agent-settings", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  return c.html(
    renderAdminLayout({
      title: "Ajustes",
      activeTab: "agent-settings",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderAgentSettingsView(cfg, c.req.query("saved") === "1"),
    }),
  );
});

adminApp.post("/agent-settings", async (c) => {
  const body = await c.req.parseBody();
  const rawTone = String(body.tone_preset ?? "calido").trim();
  const tonePreset: TonePreset =
    rawTone === "formal" || rawTone === "divertido" ? rawTone : "calido";

  const rawStyle = String(body.message_style ?? "equilibrado").trim();
  const messageStyle: MessageStyle =
    rawStyle === "unico" || rawStyle === "burbujas" ? rawStyle : "equilibrado";

  const parsedSpeed = Number.parseInt(String(body.buffer_seconds ?? "5"), 10);
  const bufferSeconds = Number.isNaN(parsedSpeed)
    ? 5
    : Math.max(2, Math.min(60, parsedSpeed));

  const botActive = String(body.bot_status ?? "active") !== "paused" ? "1" : "0";

  await new SettingsRepo(new Db(c.env.DB)).setMany({
    [SETTING_KEYS.TONE_PRESET]: tonePreset,
    [SETTING_KEYS.TONE]: TONE_DESCRIPTIONS[tonePreset],
    [SETTING_KEYS.BUFFER_SECONDS]: String(bufferSeconds),
    [SETTING_KEYS.INSTANT_FIRST_REPLY]: body.instant_first_reply === "1" ? "1" : "0",
    [SETTING_KEYS.MESSAGE_STYLE]: messageStyle,
    [SETTING_KEYS.BOT_ACTIVE]: botActive,
    [SETTING_KEYS.POWER_ORDERS]: body.power_orders === "1" ? "1" : "0",
    [SETTING_KEYS.POWER_RESERVATIONS]: body.power_reservations === "1" ? "1" : "0",
    [SETTING_KEYS.POWER_PAYMENTS]: body.power_payments === "1" ? "1" : "0",
    [SETTING_KEYS.POWER_MEDIA]: body.power_media === "1" ? "1" : "0",
    [SETTING_KEYS.POWER_HANDOFF]: body.power_handoff === "1" ? "1" : "0",
    [SETTING_KEYS.POWER_REVIEWS]: body.power_reviews === "1" ? "1" : "0",
    [SETTING_KEYS.FOLLOWUP_ENABLED]: body.followup_enabled === "1" ? "1" : "0",
    [SETTING_KEYS.SURVEY_ENABLED]: body.survey_enabled === "1" ? "1" : "0",
    [SETTING_KEYS.BOT_NAME]: String(body.bot_name ?? "").trim(),
    [SETTING_KEYS.BUSINESS_INFO]: String(body.business_info ?? "").trim(),
    [SETTING_KEYS.EXTRA_INSTRUCTIONS]: String(body.extra_instructions ?? "").trim(),
    [SETTING_KEYS.HANDOFF_KEYWORDS]: String(body.handoff_keywords ?? "").trim(),
  });

  return c.redirect("/admin/agent-settings?saved=1", 303);
});

// ── Mejoras (autoevaluación y automejora) ────────────────────────────────────
adminApp.get("/mejoras", (c) => c.redirect("/admin/improvements", 302));

adminApp.get("/improvements", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const repo = new ImprovementsRepo(db);
  const [pending, activeLessons, history] = await Promise.all([
    repo.listPending(40),
    repo.listActiveLessons(15),
    repo.listHistory(30),
  ]);

  let banner: string | undefined;
  if (c.req.query("applied") === "1") {
    banner = "✓ Mejora aplicada — activa desde el siguiente mensaje.";
  } else if (c.req.query("msg")) {
    banner = c.req.query("msg");
  }

  return c.html(
    renderAdminLayout({
      title: "Mejoras",
      activeTab: "improvements",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderImprovementsView({
        pending,
        activeLessons,
        history,
        mode: cfg.improvementsMode,
        banner,
      }),
    }),
  );
});

adminApp.post("/improvements/scan", async (c) => {
  const res = await detectImprovements(c.env, 14);
  const copilot = await runCopilotAutoApply(c.env);
  const msg =
    copilot.applied > 0
      ? `Escaneo completado: ${res.created} nuevas sugerencias (${copilot.applied} auto-aplicadas en copiloto).`
      : res.created > 0
        ? `Escaneo completado: ${res.created} nuevas sugerencias detectadas (${res.lessons} lecciones, ${res.knowledge} conocimiento).`
        : "Escaneo completado: no se detectaron nuevas mejoras pendientes.";
  return c.redirect(`/admin/improvements?msg=${encodeURIComponent(msg)}`, 303);
});

adminApp.post("/improvements/mode", async (c) => {
  const body = await c.req.parseBody();
  const mode = body.mode === "copilot" ? "copilot" : "manual";
  await new SettingsRepo(new Db(c.env.DB)).set(SETTING_KEYS.IMPROVEMENTS_MODE, mode);
  if (mode === "copilot") {
    const auto = await runCopilotAutoApply(c.env);
    const msg =
      auto.applied > 0
        ? `Modo copiloto activado (${auto.applied} mejoras seguras aplicadas automáticamente).`
        : "Modo copiloto activado: cada noche se aplicarán solo mejoras seguras.";
    return c.redirect(`/admin/improvements?msg=${encodeURIComponent(msg)}`, 303);
  }
  return c.redirect("/admin/improvements?msg=Modo+manual+activado", 303);
});

adminApp.post("/improvements/:id/apply", async (c) => {
  const res = await applyImprovement(c.env, c.req.param("id"), "admin");
  if (!res.ok) {
    return c.redirect(`/admin/improvements?msg=${encodeURIComponent(res.error || "No se pudo aplicar")}`, 303);
  }
  return c.redirect("/admin/improvements?applied=1", 303);
});

adminApp.post("/improvements/:id/dismiss", async (c) => {
  await new ImprovementsRepo(new Db(c.env.DB)).markDismissed(c.req.param("id"));
  return c.redirect("/admin/improvements?msg=Sugerencia+descartada", 303);
});

adminApp.post("/improvements/:id/revert", async (c) => {
  await revertImprovement(c.env, c.req.param("id"));
  return c.redirect("/admin/improvements?msg=Mejora+revertida+correctamente", 303);
});

// ── Conexiones ───────────────────────────────────────────────────────────────
adminApp.get("/conexiones", (c) => c.redirect("/admin/connections", 302));

adminApp.get("/connections", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const baseUrl = (c.env.DASHBOARD_BASE_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
  const summary = computeConnectionsStatus(c.env, cfg, baseUrl);
  return c.html(
    renderAdminLayout({
      title: "Conexiones",
      activeTab: "connections",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderConnectionsView(summary),
    }),
  );
});

// ── Configuración ────────────────────────────────────────────────────────────
adminApp.get("/configuracion", (c) => c.redirect("/admin/settings", 302));

adminApp.get("/settings", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  return c.html(
    renderAdminLayout({
      title: "Configuración",
      activeTab: "settings",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderSettingsView(cfg, c.req.query("saved") === "1"),
    }),
  );
});

adminApp.post("/settings", async (c) => {
  const body = await c.req.parseBody();
  const days = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
  const schedule: WeeklySchedule = {};
  for (const d of days) {
    schedule[d] = {
      open: String(body[`open_${d}`] ?? "12:00").trim(),
      close: String(body[`close_${d}`] ?? "22:00").trim(),
      closed: body[`closed_${d}`] === "1",
    };
  }

  const modelId = String(body.llm_model ?? "").trim();
  const inferredProvider = /^claude/i.test(modelId)
    ? "anthropic"
    : /^gemini/i.test(modelId)
      ? "google"
      : modelId
        ? "openai"
        : c.env.LLM_PROVIDER || "openai";

  await new SettingsRepo(new Db(c.env.DB)).setMany({
    [SETTING_KEYS.RESTAURANT_NAME]: String(body.restaurant_name ?? "").trim(),
    [SETTING_KEYS.PHONE]: String(body.phone ?? "").trim(),
    [SETTING_KEYS.ADDRESS]: String(body.address ?? "").trim(),
    [SETTING_KEYS.PRIVACY_EMAIL]: String(body.privacy_email ?? "").trim(),
    [SETTING_KEYS.TIMEZONE]: String(body.timezone ?? "America/Bogota").trim(),
    [SETTING_KEYS.BRANCHES_JSON]: String(body.branches_json ?? "[]").trim(),
    [SETTING_KEYS.DELIVERY_NOTES]: String(body.delivery_notes ?? "").trim(),
    [SETTING_KEYS.MAX_PARTY_PER_SLOT]: String(body.max_party_per_slot ?? "25").trim(),
    [SETTING_KEYS.SCHEDULE_JSON]: JSON.stringify(schedule),
    [SETTING_KEYS.LLM_PROVIDER]: inferredProvider,
    [SETTING_KEYS.LLM_MODEL]: modelId,
    [SETTING_KEYS.LLM_API_KEY]: String(body.llm_api_key ?? "").trim(),
    [SETTING_KEYS.DAILY_TURN_CAP]: String(body.daily_turn_cap ?? "50").trim(),
    [SETTING_KEYS.TAKEOVER_MINUTES]: String(body.takeover_minutes ?? "60").trim(),
    [SETTING_KEYS.REVIEW_URL]: String(body.review_url ?? "").trim(),
    [SETTING_KEYS.OPT_OUT_MESSAGE]: String(body.opt_out_message ?? "").trim(),
    [SETTING_KEYS.WA_FREE_MONTHLY_LIMIT]: String(body.wa_free_monthly_limit ?? "1000").trim(),
    [SETTING_KEYS.WA_MSG_COST_USD]: String(body.wa_msg_cost_usd ?? "0.0125").trim(),
    [SETTING_KEYS.KITCHEN_OCULTA_PIN]: String(body.kitchen_oculta_pin ?? "1111").trim() || "1111",
    [SETTING_KEYS.KITCHEN_LOCAL_PIN]: String(body.kitchen_local_pin ?? "2222").trim() || "2222",
  });

  return c.redirect("/admin/settings?saved=1", 303);
});

// ── Métricas y Costos ────────────────────────────────────────────────────────
adminApp.get("/metrics", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);

  const byChannel = await db.all<{ channel: string; conversations: number; messages: number }>(
    `SELECT c.channel as channel,
            COUNT(DISTINCT c.id) as conversations,
            COUNT(m.id) as messages
     FROM conversations c
     LEFT JOIN messages m ON m.conversation_id = c.id
     GROUP BY c.channel
     ORDER BY messages DESC`,
  );

  const topKeywords = await db.all<{ keyword: string; hits: number }>(
    `SELECT keyword, COUNT(*) as hits
     FROM keyword_hits
     GROUP BY keyword
     ORDER BY hits DESC
     LIMIT 12`,
  );

  const sentimentRow = await db.first<{
    positive: number;
    negativeOrHandoff: number;
    totalUser: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM reservations) + (SELECT COUNT(*) FROM orders) as positive,
       (SELECT COUNT(*) FROM tickets) as negativeOrHandoff,
       (SELECT COUNT(*) FROM messages WHERE role = 'user') as totalUser`,
  );
  const pos = sentimentRow?.positive ?? 0;
  const neg = sentimentRow?.negativeOrHandoff ?? 0;
  const neutral = Math.max(0, (sentimentRow?.totalUser ?? 0) - pos - neg);

  return c.html(
    renderAdminLayout({
      title: "Métricas",
      activeTab: "metrics",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderMetricsView({
        byChannel,
        topKeywords,
        sentiment: { positive: pos, neutral, negativeOrHandoff: neg },
      }),
    }),
  );
});

adminApp.get("/costs", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const now = Date.now();
  const since30d = now - 30 * 24 * 3600_000;
  const since24h = now - 24 * 3600_000;

  const grouped = await db.all<{
    model_used: string | null;
    turns: number;
    input_tokens: number;
    output_tokens: number;
  }>(
    `SELECT COALESCE(model_used, 'desconocido') as model_used,
            COUNT(*) as turns,
            SUM(COALESCE(input_tokens, 0)) as input_tokens,
            SUM(COALESCE(output_tokens, 0)) as output_tokens
     FROM messages
     WHERE role = 'assistant' AND created_at > ?
     GROUP BY model_used`,
    [since30d],
  );

  const byModel = grouped.map((g) => {
    const model = g.model_used || "desconocido";
    return {
      model,
      turns: g.turns,
      inputTokens: g.input_tokens ?? 0,
      outputTokens: g.output_tokens ?? 0,
      estimatedUsd: costOfUsage(model, g.input_tokens ?? 0, g.output_tokens ?? 0),
    };
  });
  const totalUsd30d = byModel.reduce((s, m) => s + m.estimatedUsd, 0);

  const todayMsgs = await db.all<{ model_used: string | null; input_tokens: number; output_tokens: number }>(
    "SELECT model_used, input_tokens, output_tokens FROM messages WHERE role = 'assistant' AND created_at > ?",
    [since24h],
  );
  const totalUsdToday = todayMsgs.reduce(
    (s, r) => s + costOfUsage(r.model_used, r.input_tokens ?? 0, r.output_tokens ?? 0),
    0,
  );
  const whatsapp = await getWhatsAppUsage(
    db,
    {
      freeLimit: cfg.waFreeMonthlyLimit,
      unitCostUsd: cfg.waMsgCostUsd,
      timezone: cfg.timezone,
    },
    now,
  );

  return c.html(
    renderAdminLayout({
      title: "Costos",
      activeTab: "costs",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      body: renderCostsView({ totalUsd30d, totalUsdToday, byModel, whatsapp }),
    }),
  );
});

// ── Análisis IA (Centro Contable & Gerencial BI) ─────────────────────────────
adminApp.get("/ai-analytics", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const period = normalizePeriod(c.req.query("period"));
  const kitchen = normalizeKitchenFilter(c.req.query("kitchen"));
  const tab = normalizeTab(c.req.query("tab"));
  const data = await computeAiAnalytics(db, cfg, period, kitchen);

  return c.html(
    renderAdminLayout({
      title: "Análisis IA",
      activeTab: "ai-analytics",
      restaurantName: cfg.restaurantName,
      botActive: cfg.botActive,
      extraHead: AI_ANALYTICS_HEAD,
      body: renderAiAnalyticsView(data, tab),
    }),
  );
});

adminApp.post("/ai-analytics/chat", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const body = await c.req
    .json<{ message?: string; period?: string; kitchen?: string; history?: { role: string; content: string }[] }>()
    .catch(() => ({ message: "", period: "all", kitchen: "all", history: [] }));

  const message = String(body.message ?? "").trim();
  if (!message) {
    return c.json({ error: "Mensaje vacío" }, 400);
  }

  const result = await askAiConsultant({
    env: c.env,
    db,
    cfg,
    message,
    period: normalizePeriod(body.period),
    kitchen: normalizeKitchenFilter(body.kitchen),
    history: Array.isArray(body.history) ? body.history : [],
  });

  return c.json(result, 200);
});
