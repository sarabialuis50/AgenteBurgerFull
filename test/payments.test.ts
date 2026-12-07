import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { PaymentsRepo } from "../src/db/payments";
import { consultarMediosPagoTool } from "../src/tools/mediosPago";
import type { ReplyMedia } from "../src/channels/types";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

// PNG 1x1 válido en base64
const SAMPLE_QR_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("Medios de pago Colombia (/admin/payments) y tarjeta pública (/pagos/:slug)", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("inicializa los 6 medios de pago (con Efectivo primero y sin PayPal) y permite guardar cuenta, QR y activar", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const listRes = await app.fetch(
      new Request("http://localhost/admin/payments", { headers }),
      ctx.env as any,
    );
    expect(listRes.status).toBe(200);
    const listHtml = await listRes.text();
    for (const name of ["Efectivo", "Nequi", "Daviplata", "Bre-B", "Cuentas de Ahorro", "Bold"]) {
      expect(listHtml).toContain(name);
    }
    expect(listHtml).not.toContain("PayPal");
    expect(listHtml).not.toContain("pm-paypal");
    // Efectivo debe ser la primera tarjeta antes que Nequi
    const idxEfectivo = listHtml.indexOf('data-id="pm-efectivo"');
    const idxNequi = listHtml.indexOf('data-id="pm-nequi"');
    expect(idxEfectivo).toBeGreaterThan(-1);
    expect(idxNequi).toBeGreaterThan(-1);
    expect(idxEfectivo).toBeLessThan(idxNequi);
    expect(listHtml).not.toContain("Otros medios");

    // Guardar número Nequi y QR
    const saveRes = await app.fetch(
      new Request("http://localhost/admin/payments/pm-nequi", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          accountNumber: "3105551234",
          holderName: "Burger Full SAS",
          instructions: "Envía el pantallazo al finalizar.",
          qrDataUrl: SAMPLE_QR_DATA_URL,
        }),
      }),
      ctx.env as any,
    );
    expect(saveRes.status).toBe(200);

    // Activar Nequi
    const toggleRes = await app.fetch(
      new Request("http://localhost/admin/payments/pm-nequi/toggle", {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    expect(toggleRes.status).toBe(200);
    const toggleJson = (await toggleRes.json()) as { ok: boolean; enabled: number };
    expect(toggleJson.enabled).toBe(1);

    // Tarjeta pública /pagos/nequi?total=48000 sin login
    const cardRes = await app.fetch(
      new Request("http://localhost/pagos/nequi?total=48000"),
      ctx.env as any,
    );
    expect(cardRes.status).toBe(200);
    const cardHtml = await cardRes.text();
    expect(cardHtml).toContain("3105551234");
    expect(cardHtml).toContain("Copiar número / cuenta");
    expect(cardHtml).toContain("48.000");
    expect(cardHtml).toContain("/pagos/nequi/qr");

    // Imagen QR pública /pagos/nequi/qr
    const qrRes = await app.fetch(
      new Request("http://localhost/pagos/nequi/qr"),
      ctx.env as any,
    );
    expect(qrRes.status).toBe(200);
    expect(qrRes.headers.get("Content-Type")).toBe("image/png");
    const buf = await qrRes.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(20);
  });

  it("consultarMediosPago solo expone medios activos, genera tarjetaUrl y adjunta el QR", async () => {
    const repo = new PaymentsRepo(new Db(ctx.db));
    await repo.ensureDefaults();

    // Sin medios activos devuelve 0
    const emptyTool = consultarMediosPagoTool(ctx.env as any, { baseUrl: "https://bot.example.com" });
    const emptyRes = (await (emptyTool as any).execute({})) as { totalActivos: number };
    expect(emptyRes.totalActivos).toBe(0);

    // Activamos Nequi con QR
    await repo.update("pm-nequi", {
      accountNumber: "3009998877",
      holderName: "Burger Full",
      qrDataUrl: SAMPLE_QR_DATA_URL,
      enabled: true,
    });

    const attached: ReplyMedia[] = [];
    const tool = consultarMediosPagoTool(ctx.env as any, {
      baseUrl: "https://bot.example.com",
      onAttachMedia: (m) => attached.push(m),
    });

    const res = (await (tool as any).execute({
      metodo: "Nequi",
      total: 32000,
      pedidoId: "ped-123",
    })) as {
      totalActivos: number;
      coincidenciaExacta: boolean;
      medios: { medio: string; cuenta: string; tarjetaUrl: string; tieneQr: boolean }[];
    };

    expect(res.totalActivos).toBe(1);
    expect(res.coincidenciaExacta).toBe(true);
    expect(res.medios[0].medio).toBe("Nequi");
    expect(res.medios[0].cuenta).toBe("3009998877");
    expect(res.medios[0].tieneQr).toBe(true);
    expect(res.medios[0].tarjetaUrl).toBe("https://bot.example.com/pagos/nequi?total=32000&pedido=ped-123");

    expect(attached).toHaveLength(1);
    expect(attached[0].type).toBe("image");
    expect(attached[0].url).toBe("https://bot.example.com/pagos/nequi/qr");
  });
});
