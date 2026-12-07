import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { SupportAgent } from "../src/agent";
import { chunkReply } from "../src/channels/router";
import { loadRestaurantConfig } from "../src/config";
import { matchHandoffKeyword } from "../src/guardrails";
import { buildRestaurantSystemPrompt } from "../src/system-prompt";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { MessagesRepo } from "../src/db/messages";
import { OrdersRepo } from "../src/db/orders";
import { TicketsRepo } from "../src/db/tickets";
import { SETTING_KEYS, SettingsRepo } from "../src/db/settings";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

function createMockDoState() {
  const store = new Map<string, unknown>();
  let alarmAt: number | null = null;
  return {
    storage: {
      async get<T>(key: string): Promise<T | undefined> {
        return store.get(key) as T | undefined;
      },
      async put(key: string, val: unknown): Promise<void> {
        store.set(key, val);
      },
      async setAlarm(ts: number): Promise<void> {
        alarmAt = ts;
      },
      getAlarmAt() {
        return alarmAt;
      },
    },
  };
}

describe("Ajustes del Agente (/admin/agent-settings)", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("renderiza Ajustes en primer lugar de Mi agente con opciones de 1s y 2s y redirige /admin/ajustes", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const redir = await app.fetch(
      new Request("http://localhost/admin/ajustes", { headers }),
      ctx.env as any,
    );
    expect(redir.status).toBe(302);
    expect(redir.headers.get("Location")).toBe("/admin/agent-settings");

    const res = await app.fetch(
      new Request("http://localhost/admin/agent-settings", { headers }),
      ctx.env as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();

    expect(html).toContain("Ajustes del Agente");
    expect(html).toContain("Primera respuesta instantánea (1 segundo)");
    expect(html).toContain("Ultra rápido");
    expect(html).toContain("(2 segundos)");
    expect(html).toContain("Rápido");
    expect(html).toContain("(5 segundos)");
    expect(html).toContain("Burbujas cortas");
    expect(html).toContain("Superpoderes");
    expect(html).toContain("Pide reseñas");
    expect(html).toContain("Palabras que piden un humano");
    expect(html).toContain("BOT EN LÍNEA");

    const idxAjustes = html.indexOf('href="/admin/agent-settings"');
    const idxMejoras = html.indexOf('href="/admin/improvements"');
    const idxConexiones = html.indexOf('href="/admin/connections"');
    expect(idxAjustes).toBeGreaterThan(-1);
    expect(idxMejoras).toBeGreaterThan(idxAjustes);
    expect(idxConexiones).toBeGreaterThan(idxMejoras);
  });

  it("persiste tono, primera respuesta instantánea, agrupación 5s, estilo burbujas, estado en pausa, superpoderes e identidad", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const form = new URLSearchParams({
      tone_preset: "divertido",
      instant_first_reply: "1",
      buffer_seconds: "5",
      message_style: "burbujas",
      bot_status: "paused",
      power_orders: "1",
      power_payments: "1",
      power_handoff: "1",
      power_reviews: "1",
      bot_name: "Burger Chef Bot",
      business_info: "Domicilios en toda Bogotá",
      extra_instructions: "Ofrece siempre combo con papas",
      handoff_keywords: "reembolso, supervisor nocturno",
    });

    const saveRes = await app.fetch(
      new Request("http://localhost/admin/agent-settings", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      }),
      ctx.env as any,
    );
    expect(saveRes.status).toBe(303);
    expect(saveRes.headers.get("Location")).toBe("/admin/agent-settings?saved=1");

    const pageRes = await app.fetch(
      new Request("http://localhost/admin/agent-settings?saved=1", { headers }),
      ctx.env as any,
    );
    const html = await pageRes.text();
    expect(html).toContain("BOT EN PAUSA");
    expect(html).toContain("Burger Chef Bot");
    expect(html).toContain("reembolso, supervisor nocturno");

    const raw = await new SettingsRepo(new Db(ctx.db)).getAll();
    expect(raw[SETTING_KEYS.INSTANT_FIRST_REPLY]).toBe("1");
    expect(raw[SETTING_KEYS.BUFFER_SECONDS]).toBe("5");
    expect(raw[SETTING_KEYS.MESSAGE_STYLE]).toBe("burbujas");
    expect(raw[SETTING_KEYS.BOT_ACTIVE]).toBe("0");
    expect(raw[SETTING_KEYS.POWER_RESERVATIONS]).toBe("0");
    expect(raw[SETTING_KEYS.POWER_MEDIA]).toBe("0");
    expect(raw[SETTING_KEYS.POWER_REVIEWS]).toBe("1");
  });

  it("primera pregunta es instantánea (1s) y las siguientes esperan para agrupar mensajes y ahorrar tokens", async () => {
    const db = new Db(ctx.db);
    const settings = new SettingsRepo(db);
    const convs = new ConversationsRepo(db);
    const msgsRepo = new MessagesRepo(db);

    await settings.setMany({
      [SETTING_KEYS.BOT_ACTIVE]: "1",
      [SETTING_KEYS.INSTANT_FIRST_REPLY]: "1",
      [SETTING_KEYS.BUFFER_SECONDS]: "5",
      [SETTING_KEYS.HANDOFF_KEYWORDS]: "reembolso, devolución",
    });

    expect(matchHandoffKeyword("Quiero un reembolso por favor", ["reembolso"])).toBe("reembolso");

    // 1) Primera interacción del cliente en chat nuevo -> 1 segundo
    const doState1 = createMockDoState();
    const agent1 = new SupportAgent(doState1 as any, ctx.env as any);
    const t0 = Date.now();
    await agent1.ingest({
      channel: "whatsapp",
      channelUserId: "573009998877",
      text: "Hola, qué hamburguesas tienen?",
    });
    const firstAlarmDelta = doState1.storage.getAlarmAt()! - t0;
    expect(firstAlarmDelta).toBeGreaterThanOrEqual(500);
    expect(firstAlarmDelta).toBeLessThanOrEqual(2000);

    // Si el cliente manda un segundo mensaje enseguida mientras aún no se ha enviado el primero,
    // cambia inmediatamente al modo agrupación (5s) para ahorrar tokens.
    const t0b = Date.now();
    await agent1.ingest({
      channel: "whatsapp",
      channelUserId: "573009998877",
      text: "Y cuánto vale el domicilio?",
    });
    const burstAlarmDelta = doState1.storage.getAlarmAt()! - t0b;
    expect(burstAlarmDelta).toBeGreaterThanOrEqual(4000);

    // 2) En una conversación que ya tiene respuesta del bot, la siguiente pregunta también espera 5s
    const convFollow = await convs.getOrCreate("whatsapp", "573007776655", "Laura");
    await msgsRepo.append({ conversationId: convFollow.id, role: "user", content: "Hola" });
    await msgsRepo.append({ conversationId: convFollow.id, role: "assistant", content: "¡Hola Laura! ¿Qué deseas pedir?" });

    const doStateFollow = createMockDoState();
    const agentFollow = new SupportAgent(doStateFollow as any, ctx.env as any);
    const t1 = Date.now();
    await agentFollow.ingest({
      channel: "whatsapp",
      channelUserId: "573007776655",
      text: "Necesito un reembolso",
    });
    const followAlarmDelta = doStateFollow.storage.getAlarmAt()! - t1;
    expect(followAlarmDelta).toBeGreaterThanOrEqual(4000);

    await agentFollow.alarm();
    const convAfterHandoff = await convs.getByChannelUser("whatsapp", "573007776655");
    expect(convAfterHandoff?.open_ticket_id).toBeTruthy();
    const tickets = await new TicketsRepo(db).listOpen(5);
    expect(tickets.some((t) => t.id === convAfterHandoff?.open_ticket_id)).toBe(true);

    // 3) Si instant_first_reply = "0", incluso el primer mensaje espera los 5s configurados
    await settings.set(SETTING_KEYS.INSTANT_FIRST_REPLY, "0");
    const doStateNoInstant = createMockDoState();
    const agentNoInstant = new SupportAgent(doStateNoInstant as any, ctx.env as any);
    const t2 = Date.now();
    await agentNoInstant.ingest({
      channel: "whatsapp",
      channelUserId: "573004445566",
      text: "Buenas noches",
    });
    expect(doStateNoInstant.storage.getAlarmAt()! - t2).toBeGreaterThanOrEqual(4000);

    // 4) Bot en pausa global: guarda mensaje del cliente pero NO programa alarma ni responde
    await settings.set(SETTING_KEYS.BOT_ACTIVE, "0");
    const doState2 = createMockDoState();
    const agent2 = new SupportAgent(doState2 as any, ctx.env as any);
    await agent2.ingest({
      channel: "whatsapp",
      channelUserId: "573001112233",
      text: "Hola, están abiertos?",
    });
    expect(doState2.storage.getAlarmAt()).toBeNull();
    const pausedConv = await convs.getByChannelUser("whatsapp", "573001112233");
    const msgs = await msgsRepo.lastN(pausedConv!.id, 5);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].role).toBe("user");

    // 5) Estilo de mensaje "burbujas" separa párrafos en mensajes individuales
    const bubbles = chunkReply("¡Hola!\n\nHoy tenemos Doble Cheese a $28.000.\n\n¿Te la preparo?", 1400, "burbujas");
    expect(bubbles).toEqual([
      "¡Hola!",
      "Hoy tenemos Doble Cheese a $28.000.",
      "¿Te la preparo?",
    ]);
  });

  it("Pide reseñas incluye el link de Google en el prompt e invita al concluir un pedido", async () => {
    const db = new Db(ctx.db);
    const settings = new SettingsRepo(db);
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const reviewUrl = "https://g.page/r/burger-full/review";

    // Sin activar power_reviews, el prompt NO debe incluir el link de reseñas
    await settings.set(SETTING_KEYS.REVIEW_URL, reviewUrl);
    const cfgOff = await loadRestaurantConfig(ctx.env as any);
    expect(buildRestaurantSystemPrompt(cfgOff, "web")).not.toContain(reviewUrl);

    // Con power_reviews activo + reviewUrl, el prompt SÍ incluye la invitación a Google
    await settings.set(SETTING_KEYS.POWER_REVIEWS, "1");
    const cfgOn = await loadRestaurantConfig(ctx.env as any);
    expect(buildRestaurantSystemPrompt(cfgOn, "web")).toContain(reviewUrl);

    // Al pasar un pedido a "entregado", envía y guarda la invitación a reseña en el chat
    const conv = await new ConversationsRepo(db).getOrCreate("web", "sess_review_order", "Carlos");
    const orderId = await new OrdersRepo(db).create({
      conversationId: conv.id,
      customerName: "Carlos",
      items: [{ menuItemId: "m1", name: "Burger Full", quantity: 1, unitPrice: 28000, subtotal: 28000 }],
      total: 28000,
      deliveryType: "recoger",
    });

    const deliverRes = await app.fetch(
      new Request(`http://localhost/admin/orders/${orderId}/status`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ status: "entregado" }).toString(),
      }),
      ctx.env as any,
    );
    expect(deliverRes.status).toBe(303);

    const msgs1 = await new MessagesRepo(db).lastN(conv.id, 10);
    expect(msgs1).toHaveLength(1);
    expect(msgs1[0].role).toBe("assistant");
    expect(msgs1[0].content).toContain("Carlos");
    expect(msgs1[0].content).toContain(reviewUrl);

    // Si se vuelve a guardar "entregado", NO duplica la invitación
    await app.fetch(
      new Request(`http://localhost/admin/orders/${orderId}/status`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ status: "entregado" }).toString(),
      }),
      ctx.env as any,
    );
    const msgs2 = await new MessagesRepo(db).lastN(conv.id, 10);
    expect(msgs2).toHaveLength(1);
  });
});
