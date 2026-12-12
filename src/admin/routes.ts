import { Hono } from "hono";
import type { Env } from "../env";
import { costOfUsage, loadRestaurantConfig, TONE_DESCRIPTIONS, type MessageStyle, type TonePreset } from "../config";
import { getWhatsAppUsage } from "../whatsappUsage";
import { Db } from "../db/client";
import { ConversationsRepo } from "../db/conversations";
import { MessagesRepo } from "../db/messages";
import { MenuRepo, validateMenuImportRows } from "../db/menu";
import { TablesRepo, type TableStatus } from "../db/tables";
import { ReservationsRepo, isValidReservationStatus } from "../db/reservations";
import { OrdersRepo, isValidOrderStatus, releaseTableIfNoActiveOrders } from "../db/orders";
import { CustomersRepo, validateCustomerImportRows } from "../db/customers";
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
import { AdminUsersRepo, toSessionUser } from "../db/users";
import { deleteKbVectors, indexKbDocument, reindexAllKb } from "../kb/index";
import { notifyOwner } from "../notifications/owner";
import { timingSafeEqual } from "../channels/crypto";
import { hitRateLimit, clearRateLimit } from "../db/rateLimit";
import { getClientIp } from "../request";
import { normalizeTimezone, startOfDayMs, todayIso } from "../timezone";
import { chunkReply, pickAdapter } from "../channels/router";
import type { ChannelId } from "../channels/types";
import {
  ADMIN_USERNAME,
  SUPER_ADMIN_USER,
  adminAuthMiddleware,
  clearAdminSession,
  getCurrentAdminUser,
  renderAdminLoginPage,
  setAdminSessionCookie,
} from "./auth";
import { firstAllowedHref, sanitizePermissions, sectionForPath, userCan } from "./permissions";
import { renderAdminLayout, type AdminTab } from "./views/layout";
import { renderPlanLockedBody } from "./views/locked";
import { PLAN_LABELS, normalizePlan, planAllowsSection, planFeature } from "../plans";
import { renderUsersView } from "./views/users";
import { renderOverviewView } from "./views/overview";
import { renderConversationsView } from "./views/conversations";
import { MENU_SHEETJS_HEAD, renderMenuView } from "./views/menu";
import { TABLES_QR_HEAD, renderTablesView } from "./views/tables";
import { renderReservationsView } from "./views/reservations";
import { renderOrdersView } from "./views/orders";
import { CUSTOMERS_SHEETJS_HEAD, renderCustomersView } from "./views/customers";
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
  generateDeepSeekInsights,
  normalizeKitchenFilter,
  normalizePeriod,
  normalizeTab,
} from "./aiAnalytics";
import { AI_ANALYTICS_HEAD, renderAiAnalyticsView } from "./views/aiAnalytics";

export const adminApp = new Hono<{ Bindings: Env }>();

adminApp.use("*", adminAuthMiddleware());

// Techo del plan: si la sección pertenece a un plan superior, se muestra la
// vista bloqueada para TODOS (incluido Super Admin). Los POST/acciones se
// rechazan con 403 para que el bloqueo no sea solo cosmético.
adminApp.use("*", async (c, next) => {
  const section = sectionForPath(c.req.path);
  if (!section) return next();

  const plan = normalizePlan(c.env.PLAN);
  if (planAllowsSection(plan, section)) return next();

  const feature = planFeature(section);
  const requiredLabel = PLAN_LABELS[feature?.required ?? "pro"];

  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    return c.json(
      { error: `Esta función está disponible en el Plan ${requiredLabel}.` },
      403,
    );
  }

  const cfg = await loadRestaurantConfig(c.env);
  return c.html(
    renderAdminLayout({
      title: feature?.title ?? "Función bloqueada",
      activeTab: section as AdminTab,
      restaurantName: cfg.restaurantName,
      plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      body: renderPlanLockedBody(section, plan),
    }),
    200,
  );
});

