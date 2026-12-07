import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { SETTING_KEYS, SettingsRepo } from "../src/db/settings";
import { OrdersRepo } from "../src/db/orders";
import { ReservationsRepo } from "../src/db/reservations";
import { TicketsRepo } from "../src/db/tickets";
import { loadRestaurantConfig } from "../src/config";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { createValidatedReservation } from "../src/tools/crearReserva";
import { triggerHandoff } from "../src/tools/handoffHumano";
import { runDailyCron } from "../src/cron/daily";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Alertas Split: Externas solo para Handoff Humano + Feed en Vivo del Panel", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await ctx.mf.dispose();
  });

  it("reserva WhatsApp/Telegram/Email EXCLUSIVAMENTE para Transferencia a humano (nunca pedidos, reservas ni cron)", async () => {
    const db = new Db(ctx.db);
    await new SettingsRepo(db).setMany({
      [SETTING_KEYS.OWNER_TELEGRAM_CHAT_ID]: "999888777",
      [SETTING_KEYS.ALERT_HANDOFF_TELEGRAM]: "1",
      [SETTING_KEYS.ALERT_HANDOFF_WHATSAPP]: "0",
      [SETTING_KEYS.ALERT_HANDOFF_EMAIL]: "0",
    });

    await new MenuRepo(db).create({
      category: "Hamburguesas",
      name: "Burger Clásica",
      price: 24000,
      available: true,
    });

    const fetchCalls: { url: string; body: string }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push({ url, body: typeof init?.body === "string" ? init.body : "" });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    // 1. Crear pedido confirmado -> NO debe disparar canal externo
    const orderRes = await createValidatedOrder(ctx.env as any, {
      nombre: "Carlos",
      tipo: "domicilio",
      direccion: "Calle 10 #20-30",
      items: [{ producto: "Burger Clásica", cantidad: 1 }],
    });
    expect(orderRes.ok).toBe(true);
    expect(fetchCalls.filter((c) => c.url.includes("api.telegram.org"))).toHaveLength(0);

    // 2. Crear reserva de mesa -> NO debe disparar canal externo
    const resReservation = await createValidatedReservation(ctx.env as any, {
      nombre: "Ana",
      fecha: "2028-06-15",
      hora: "19:30",
      personas: 2,
    });
    expect(resReservation.ok).toBe(true);
    expect(fetchCalls.filter((c) => c.url.includes("api.telegram.org"))).toHaveLength(0);

    // 3. Cron diario -> NO debe disparar canal externo
    await runDailyCron(ctx.env as any, Date.now());
    expect(fetchCalls.filter((c) => c.url.includes("api.telegram.org"))).toHaveLength(0);

    // 4. Transferencia a humano -> SÍ debe disparar Telegram al admin
    const conv = await new ConversationsRepo(db).getOrCreate("whatsapp", "573001112233", "Pedro");
    const handoffRes = await triggerHandoff(
      ctx.env as any,
      conv.id,
      "Pregunta sin respuesta en menú",
      "Cliente pregunta por menú sin gluten",
    );
    expect(handoffRes.ticketId).toBeTruthy();

    const tgCalls = fetchCalls.filter((c) => c.url.includes("api.telegram.org"));
    expect(tgCalls).toHaveLength(1);
    expect(tgCalls[0].body).toContain("Atención humana requerida");
    expect(tgCalls[0].body).toContain("999888777");
  });

  it("permite configurar canales externos de Handoff desde /admin/settings y probar envío", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const getRes = await app.fetch(new Request("http://localhost/admin/settings", { headers }), ctx.env as any);
    expect(getRes.status).toBe(200);
    const html = await getRes.text();
    expect(html).toContain("Alertas Externas al Admin");
    expect(html).toContain("owner_wa_number");
    expect(html).toContain("owner_telegram_chat_id");
    expect(html).toContain("owner_email");
    expect(html).toContain("alert_handoff_whatsapp");
    expect(html).toContain("alert_handoff_telegram");
    expect(html).toContain("alert_handoff_email");
    expect(html).toContain("btn-test-handoff-alert");

    const form = new URLSearchParams();
    form.set("alerts_section_present", "1");
    form.set("owner_telegram_chat_id", "555111");
    form.set("alert_handoff_telegram", "1");
    form.set("owner_wa_number", "573001112233");
    form.set("alert_handoff_whatsapp", "0");
    form.set("owner_email", "admin@burger.co");
    form.set("alert_handoff_email", "1");

    const postRes = await app.fetch(
      new Request("http://localhost/admin/settings", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      }),
      ctx.env as any,
    );
    expect(postRes.status).toBe(303);

    const cfg = await loadRestaurantConfig(ctx.env as any);
    expect(cfg.ownerTelegramChatId).toBe("555111");
    expect(cfg.alertHandoffTelegram).toBe(true);
    expect(cfg.ownerWaNumber).toBe("573001112233");
    expect(cfg.alertHandoffWhatsapp).toBe(false);
    expect(cfg.ownerEmail).toBe("admin@burger.co");
    expect(cfg.alertHandoffEmail).toBe(true);

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const testRes = await app.fetch(
      new Request("http://localhost/admin/settings/test-handoff-alert", {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    expect(testRes.status).toBe(200);
    const testJson = (await testRes.json()) as {
      ok: boolean;
      sent: string[];
      skipped: string[];
    };
    expect(testJson.ok).toBe(true);
    expect(testJson.sent).toEqual(["Telegram"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("expone feed en vivo en /admin/notifications/feed con handoffs, pedidos y reservas y renderiza campana en layout", async () => {
    const db = new Db(ctx.db);
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const conv = await new ConversationsRepo(db).getOrCreate("instagram", "ig_123", "Laura");
    await new TicketsRepo(db).create({
      conversationId: conv.id,
      reason: "Cliente pidió asesor",
      summary: "Consulta sobre evento",
    });

    await new OrdersRepo(db).create({
      customerName: "Carlos",
      items: [{ menuItemId: "m1", name: "Burger", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "domicilio",
      kitchenStation: "cocina_oculta",
      source: "bot",
    });

    await new OrdersRepo(db).create({
      customerName: "Mesa 3",
      items: [{ menuItemId: "m1", name: "Burger", quantity: 2, unitPrice: 24000, subtotal: 48000 }],
      total: 48000,
      deliveryType: "mesa",
      kitchenStation: "cocina_local",
      tableName: "Mesa 3",
      source: "qr_mesa",
    });

    await new ReservationsRepo(db).create({
      name: "Diego",
      date: "2028-06-20",
      time: "20:00",
      partySize: 4,
      tableName: "Mesa 2",
    });

    const feedRes = await app.fetch(
      new Request("http://localhost/admin/notifications/feed", { headers }),
      ctx.env as any,
    );
    expect(feedRes.status).toBe(200);
    const feed = (await feedRes.json()) as {
      counts: { handoffs: number; orders: number; reservations: number; total: number };
      items: { kind: string; href: string }[];
    };
    expect(feed.counts).toEqual({ handoffs: 1, orders: 2, reservations: 1, total: 4 });
    expect(feed.items.find((i) => i.kind === "handoff")?.href).toBe(`/admin/conversations?id=${encodeURIComponent(conv.id)}`);
    expect(feed.items.find((i) => i.kind === "order")?.href).toBe("/admin/orders");
    expect(feed.items.find((i) => i.kind === "reservation")?.href).toBe("/admin/reservations");

    const overviewRes = await app.fetch(new Request("http://localhost/admin/overview", { headers }), ctx.env as any);
    expect(overviewRes.status).toBe(200);
    const overviewHtml = await overviewRes.text();
    expect(overviewHtml).toContain('id="admin-notif-btn"');
    expect(overviewHtml).toContain('id="admin-sound-btn"');
    expect(overviewHtml).toContain('id="admin-notif-dropdown"');
    expect(overviewHtml).toContain('id="admin-toast-container"');

    const connRes = await app.fetch(new Request("http://localhost/admin/connections", { headers }), ctx.env as any);
    expect(connRes.status).toBe(200);
    expect(await connRes.text()).toContain("Solo Transferencia a Humano");
  });
});
