import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { MessagesRepo } from "../src/db/messages";
import { SETTING_KEYS, SettingsRepo } from "../src/db/settings";
import { calculateWhatsAppUsage, getWhatsAppUsage } from "../src/whatsappUsage";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Consumo de mensajes WhatsApp (1,000 gratis) y costos", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("descuenta desde 1,000 gratis y luego suma mensajes extra con costo diario y 30d", () => {
    // Caso 1: dentro de los 1,000 gratis
    const free = calculateWhatsAppUsage(
      { usedMonth: 250, usedBeforeTodayInMonth: 200, usedToday: 50, used30d: 250 },
      { freeLimit: 1000, unitCostUsd: 0.0125 },
    );
    expect(free.freeRemaining).toBe(750);
    expect(free.overageMonth).toBe(0);
    expect(free.billableToday).toBe(0);
    expect(free.todayCostUsd).toBe(0);
    expect(free.cost30dUsd).toBe(0);

    // Caso 2: cruza los 1,000 hoy (995 previos + 15 hoy -> 10 facturables hoy)
    const cross = calculateWhatsAppUsage(
      { usedMonth: 1010, usedBeforeTodayInMonth: 995, usedToday: 15, used30d: 1010 },
      { freeLimit: 1000, unitCostUsd: 0.0125 },
    );
    expect(cross.freeRemaining).toBe(0);
    expect(cross.overageMonth).toBe(10);
    expect(cross.billableToday).toBe(10);
    expect(cross.todayCostUsd).toBeCloseTo(0.125, 6);
    expect(cross.cost30dUsd).toBeCloseTo(0.125, 6);

    // Caso 3: ya excedido anteriormente (1050 previos + 20 hoy -> 20 facturables hoy, 70 mes)
    const over = calculateWhatsAppUsage(
      { usedMonth: 1070, usedBeforeTodayInMonth: 1050, usedToday: 20, used30d: 1070 },
      { freeLimit: 1000, unitCostUsd: 0.0125 },
    );
    expect(over.freeRemaining).toBe(0);
    expect(over.overageMonth).toBe(70);
    expect(over.billableToday).toBe(20);
    expect(over.todayCostUsd).toBeCloseTo(0.25, 6);
    expect(over.cost30dUsd).toBeCloseTo(0.875, 6);
  });

  it("solo cuenta mensajes salientes del canal whatsapp en D1 y renderiza Resumen y Costos", async () => {
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const msgs = new MessagesRepo(db);

    const waConv = await convs.getOrCreate("whatsapp", "573001112233", "Pedro");
    const tgConv = await convs.getOrCreate("telegram", "999888", "Luis");

    const now = Date.UTC(2026, 11, 15, 18, 0, 0);
    // Configuramos cuota de 5 gratis para probar el cruce rápido en D1
    await new SettingsRepo(db).setMany({
      [SETTING_KEYS.WA_FREE_MONTHLY_LIMIT]: "5",
      [SETTING_KEYS.WA_MSG_COST_USD]: "0.02",
    });

    // 4 mensajes previos del mes en WhatsApp + 3 mensajes hoy = 7 total (2 extras cobrados hoy)
    for (let i = 0; i < 4; i++) {
      await msgs.append({
        conversationId: waConv.id,
        role: "assistant",
        content: `Previo ${i}`,
        createdAt: now - 3 * 24 * 3600_000 + i * 1000,
      });
    }
    for (let i = 0; i < 3; i++) {
      await msgs.append({
        conversationId: waConv.id,
        role: i === 2 ? "owner" : "assistant",
        content: `Hoy ${i}`,
        createdAt: now - 2 * 3600_000 + i * 1000,
      });
    }
    // Mensajes entrantes de usuario y de Telegram NO deben contar para cuota saliente de WhatsApp
    await msgs.append({
      conversationId: waConv.id,
      role: "user",
      content: "Hola",
      createdAt: now - 1000,
    });
    await msgs.append({
      conversationId: tgConv.id,
      role: "assistant",
      content: "Hola Telegram",
      createdAt: now - 1000,
    });

    const stats = await getWhatsAppUsage(db, { freeLimit: 5, unitCostUsd: 0.02, timezone: "UTC" }, now);
    expect(stats.usedMonth).toBe(7);
    expect(stats.freeRemaining).toBe(0);
    expect(stats.overageMonth).toBe(2);
    expect(stats.billableToday).toBe(2);
    expect(stats.todayCostUsd).toBeCloseTo(0.04, 6);
    expect(stats.cost30dUsd).toBeCloseTo(0.04, 6);

    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const overviewRes = await app.fetch(
      new Request("http://localhost/admin/overview", { headers }),
      ctx.env as any,
    );
    expect(overviewRes.status).toBe(200);
    const overviewHtml = await overviewRes.text();
    // Resumen ya no muestra tarjetas de costos (viven en /admin/costs)
    expect(overviewHtml).not.toContain("WhatsApp (mes)");
    expect(overviewHtml).not.toContain("Costo IA del día");
    expect(overviewHtml).toContain("Pedidos pendientes");
    expect(overviewHtml).toContain("Mesas libres");

    const costsRes = await app.fetch(
      new Request("http://localhost/admin/costs", { headers }),
      ctx.env as any,
    );
    expect(costsRes.status).toBe(200);
    const costsHtml = await costsRes.text();
    expect(costsHtml).toContain("Gasto WhatsApp estimado hoy (24h)");
    expect(costsHtml).toContain("Gasto WhatsApp estimado últimos 30 días");
  });
});