adminApp.get("/login", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const next = c.req.query("next") || "/admin";
  return c.html(renderAdminLoginPage(cfg.restaurantName, { next }));
});

adminApp.post("/login", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const body = await c.req.parseBody();
  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const rawNext = String(body.next ?? "").trim();
  const safeNext =
    rawNext.startsWith("/admin/") &&
    !rawNext.startsWith("//") &&
    !rawNext.startsWith("/admin/login")
      ? rawNext
      : "";
  const db = new Db(c.env.DB);
  const rateKey = `admin-login:${getClientIp(c)}:${username}`;
  const limit = await hitRateLimit(db, rateKey, { max: 10, windowMs: 15 * 60_000 });
  if (!limit.allowed) {
    return c.html(
      renderAdminLoginPage(cfg.restaurantName, {
        error: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
        next: safeNext || "/admin",
        username,
      }),
      429,
    );
  }

  const masterPass = c.env.DASHBOARD_PASSWORD;
  if (masterPass && username === ADMIN_USERNAME && timingSafeEqual(password, masterPass)) {
    await clearRateLimit(db, rateKey);
    await setAdminSessionCookie(c, SUPER_ADMIN_USER);
    return c.redirect(safeNext || "/admin/overview", 303);
  }

  try {
    const row = await new AdminUsersRepo(db).verifyCredentials(username, password);
    if (row) {
      const sessionUser = toSessionUser(row);
      await clearRateLimit(db, rateKey);
      await setAdminSessionCookie(c, sessionUser);
      const sec = safeNext ? sectionForPath(safeNext) : null;
      const target =
        safeNext && (!sec || userCan(sessionUser, sec))
          ? safeNext
          : firstAllowedHref(sessionUser);
      return c.redirect(target, 303);
    }
  } catch {
    // fallback a error de credenciales
  }

  return c.html(
    renderAdminLoginPage(cfg.restaurantName, {
      error: "Usuario o contraseña incorrectos (o cuenta inactiva).",
      next: safeNext || "/admin",
      username,
    }),
    401,
  );
});

adminApp.get("/", (c) => {
  const user = getCurrentAdminUser(c);
  return c.redirect(user ? firstAllowedHref(user) : "/admin/overview", 302);
});

adminApp.get("/logout", (c) => {
  clearAdminSession(c);
  const accept = c.req.header("Accept") || "";
  if (accept.includes("text/html")) {
    return c.redirect("/admin/login", 302);
  }
  return c.text("Sesión cerrada", 401);
});

adminApp.get("/sin-acceso", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const user = getCurrentAdminUser(c);
  return c.html(
    renderAdminLayout({
      title: "Sin secciones",
      activeTab: "overview",
      restaurantName: cfg.restaurantName,
      plan: cfg.plan,
      botActive: cfg.botActive,
      user,
      body: `<div class="bg-stone-900 border border-stone-800 rounded-xl p-8 text-center space-y-3">
        <h1 class="text-xl font-bold text-stone-100">Sin secciones habilitadas</h1>
        <p class="text-sm text-stone-400">Tu cuenta aún no tiene secciones asignadas. Pide al administrador principal que habilite tus permisos en <strong>Usuarios</strong>.</p>
      </div>`,
    }),
  );
});

