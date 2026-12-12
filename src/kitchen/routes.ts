import { Hono } from "hono";
import { timingSafeEqual } from "../channels/crypto";
import { loadRestaurantConfig } from "../config";
import { normalizePlan, planAllowsSection } from "../plans";
import { renderPublicLockedPage } from "../public/locked";
import { Db } from "../db/client";
import { OrdersRepo, isValidOrderStatus, releaseTableIfNoActiveOrders, activeOrdersByTable, type KitchenStation } from "../db/orders";
import { ReservationsRepo, isValidReservationStatus } from "../db/reservations";
import { TablesRepo } from "../db/tables";
import { hitRateLimit, clearRateLimit } from "../db/rateLimit";
import { getClientIp } from "../request";
import type { Env } from "../env";
import {
  clearKitchenSessionCookie,
  expectedKitchenPin,
  isKitchenAuthorized,
  kitchenCookiePath,
  renderKitchenPinPage,
  setKitchenSessionCookie,
} from "./auth";
import { renderDarkKitchenPage, renderLocalKitchenPage } from "./views";

export const kitchenApp = new Hono<{ Bindings: Env }>();

// Las pantallas KDS pertenecen al Plan PLUS. Sin ese plan no se muestra ni el
// formulario de PIN: la ruta responde bloqueada (y las APIs, 403).
kitchenApp.use("*", async (c, next) => {
  const plan = normalizePlan(c.env.PLAN);
  if (planAllowsSection(plan, "kds-oculta")) return next();

  if (c.req.method !== "GET" || c.req.path.endsWith("/feed")) {
    return c.json({ error: "Las pantallas de cocina están disponibles en el Plan PLUS." }, 403);
  }

  const cfg = await loadRestaurantConfig(c.env);
  const isLocal = c.req.path.includes("/local");
  return c.html(
    renderPublicLockedPage({
      restaurantName: cfg.restaurantName,
      title: isLocal ? "Cocina Local" : "Cocina Oculta",
      requiredPlan: "plus",
    }),
    403,
  );
});

function registerStationAuthRoutes(station: KitchenStation) {
  const prefix = station === "cocina_oculta" ? "/oculta" : "/local";

  kitchenApp.post(`${prefix}/login`, async (c) => {
    const cfg = await loadRestaurantConfig(c.env);
    const db = new Db(c.env.DB);
    const rateKey = `kitchen-login:${station}:${getClientIp(c)}`;
    const limit = await hitRateLimit(db, rateKey, { max: 10, windowMs: 15 * 60_000 });
    if (!limit.allowed) {
      return c.html(
        renderKitchenPinPage(
          station,
          cfg.restaurantName,
          "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
        ),
        429,
      );
    }

    const body = await c.req.parseBody();
    const submittedPin = String(body.pin ?? "").trim();
    const expected = expectedKitchenPin(station, cfg);

    if (!expected || !submittedPin || !timingSafeEqual(submittedPin, expected)) {
      return c.html(renderKitchenPinPage(station, cfg.restaurantName, "PIN incorrecto. Verifica con el administrador."), 401);
    }

    await clearRateLimit(db, rateKey);
    await setKitchenSessionCookie(c, station, expected);
    return c.redirect(kitchenCookiePath(station), 303);
  });

  kitchenApp.get(`${prefix}/logout`, (c) => {
    clearKitchenSessionCookie(c, station);
    return c.redirect(kitchenCookiePath(station), 302);
  });
}

registerStationAuthRoutes("cocina_oculta");
registerStationAuthRoutes("cocina_local");

// ── Cocina Oculta (/cocina/oculta) ───────────────────────────────────────────
kitchenApp.get("/oculta", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_oculta", cfg))) {
    return c.html(renderKitchenPinPage("cocina_oculta", cfg.restaurantName), 200);
  }
  const orders = await new OrdersRepo(new Db(c.env.DB)).listByKitchen("cocina_oculta", 100);
  return c.html(
    renderDarkKitchenPage({
      restaurantName: cfg.restaurantName,
      currency: cfg.currency,
      orders,
    }),
  );
});

kitchenApp.get("/oculta/feed", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_oculta", cfg))) {
    return c.json({ error: "No autorizado" }, 401);
  }
  const orders = await new OrdersRepo(new Db(c.env.DB)).listByKitchen("cocina_oculta", 100);
  return c.json({
    orderIds: orders.map((o) => o.id),
    activeCount: orders.filter((o) => o.status !== "entregado" && o.status !== "cancelado").length,
  });
});

