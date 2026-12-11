import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { MessagesRepo } from "../src/db/messages";
import { claimMessageId } from "../src/db/dedup";
import {
  isOptOut,
  isOverDailyCap,
  isRepeatSpam,
  matchHandoffKeyword,
} from "../src/guardrails";
import { triggerHandoff } from "../src/tools/handoffHumano";
import { runDailyCron } from "../src/cron/daily";
import { createTestEnv } from "./helpers/miniflare";

describe("Guardrails, opt-out, anti-spam, handoff y deduplicación", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("opt-out detecta 'No, gracias', marca no_followup=1 y NO pausa la conversación", async () => {
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const conv = await convs.getOrCreate("whatsapp", "573001110000", "Juan");

    expect(isOptOut("No, gracias")).toBe(true);
    expect(isOptOut("ya no me interesa")).toBe(true);
    expect(isOptOut("Quiero una burger")).toBe(false);

    await convs.markNoFollowup(conv.id);
    const updated = await convs.getById(conv.id);
    expect(updated?.no_followup).toBe(1);
    expect(updated?.paused_until).toBeNull();
    expect(await convs.isPaused(conv.id)).toBe(false);
  });

  it("anti-spam detecta 3 mensajes idénticos en los últimos 5", async () => {
    const db = new Db(ctx.db);
    const conv = await new ConversationsRepo(db).getOrCreate("whatsapp", "573002220000");
    const msgs = new MessagesRepo(db);

    await msgs.append({ conversationId: conv.id, role: "user", content: "Hola menú" });
    expect(await isRepeatSpam(db, conv.id, "  hola   menu ")).toBe(false);

    await msgs.append({ conversationId: conv.id, role: "user", content: "hola menú" });
    expect(await isRepeatSpam(db, conv.id, "HOLA MENÚ")).toBe(true);
  });

  it("tope diario detecta >= 50 turnos en 24h", async () => {
    const db = new Db(ctx.db);
    const conv = await new ConversationsRepo(db).getOrCreate("telegram", "999111");
    const msgs = new MessagesRepo(db);
    const now = Date.now();

    for (let i = 0; i < 50; i++) {
      await msgs.append({
        conversationId: conv.id,
        role: "user",
        content: `Mensaje ${i}`,
        createdAt: now - i * 1000,
      });
    }
    expect(await isOverDailyCap(db, conv.id, 50, now)).toBe(true);
  });

  it("handoff crea ticket abierto y pausa la conversación", async () => {
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const conv = await convs.getOrCreate("whatsapp", "573003330000", "Marta");

    expect(matchHandoffKeyword("Quiero hablar con el gerente")).toBe("gerente");

    const res = await triggerHandoff(ctx.env as any, conv.id, "queja", "Pedido tardó mucho");
    expect(res.ticketId).toBeTruthy();
    expect(await convs.isPaused(conv.id)).toBe(true);

    const refreshed = await convs.getById(conv.id);
    expect(refreshed?.open_ticket_id).toBe(res.ticketId);
  });

  it("deduplicación bloquea el mismo message_id dentro de 10 minutos", async () => {
    const db = new Db(ctx.db);
    const now = Date.now();
    expect(await claimMessageId(db, "wamid.abc", "whatsapp", now)).toBe(true);
    expect(await claimMessageId(db, "wamid.abc", "whatsapp", now + 60_000)).toBe(false);
    expect(await claimMessageId(db, "wamid.abc", "whatsapp", now + 11 * 60_000)).toBe(true);
  });

  it("cron diario purga mensajes con más de 12 meses de antigüedad", async () => {
    const db = new Db(ctx.db);
    const conv = await new ConversationsRepo(db).getOrCreate("web", "sess_old");
    const msgs = new MessagesRepo(db);
    const now = Date.now();
    const thirteenMonthsAgo = now - 400 * 24 * 3600_000;

    await msgs.append({
      conversationId: conv.id,
      role: "user",
      content: "Mensaje viejo",
      createdAt: thirteenMonthsAgo,
    });
    await msgs.append({
      conversationId: conv.id,
      role: "user",
      content: "Mensaje reciente",
      createdAt: now - 1000,
    });

    const report = await runDailyCron(ctx.env as any, now);
    expect(report.purgedMessages).toBe(1);
    const remaining = await msgs.lastN(conv.id, 10);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].content).toBe("Mensaje reciente");
  });

  it("cron diario borra conversaciones > 12 meses y anonimiza PII de pedidos > 2 años", async () => {
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const now = Date.now();
    const fourteenMonthsAgo = now - 400 * 24 * 3600_000;
    const threeYearsAgo = now - 3 * 365 * 24 * 3600_000;

    const oldConv = await convs.getOrCreate("web", "sess_retention_old");
    const recentConv = await convs.getOrCreate("web", "sess_retention_recent");
    await db.run("UPDATE conversations SET last_message_at = ? WHERE id = ?", [
      fourteenMonthsAgo,
      oldConv.id,
    ]);
    await new MessagesRepo(db).append({
      conversationId: oldConv.id,
      role: "user",
      content: "Dato personal antiguo",
      createdAt: fourteenMonthsAgo,
    });

    const oldOrderId = crypto.randomUUID();
    const recentOrderId = crypto.randomUUID();
    await db.run(
      `INSERT INTO orders
       (id, conversation_id, customer_name, customer_phone, items_json, total, delivery_type,
        kitchen_station, source, address, notes, status, created_at)
       VALUES (?, ?, ?, ?, '[]', 18000, 'domicilio', 'cocina_oculta', 'bot', ?, ?, 'entregado', ?)`,
      [oldOrderId, oldConv.id, "Cliente Antiguo", "3001112222", "Calle Vieja", "Nota vieja", threeYearsAgo],
    );
    await db.run(
      `INSERT INTO orders
       (id, conversation_id, customer_name, customer_phone, items_json, total, delivery_type,
        kitchen_station, source, address, notes, status, created_at)
       VALUES (?, ?, ?, ?, '[]', 22000, 'domicilio', 'cocina_oculta', 'bot', ?, ?, 'entregado', ?)`,
      [recentOrderId, recentConv.id, "Cliente Reciente", "3003334444", "Calle Nueva", "Nota nueva", now - 1000],
    );

    const report = await runDailyCron(ctx.env as any, now);
    expect(report.purgedConversations).toBe(1);
    expect(report.anonymizedOrders).toBe(1);

    expect(await convs.getById(oldConv.id)).toBeNull();
    expect(await db.all("SELECT id FROM messages WHERE conversation_id = ?", [oldConv.id])).toHaveLength(0);
    expect(await convs.getById(recentConv.id)).not.toBeNull();

    const oldOrder = await db.first<{
      customer_name: string | null;
      customer_phone: string | null;
      address: string | null;
      notes: string | null;
      total: number;
    }>("SELECT customer_name, customer_phone, address, notes, total FROM orders WHERE id = ?", [
      oldOrderId,
    ]);
    expect(oldOrder?.customer_name).toBe("Cliente eliminado");
    expect(oldOrder?.customer_phone).toBeNull();
    expect(oldOrder?.address).toBeNull();
    expect(oldOrder?.notes).toBeNull();
    expect(oldOrder?.total).toBe(18000);

    const recentOrder = await db.first<{ customer_name: string | null }>(
      "SELECT customer_name FROM orders WHERE id = ?",
      [recentOrderId],
    );
    expect(recentOrder?.customer_name).toBe("Cliente Reciente");
  });
});
