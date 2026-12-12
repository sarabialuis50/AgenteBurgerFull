import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { OrdersRepo } from "../src/db/orders";
import { ReservationsRepo } from "../src/db/reservations";
import { TablesRepo } from "../src/db/tables";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { loadRestaurantConfig } from "../src/config";
import { computeAiAnalytics } from "../src/admin/aiAnalytics";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Análisis IA · Centro Contable & Gerencial BI (Opción B Dual)", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("renderiza /admin/ai-analytics con selector de sede, P&L dual y el diseño exacto del Consultor IA", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/ai-analytics?period=7d&kitchen=all&tab=contable", { headers }),
      ctx.env as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Análisis IA");
    expect(html).toContain("Analítica unificada de todo el negocio");
    expect(html).toContain("(+) Cocina Oculta (Domicilios)");
    expect(html).toContain("(+) Local Físico (Mesas &amp; Recoger)");
    expect(html).toContain("(=) Ingreso Neto Consolidado");
    expect(html).toContain("Pedidos QR en Mesas");
    expect(html).toContain("Cocina Oculta");
    expect(html).toContain("Cocina Local");
    expect(html).toContain("DeepSeek · deepseek-chat");
    expect(html).toContain("animate-ping");
    expect(html).not.toContain("Auditoría en Vivo");
    expect(html).not.toContain("Operación sin Alertas");
  });

  it("calcula métricas duales, adopción QR en mesas, mesas/reservas y respeta filtro por sede", async () => {
    const db = new Db(ctx.env.DB);
    const convRepo = new ConversationsRepo(db);
    const ordersRepo = new OrdersRepo(db);
    const reservationsRepo = new ReservationsRepo(db);
    const tablesRepo = new TablesRepo(db);
    const menuRepo = new MenuRepo(db);

    const mesa1 = await tablesRepo.create({
      name: "Mesa 1",
      zone: "Salón",
      capacity: 4,
      status: "ocupada",
    });
    await tablesRepo.create({
      name: "Mesa 2",
      zone: "Salón",
      capacity: 2,
      status: "disponible",
    });

    const burger = await menuRepo.create({
      category: "Hamburguesas",
      name: "Burger Clásica",
      description: "Carne artesanal",
      price: 24000,
      available: true,
    });
    await menuRepo.create({
      category: "Bebidas",
      name: "Limonada de Coco",
      description: "Natural",
      price: 10000,
      available: false,
    });

    const waConv = await convRepo.getOrCreate("whatsapp", "573001112233", "Ana Gómez");

    await ordersRepo.create({
      conversationId: waConv.id,
      customerName: "Ana Gómez",
      customerPhone: "573001112233",
      items: [{ menuItemId: burger.id, name: "Burger Clásica", quantity: 2, unitPrice: 24000, subtotal: 48000 }],
      total: 48000,
      deliveryType: "domicilio",
      kitchenStation: "cocina_oculta",
      source: "bot",
    });

    await ordersRepo.create({
      customerName: "Mesa 1",
      items: [{ menuItemId: burger.id, name: "Burger Clásica", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "mesa",
      kitchenStation: "cocina_local",
      tableId: mesa1.id,
      tableName: "Mesa 1",
      source: "qr_mesa",
    });

    await ordersRepo.create({
      customerName: "Luis",
      items: [{ menuItemId: burger.id, name: "Burger Clásica", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "recoger",
      kitchenStation: "cocina_local",
      source: "bot",
    });

    await reservationsRepo.create({
      conversationId: waConv.id,
      name: "Laura Pérez",
      phone: "573009998877",
      date: "2026-12-20",
      time: "19:30",
      partySize: 4,
    });

    const cfg = await loadRestaurantConfig(ctx.env as any);

    const allData = await computeAiAnalytics(db, cfg, "all", "all");
    expect(allData.kpis.ingresosNetos).toBe(96000);
    expect(allData.kpis.ventasOculta).toBe(48000);
    expect(allData.kpis.pedidosOculta).toBe(1);
    expect(allData.kpis.ventasLocal).toBe(48000);
    expect(allData.kpis.pedidosLocal).toBe(2);
    expect(allData.kpis.pedidosQrMesa).toBe(1);
    expect(allData.kpis.ventasQrMesa).toBe(24000);
    expect(allData.kpis.mesasOcupadas).toBe(1);
    expect(allData.kpis.mesasTotales).toBe(2);
    expect(allData.kpis.reservasPeriodo).toBe(1);
    expect(allData.serviceChannels.map((s) => s.key)).toEqual(["domicilio", "mesa", "recoger"]);

    const qrChannel = allData.socialChannels.find((c) => c.channel === "qr_mesa");
    expect(qrChannel?.orders).toBe(1);
    expect(qrChannel?.revenue).toBe(24000);

    const ocultaOnly = await computeAiAnalytics(db, cfg, "all", "cocina_oculta");
    expect(ocultaOnly.kpis.ingresosNetos).toBe(48000);
    expect(ocultaOnly.kpis.pedidosProcesados).toBe(1);

    const localOnly = await computeAiAnalytics(db, cfg, "all", "cocina_local");
    expect(localOnly.kpis.ingresosNetos).toBe(48000);
    expect(localOnly.kpis.pedidosProcesados).toBe(2);
    expect(localOnly.kpis.pedidosQrMesa).toBe(1);
  });

  it("responde consultas sobre Cocina Oculta vs Local y QR en mesas en POST /admin/ai-analytics/chat", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const resCompare = await app.fetch(
      new Request("http://localhost/admin/ai-analytics/chat", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "¿Cómo va el comparativo entre Cocina Oculta y el Local Físico?",
          period: "all",
          kitchen: "all",
          history: [],
        }),
      }),
      ctx.env as any,
    );
    expect(resCompare.status).toBe(200);
    const jsonCompare = (await resCompare.json()) as { reply: string };
    expect(jsonCompare.reply).toContain("Cocina Oculta");
    expect(jsonCompare.reply).toContain("Cocina Local");

    const resQr = await app.fetch(
      new Request("http://localhost/admin/ai-analytics/chat", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "¿Cuántos pedidos han entrado por QR en Mesas?",
          period: "all",
          kitchen: "cocina_local",
          history: [],
        }),
      }),
      ctx.env as any,
    );
    expect(resQr.status).toBe(200);
    const jsonQr = (await resQr.json()) as {
      reply: string;
      provider: string;
      model: string;
      source: string;
    };
    expect(jsonQr.reply).toContain("QR en Mesa");
    expect(jsonQr.provider).toBe("deepseek");
    expect(jsonQr.model).toBe("deepseek-chat");
  });

  it("usa exclusivamente DeepSeek en Análisis IA (aislado de OPENAI_API_KEY) y expone POST /admin/ai-analytics/insights + ajustes DeepSeek", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const db = new Db(ctx.env.DB);
    const cfg = await loadRestaurantConfig(ctx.env as any);

    // Aunque OPENAI_API_KEY esté presente en ctx.env, Análisis IA solo verifica DEEPSEEK_API_KEY
    expect(ctx.env.OPENAI_API_KEY).toBeTruthy();
    const analytics = await computeAiAnalytics(db, cfg, "all", "all", Date.now(), ctx.env as any);
    expect(analytics.aiEngine.provider).toBe("deepseek");
    expect(analytics.aiEngine.model).toBe("deepseek-chat");
    expect(analytics.aiEngine.configured).toBe(false);

    // Endpoint de diagnóstico prioritario con DeepSeek
    const resInsights = await app.fetch(
      new Request("http://localhost/admin/ai-analytics/insights", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ period: "all", kitchen: "all" }),
      }),
      ctx.env as any,
    );
    expect(resInsights.status).toBe(200);
    const insightsJson = (await resInsights.json()) as {
      provider: string;
      model: string;
      source: string;
      recommendations: { title: string; detail: string; tone: string }[];
      summaryReply: string;
    };
    expect(insightsJson.provider).toBe("deepseek");
    expect(insightsJson.model).toBe("deepseek-chat");
    expect(insightsJson.recommendations).toHaveLength(3);
    expect(insightsJson.summaryReply).toContain("Cocina Oculta");

    // Configuración dedicada de DeepSeek en /admin/settings
    const getSettings = await app.fetch(
      new Request("http://localhost/admin/settings", { headers }),
      ctx.env as any,
    );
    expect(getSettings.status).toBe(200);
    const settingsHtml = await getSettings.text();
    expect(settingsHtml).toContain("Motor DeepSeek");
    expect(settingsHtml).toContain("deepseek_model");
    expect(settingsHtml).toContain("deepseek_api_key");

    const form = new URLSearchParams();
    form.set("deepseek_model", "deepseek-reasoner");
    form.set("deepseek_api_key", "sk-deepseek-test-123");
    const postSettings = await app.fetch(
      new Request("http://localhost/admin/settings", {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      }),
      ctx.env as any,
    );
    expect(postSettings.status).toBe(303);

    const updatedCfg = await loadRestaurantConfig(ctx.env as any);
    expect(updatedCfg.deepseekModel).toBe("deepseek-reasoner");
    expect(updatedCfg.deepseekApiKey).toBe("sk-deepseek-test-123");

    const configuredAnalytics = await computeAiAnalytics(
      db,
      updatedCfg,
      "all",
      "all",
      Date.now(),
      ctx.env as any,
    );
    expect(configuredAnalytics.aiEngine.configured).toBe(true);
    expect(configuredAnalytics.aiEngine.model).toBe("deepseek-reasoner");
  });
});