kitchenApp.post("/oculta/orders/:id/status", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_oculta", cfg))) {
    return c.json({ error: "No autorizado" }, 401);
  }
  const db = new Db(c.env.DB);
  const repo = new OrdersRepo(db);
  const order = await repo.getById(c.req.param("id"));
  if (!order) return c.json({ error: "Pedido no encontrado" }, 404);
  if (order.kitchen_station !== "cocina_oculta") {
    return c.json({ error: "Pedido pertenece a Cocina del Local" }, 403);
  }
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "preparando");
  if (!isValidOrderStatus(nextStatus)) {
    return c.json({ error: "Estado de pedido inválido" }, 400);
  }
  await repo.updateStatus(order.id, nextStatus);
  if (nextStatus === "cancelado") {
    await releaseTableIfNoActiveOrders(db, order);
  }
  return c.json({ ok: true, status: nextStatus });
});

// ── Cocina del Local (/cocina/local) ─────────────────────────────────────────
kitchenApp.get("/local", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_local", cfg))) {
    return c.html(renderKitchenPinPage("cocina_local", cfg.restaurantName), 200);
  }
  const db = new Db(c.env.DB);
  const [orders, tables, reservations] = await Promise.all([
    new OrdersRepo(db).listByKitchen("cocina_local", 100),
    new TablesRepo(db).listAll(),
    new ReservationsRepo(db).listRecent(60),
  ]);
  return c.html(
    renderLocalKitchenPage({
      restaurantName: cfg.restaurantName,
      currency: cfg.currency,
      orders,
      tables,
      reservations,
    }),
  );
});

kitchenApp.get("/local/feed", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_local", cfg))) {
    return c.json({ error: "No autorizado" }, 401);
  }
  const orders = await new OrdersRepo(new Db(c.env.DB)).listByKitchen("cocina_local", 100);
  return c.json({
    orderIds: orders.map((o) => o.id),
    activeCount: orders.filter((o) => o.status !== "entregado" && o.status !== "cancelado").length,
    tableCounts: activeOrdersByTable(orders),
  });
});

kitchenApp.post("/local/orders/:id/status", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_local", cfg))) {
    return c.json({ error: "No autorizado" }, 401);
  }
  const db = new Db(c.env.DB);
  const repo = new OrdersRepo(db);
  const order = await repo.getById(c.req.param("id"));
  if (!order) return c.json({ error: "Pedido no encontrado" }, 404);
  if (order.kitchen_station !== "cocina_local") {
    return c.json({ error: "Pedido pertenece a Cocina Oculta" }, 403);
  }
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "preparando");
  if (!isValidOrderStatus(nextStatus)) {
    return c.json({ error: "Estado de pedido inválido" }, 400);
  }
  await repo.updateStatus(order.id, nextStatus);
  if (nextStatus === "cancelado") {
    await releaseTableIfNoActiveOrders(db, order);
  }
  return c.json({ ok: true, status: nextStatus });
});

kitchenApp.post("/local/tables/:id/toggle", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_local", cfg))) {
    return c.json({ error: "No autorizado" }, 401);
  }
  await new TablesRepo(new Db(c.env.DB)).toggleOccupied(c.req.param("id"));
  return c.redirect("/cocina/local", 303);
});

kitchenApp.post("/local/reservations/:id/status", async (c) => {
  const cfg = await loadRestaurantConfig(c.env);
  if (!(await isKitchenAuthorized(c, "cocina_local", cfg))) {
    return c.json({ error: "No autorizado" }, 401);
  }
  const id = c.req.param("id");
  const body = await c.req.parseBody();
  const nextStatus = String(body.status ?? "confirmada");
  if (!isValidReservationStatus(nextStatus)) {
    return c.json({ error: "Estado de reserva inválido" }, 400);
  }
  const db = new Db(c.env.DB);
  const resRepo = new ReservationsRepo(db);
  const current = await resRepo.getById(id);
  if (!current) return c.json({ error: "Reserva no encontrada" }, 404);
  await resRepo.updateStatus(id, nextStatus);

  if ((nextStatus === "cancelada" || nextStatus === "completada") && current?.table_id) {
    const tablesRepo = new TablesRepo(db);
    const tbl = await tablesRepo.getById(current.table_id);
    if (tbl?.status === "reservada") {
      await tablesRepo.setStatus(tbl.id, "disponible");
    }
  }
  return c.redirect("/cocina/local", 303);
});