adminApp.get("/overview", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const todayStart = startOfDayMs(cfg.timezone);
  const today = todayIso(cfg.timezone);

  const counts = await db.first<{
    convs: number;
    leads: number;
    openTickets: number;
    ordersToday: number;
    pendingOrders: number;
    pendingOculta: number;
    pendingLocal: number;
    reservationsForToday: number;
    guestsForToday: number;
    activeMenu: number;
    outOfStock: number;
    freeTables: number;
    occupiedTables: number;
    totalTables: number;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM conversations WHERE last_message_at >= ?) as convs,
       (SELECT COUNT(*) FROM leads) as leads,
       (SELECT COUNT(*) FROM tickets WHERE status = 'abierto') as openTickets,
       (SELECT COUNT(*) FROM orders WHERE created_at >= ? AND status != 'cancelado') as ordersToday,
       (SELECT COUNT(*) FROM orders WHERE status NOT IN ('entregado', 'cancelado')) as pendingOrders,
       (SELECT COUNT(*) FROM orders WHERE status NOT IN ('entregado', 'cancelado') AND kitchen_station = 'cocina_oculta') as pendingOculta,
       (SELECT COUNT(*) FROM orders WHERE status NOT IN ('entregado', 'cancelado') AND kitchen_station = 'cocina_local') as pendingLocal,
       (SELECT COUNT(*) FROM reservations WHERE date = ? AND status IN ('pendiente', 'confirmada')) as reservationsForToday,
       (SELECT COALESCE(SUM(party_size), 0) FROM reservations WHERE date = ? AND status IN ('pendiente', 'confirmada')) as guestsForToday,
       (SELECT COUNT(*) FROM menu_items WHERE available = 1) as activeMenu,
       (SELECT COUNT(*) FROM menu_items WHERE available = 0) as outOfStock,
       (SELECT COUNT(*) FROM restaurant_tables WHERE status = 'disponible') as freeTables,
       (SELECT COUNT(*) FROM restaurant_tables WHERE status IN ('ocupada', 'reservada')) as occupiedTables,
       (SELECT COUNT(*) FROM restaurant_tables WHERE status != 'inactiva') as totalTables`,
    [todayStart, todayStart, today, today],
  );

  const recentTickets = await new TicketsRepo(db).listOpen(10);
  const currentUser = getCurrentAdminUser(c);

  return c.html(
    renderAdminLayout({
      title: "Resumen",
      activeTab: "overview",
      restaurantName: cfg.restaurantName,
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: currentUser,
      body: renderOverviewView({
        conversationsToday: counts?.convs ?? 0,
        leadsTotal: counts?.leads ?? 0,
        openTickets: counts?.openTickets ?? 0,
        ordersToday: counts?.ordersToday ?? 0,
        pendingOrders: counts?.pendingOrders ?? 0,
        pendingOculta: counts?.pendingOculta ?? 0,
        pendingLocal: counts?.pendingLocal ?? 0,
        reservationsForToday: counts?.reservationsForToday ?? 0,
        guestsForToday: counts?.guestsForToday ?? 0,
        activeMenuCount: counts?.activeMenu ?? 0,
        outOfStockCount: counts?.outOfStock ?? 0,
        freeTables: counts?.freeTables ?? 0,
        occupiedTables: counts?.occupiedTables ?? 0,
        totalTables: counts?.totalTables ?? 0,
        recentTickets,
        allowed: (sec) => userCan(currentUser, sec),
        plan: cfg.plan,
      }),
    }),
  );
});

adminApp.post("/tickets/:id/resolve", async (c) => {
  const currentUser = getCurrentAdminUser(c);
  if (!userCan(currentUser, "overview") && !userCan(currentUser, "conversations")) {
    return c.json({ error: "No tienes permiso para resolver tickets." }, 403);
  }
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      body: renderReservationsView(rows, status),
    }),
  );
});

adminApp.post("/reservations/:id/status", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "pendiente");
  if (!isValidReservationStatus(nextStatus)) {
    return c.text("Estado de reserva inválido", 400);
  }
  const db = new Db(c.env.DB);
  const resRepo = new ReservationsRepo(db);
  const current = await resRepo.getById(id);
  if (!current) return c.text("Reserva no encontrada", 404);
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      body: renderOrdersView(rows, status, cfg.currency, kitchen),
    }),
  );
});

adminApp.post("/orders/:id/status", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "nuevo");
  if (!isValidOrderStatus(nextStatus)) {
    return c.text("Estado de pedido inválido", 400);
  }
  const db = new Db(c.env.DB);
  const ordersRepo = new OrdersRepo(db);
  const existing = await ordersRepo.getById(id);
  if (!existing) return c.text("Pedido no encontrado", 404);
  await ordersRepo.updateStatus(id, nextStatus);

  if (nextStatus === "cancelado") {
    await releaseTableIfNoActiveOrders(db, existing);
  }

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

// ── Base de clientes ─────────────────────────────────────────────────────────
function customerStatusFromBody(raw: unknown): "nuevo" | "antiguo" {
  return String(raw ?? "nuevo").trim().toLowerCase() === "antiguo" ? "antiguo" : "nuevo";
}

adminApp.get("/clientes", (c) => c.redirect("/admin/customers", 302));

adminApp.get("/customers", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const repo = new CustomersRepo(db);
  const search = (c.req.query("q") ?? "").trim();
  const status = c.req.query("status") || "all";
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const [customers, stats] = await Promise.all([
    repo.listAll({ search, status }),
    repo.stats(monthStart),
  ]);

  return c.html(
    renderAdminLayout({
      title: "Clientes",
      activeTab: "customers",
      restaurantName: cfg.restaurantName,
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      extraHead: CUSTOMERS_SHEETJS_HEAD,
      body: renderCustomersView(customers, stats, {
        msg: c.req.query("msg"),
        error: c.req.query("error"),
      }),
    }),
  );
});

adminApp.post("/customers", async (c) => {
  const body = await c.req.parseBody();
  try {
    const customer = await new CustomersRepo(new Db(c.env.DB)).create({
      name: String(body.name ?? ""),
      phone: String(body.phone ?? ""),
      address: String(body.address ?? ""),
      status: customerStatusFromBody(body.status),
      notes: String(body.notes ?? ""),
    });
    return c.redirect(
      `/admin/customers?msg=${encodeURIComponent(`Cliente ${customer.name} creado correctamente.`)}`,
      303,
    );
  } catch (e) {
    const err = e instanceof Error ? e.message : "No se pudo crear el cliente.";
    return c.redirect(`/admin/customers?error=${encodeURIComponent(err)}`, 303);
  }
});

adminApp.post("/customers/import", async (c) => {
  const payload = (await c.req.json().catch(() => null)) as {
    mode?: "replace" | "upsert";
    rows?: Record<string, unknown>[];
  } | null;
  const rows = Array.isArray(payload?.rows) ? payload!.rows : [];
  if (rows.length === 0) {
    return c.json({ error: "No hay filas para importar" }, 400);
  }
  const { valid, errors } = validateCustomerImportRows(rows);
  if (errors.length > 0) {
    return c.json({ error: "Errores de validación", errors }, 400);
  }
  try {
    const mode = payload?.mode === "replace" ? "replace" : "upsert";
    const result = await new CustomersRepo(new Db(c.env.DB)).bulkImport(valid, mode);
    return c.json({ ok: true, ...result });
  } catch (e) {
    return c.json(
      { error: e instanceof Error ? e.message : "No se pudo importar la lista de clientes" },
      400,
    );
  }
});

adminApp.post("/customers/:id", async (c) => {
  const body = await c.req.parseBody();
  try {
    await new CustomersRepo(new Db(c.env.DB)).update(c.req.param("id"), {
      name: String(body.name ?? ""),
      phone: String(body.phone ?? ""),
      address: String(body.address ?? ""),
      status: customerStatusFromBody(body.status),
      notes: String(body.notes ?? ""),
    });
    return c.redirect("/admin/customers?msg=Cliente+actualizado", 303);
  } catch (e) {
    const err = e instanceof Error ? e.message : "No se pudo actualizar el cliente.";
    return c.redirect(`/admin/customers?error=${encodeURIComponent(err)}`, 303);
  }
});

adminApp.post("/customers/:id/delete", async (c) => {
  const report = await new CustomersRepo(new Db(c.env.DB)).deleteWithData(c.req.param("id"));
  if (!report.found) {
    return c.redirect("/admin/customers?error=Cliente+no+encontrado", 303);
  }
  const msg = `Cliente eliminado. Datos anonimizados en ${report.orders} pedido(s), ${report.messages} mensaje(s), ${report.leads} lead(s) y ${report.reservations} reserva(s).`;
  return c.redirect(`/admin/customers?msg=${encodeURIComponent(msg)}`, 303);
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
  const plan = normalizePlan(c.env.PLAN);

  await new SettingsRepo(new Db(c.env.DB)).setMany({
    [SETTING_KEYS.TONE_PRESET]: tonePreset,
    [SETTING_KEYS.TONE]: TONE_DESCRIPTIONS[tonePreset],
    [SETTING_KEYS.BUFFER_SECONDS]: String(bufferSeconds),
    [SETTING_KEYS.INSTANT_FIRST_REPLY]: body.instant_first_reply === "1" ? "1" : "0",
    [SETTING_KEYS.MESSAGE_STYLE]: messageStyle,
    [SETTING_KEYS.BOT_ACTIVE]: botActive,
    [SETTING_KEYS.POWER_ORDERS]: body.power_orders === "1" ? "1" : "0",
    // Si el plan bloquea reservas no se toca la preferencia guardada: el plan
    // las fuerza apagadas en runtime y, al subir de plan, se recupera sola.
    ...(planAllowsSection(plan, "reservations")
      ? { [SETTING_KEYS.POWER_RESERVATIONS]: body.power_reservations === "1" ? "1" : "0" }
      : {}),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      body: renderSettingsView(cfg, c.req.query("saved") === "1", {
        hasWaToken: Boolean(c.env.WHATSAPP_ACCESS_TOKEN && c.env.WHATSAPP_PHONE_NUMBER_ID),
        hasTgToken: Boolean(c.env.TELEGRAM_BOT_TOKEN),
        hasResendKey: Boolean(c.env.RESEND_API_KEY),
      }),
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

  const updates: Record<string, string> = {
    [SETTING_KEYS.RESTAURANT_NAME]: String(body.restaurant_name ?? "").trim(),
    [SETTING_KEYS.PHONE]: String(body.phone ?? "").trim(),
    [SETTING_KEYS.ADDRESS]: String(body.address ?? "").trim(),
    [SETTING_KEYS.PRIVACY_EMAIL]: String(body.privacy_email ?? "").trim(),
    [SETTING_KEYS.TIMEZONE]: normalizeTimezone(String(body.timezone ?? "")),
    [SETTING_KEYS.BRANCHES_JSON]: String(body.branches_json ?? "[]").trim(),
    [SETTING_KEYS.DELIVERY_NOTES]: String(body.delivery_notes ?? "").trim(),
    [SETTING_KEYS.DELIVERY_FEE]: String(
      Math.max(0, Math.min(1000000, Number.parseInt(String(body.delivery_fee ?? "0"), 10) || 0)),
    ),
    [SETTING_KEYS.DIGITAL_MENU_URL]: (() => {
      const rawUrl = String(body.digital_menu_url ?? "").trim();
      return /^https?:\/\//i.test(rawUrl) ? rawUrl.slice(0, 500) : "";
    })(),
    [SETTING_KEYS.DIGITAL_MENU_LABEL]: String(body.digital_menu_label ?? "Menú digital").trim().slice(0, 60) || "Menú digital",
    [SETTING_KEYS.DIGITAL_MENU_OFFER]: body.digital_menu_offer === "1" ? "1" : "0",
    [SETTING_KEYS.MAX_PARTY_PER_SLOT]: String(body.max_party_per_slot ?? "25").trim(),
    [SETTING_KEYS.SCHEDULE_JSON]: JSON.stringify(schedule),
    [SETTING_KEYS.LLM_PROVIDER]: inferredProvider,
    [SETTING_KEYS.LLM_MODEL]: modelId,
    [SETTING_KEYS.LLM_API_KEY]: String(body.llm_api_key ?? "").trim(),
    [SETTING_KEYS.DEEPSEEK_MODEL]: String(body.deepseek_model ?? "deepseek-chat").trim() || "deepseek-chat",
    [SETTING_KEYS.DEEPSEEK_API_KEY]: String(body.deepseek_api_key ?? "").trim(),
    [SETTING_KEYS.DAILY_TURN_CAP]: String(body.daily_turn_cap ?? "50").trim(),
    [SETTING_KEYS.TAKEOVER_MINUTES]: String(body.takeover_minutes ?? "60").trim(),
    [SETTING_KEYS.REVIEW_URL]: String(body.review_url ?? "").trim(),
    [SETTING_KEYS.OPT_OUT_MESSAGE]: String(body.opt_out_message ?? "").trim(),
    [SETTING_KEYS.WA_FREE_MONTHLY_LIMIT]: String(body.wa_free_monthly_limit ?? "1000").trim(),
    [SETTING_KEYS.WA_MSG_COST_USD]: String(body.wa_msg_cost_usd ?? "0.0125").trim(),
  };

  // El plan es el techo: sin Plan PLUS no se aceptan cambios de PIN de cocina.
  if (planAllowsSection(normalizePlan(c.env.PLAN), "kds-oculta")) {
    updates[SETTING_KEYS.KITCHEN_OCULTA_PIN] =
      String(body.kitchen_oculta_pin ?? "1111").trim() || "1111";
    updates[SETTING_KEYS.KITCHEN_LOCAL_PIN] =
      String(body.kitchen_local_pin ?? "2222").trim() || "2222";
  }

  if (body.owner_wa_number !== undefined) {
    updates[SETTING_KEYS.OWNER_WA_NUMBER] = String(body.owner_wa_number).trim();
  }
  if (body.owner_telegram_chat_id !== undefined) {
    updates[SETTING_KEYS.OWNER_TELEGRAM_CHAT_ID] = String(body.owner_telegram_chat_id).trim();
  }
  if (body.owner_email !== undefined) {
    updates[SETTING_KEYS.OWNER_EMAIL] = String(body.owner_email).trim();
  }
  if (body.alerts_section_present === "1") {
    updates[SETTING_KEYS.ALERT_HANDOFF_WHATSAPP] = body.alert_handoff_whatsapp === "1" ? "1" : "0";
    updates[SETTING_KEYS.ALERT_HANDOFF_TELEGRAM] = body.alert_handoff_telegram === "1" ? "1" : "0";
    updates[SETTING_KEYS.ALERT_HANDOFF_EMAIL] = body.alert_handoff_email === "1" ? "1" : "0";
  }

  await new SettingsRepo(new Db(c.env.DB)).setMany(updates);

  return c.redirect("/admin/settings?saved=1", 303);
});

adminApp.post("/settings/test-handoff-alert", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const res = await notifyOwner(
    c.env,
    `Prueba de alerta (Transferencia a humano) · ${cfg.restaurantName}`,
    "Esta es una alerta de prueba enviada desde Configuración. Recibirás este aviso únicamente cuando el agente no tenga respuesta o transfiera un cliente a un humano.",
    { cfg },
  );
  return c.json({
    ok: res.sent.length > 0,
    sent: res.sent,
    skipped: res.skipped,
    errors: res.errors,
  });
});

// ── Usuarios y Permisos por Sección (solo Super Admin) ───────────────────────
adminApp.get("/usuarios", (c) => c.redirect("/admin/users", 302));

adminApp.get("/users", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  const users = await new AdminUsersRepo(new Db(c.env.DB)).listAll();
  return c.html(
    renderAdminLayout({
      title: "Usuarios",
      activeTab: "users",
      restaurantName: cfg.restaurantName,
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      body: renderUsersView({
        users,
        msg: c.req.query("msg"),
        error: c.req.query("error"),
        plan: cfg.plan,
      }),
    }),
  );
});

adminApp.post("/users", async (c) => {
  const fd = await c.req.formData();
  const perms = sanitizePermissions(fd.getAll("perm").map(String)).filter((key) =>
    planAllowsSection(normalizePlan(c.env.PLAN), key),
  );
  try {
    const user = await new AdminUsersRepo(new Db(c.env.DB)).create({
      username: String(fd.get("username") ?? ""),
      displayName: String(fd.get("display_name") ?? ""),
      roleLabel: String(fd.get("role_label") ?? "Operador"),
      password: String(fd.get("password") ?? ""),
      permissions: perms,
      active: true,
    });
    return c.redirect(
      `/admin/users?msg=${encodeURIComponent(`Usuario @${user.username} creado con ${perms.length} sección(es).`)}`,
      303,
    );
  } catch (e) {
    const err = e instanceof Error ? e.message : "No se pudo crear el usuario.";
    return c.redirect(`/admin/users?error=${encodeURIComponent(err)}`, 303);
  }
});

adminApp.post("/users/:id", async (c) => {
  const id = c.req.param("id");
  const fd = await c.req.formData();
  const perms = sanitizePermissions(fd.getAll("perm").map(String)).filter((key) =>
    planAllowsSection(normalizePlan(c.env.PLAN), key),
  );
  const rawPass = String(fd.get("password") ?? "");
  try {
    await new AdminUsersRepo(new Db(c.env.DB)).update(id, {
      displayName: String(fd.get("display_name") ?? ""),
      roleLabel: String(fd.get("role_label") ?? "Operador"),
      password: rawPass || undefined,
      permissions: perms,
      active: String(fd.get("active") ?? "1") === "1",
    });
    return c.redirect("/admin/users?msg=Permisos+y+datos+actualizados", 303);
  } catch (e) {
    const err = e instanceof Error ? e.message : "No se pudo actualizar el usuario.";
    return c.redirect(`/admin/users?error=${encodeURIComponent(err)}`, 303);
  }
});

adminApp.post("/users/:id/toggle", async (c) => {
  try {
    const next = await new AdminUsersRepo(new Db(c.env.DB)).toggleActive(c.req.param("id"));
    return c.redirect(
      `/admin/users?msg=${encodeURIComponent(next === 1 ? "Usuario activado." : "Usuario desactivado.")}`,
      303,
    );
  } catch (e) {
    const err = e instanceof Error ? e.message : "No se pudo cambiar el estado.";
    return c.redirect(`/admin/users?error=${encodeURIComponent(err)}`, 303);
  }
});

adminApp.post("/users/:id/delete", async (c) => {
  await new AdminUsersRepo(new Db(c.env.DB)).remove(c.req.param("id"));
  return c.redirect("/admin/users?msg=Usuario+eliminado", 303);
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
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
  const data = await computeAiAnalytics(db, cfg, period, kitchen, Date.now(), c.env);

  return c.html(
    renderAdminLayout({
      title: "Análisis IA",
      activeTab: "ai-analytics",
      restaurantName: cfg.restaurantName,
      plan: cfg.plan,
      botActive: cfg.botActive,
      user: getCurrentAdminUser(c),
      extraHead: AI_ANALYTICS_HEAD,
      body: renderAiAnalyticsView(data, tab, cfg.plan),
    }),
  );
});

adminApp.post("/ai-analytics/insights", async (c) => {
  const db = new Db(c.env.DB);
  const cfg = await loadRestaurantConfig(c.env);
  const body = await c.req
    .json<{ period?: string; kitchen?: string }>()
    .catch(() => ({ period: "all", kitchen: "all" }));

  const result = await generateDeepSeekInsights({
    env: c.env,
    db,
    cfg,
    period: normalizePeriod(body.period),
    kitchen: normalizeKitchenFilter(body.kitchen),
  });
  return c.json(result, 200);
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

// ── Notificaciones en vivo del Panel Admin ───────────────────────────────────
interface AdminNotificationItem {
  id: string;
  kind: "handoff" | "order" | "reservation";
  title: string;
  subtitle: string;
  badge: string;
  href: string;
  createdAt: number;
}

adminApp.get("/notifications/feed", async (c) => {
  const db = new Db(c.env.DB);
  const currentUser = getCurrentAdminUser(c);
  const canHandoff = userCan(currentUser, "conversations") || userCan(currentUser, "overview");
  const canOrders = userCan(currentUser, "orders");
  const canReservations = userCan(currentUser, "reservations");

  const [ticketRows, orderRows, resRows] = await Promise.all([
    canHandoff
      ? db.all<{
          id: string;
          conversation_id: string;
          reason: string;
          summary: string | null;
          created_at: number;
          channel: string | null;
          display_name: string | null;
          channel_user_id: string | null;
        }>(
          `SELECT t.id, t.conversation_id, t.reason, t.summary, t.created_at,
                  c.channel, c.display_name, c.channel_user_id
           FROM tickets t
           LEFT JOIN conversations c ON c.id = t.conversation_id
           WHERE t.status = 'abierto'
           ORDER BY t.created_at DESC
           LIMIT 15`,
        )
      : Promise.resolve([]),
    canOrders
      ? db.all<{
          id: string;
          customer_name: string | null;
          total: number;
          delivery_type: string;
          kitchen_station: string;
          table_name: string | null;
          source: string;
          created_at: number;
        }>(
          `SELECT id, customer_name, total, delivery_type, kitchen_station, table_name, source, created_at
           FROM orders
           WHERE status IN ('nuevo', 'pendiente')
           ORDER BY created_at DESC
           LIMIT 15`,
        )
      : Promise.resolve([]),
    canReservations
      ? db.all<{
          id: string;
          name: string;
          date: string;
          time: string;
          party_size: number;
          table_name: string | null;
          created_at: number;
        }>(
          `SELECT id, name, date, time, party_size, table_name, created_at
           FROM reservations
           WHERE status = 'pendiente'
           ORDER BY created_at DESC
           LIMIT 15`,
        )
      : Promise.resolve([]),
  ]);

  const handoffItems: AdminNotificationItem[] = ticketRows.map((t) => ({
    id: `handoff:${t.id}`,
    kind: "handoff",
    title: `Transferencia a humano · ${t.display_name || t.channel_user_id || "Cliente"}`,
    subtitle: `${t.reason}${t.summary ? ` — ${t.summary.slice(0, 90)}` : ""}`,
    badge: (t.channel || "chat").toUpperCase(),
    href: `/admin/conversations?id=${encodeURIComponent(t.conversation_id)}`,
    createdAt: t.created_at,
  }));

  const orderItems: AdminNotificationItem[] = orderRows.map((o) => {
    const modeLabel =
      o.delivery_type === "mesa"
        ? o.table_name || "En mesa"
        : o.delivery_type === "recoger"
          ? "Para recoger"
          : "Domicilio";
    return {
      id: `order:${o.id}`,
      kind: "order",
      title: `Nuevo pedido #${o.id.slice(0, 6)} · $${Math.round(o.total).toLocaleString("es-CO")}`,
      subtitle: `${o.customer_name || o.table_name || "Cliente"} · ${modeLabel}`,
      badge: o.kitchen_station === "cocina_local" ? "Local" : "Domicilio",
      href: "/admin/orders",
      createdAt: o.created_at,
    };
  });

  const reservationItems: AdminNotificationItem[] = resRows.map((r) => ({
    id: `reservation:${r.id}`,
    kind: "reservation",
    title: `Nueva reserva · ${r.name} (${r.party_size} pers.)`,
    subtitle: `${r.date} ${r.time}${r.table_name ? ` · ${r.table_name}` : ""}`,
    badge: "Reserva",
    href: "/admin/reservations",
    createdAt: r.created_at,
  }));

  const items = [...handoffItems, ...orderItems, ...reservationItems].sort(
    (a, b) => b.createdAt - a.createdAt,
  );

  return c.json({
    now: Date.now(),
    counts: {
      handoffs: ticketRows.length,
      orders: orderRows.length,
      reservations: resRows.length,
      total: items.length,
    },
    items,
  });
});
