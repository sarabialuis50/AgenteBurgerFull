import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { buildRestaurantSystemPrompt } from "../src/system-prompt";
import { loadRestaurantConfig } from "../src/config";
import { Db } from "../src/db/client";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { OrdersRepo } from "../src/db/orders";
import { SettingsRepo, SETTING_KEYS } from "../src/db/settings";
import { createTestEnv } from "./helpers/miniflare";

describe("Resumen de pedido al cliente", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
    await new MenuRepo(new Db(ctx.db)).create({
      category: "Hamburguesas",
      name: "Burger Doble Queso",
      price: 32000,
      available: true,
    });
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("incluye teléfono, medio de pago, subtotal, costo de domicilio y total", async () => {
    await new SettingsRepo(new Db(ctx.db)).set(SETTING_KEYS.DELIVERY_FEE, "5000");
    const res = await createValidatedOrder(ctx.env as any, {
      nombre: "Carlos Pérez",
      telefono: "3001234567",
      tipo: "domicilio",
      direccion: "Cra 15 #82-40, Apto 402",
      medioPago: "Nequi",
      notas: "Sin pepinillos",
      items: [{ producto: "Burger Doble Queso", cantidad: 2 }],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.subtotal).toBe(64000);
    expect(res.costoDomicilio).toBe(5000);
    expect(res.total).toBe(69000);
    expect(res.codigoCorto).toHaveLength(8);

    expect(res.resumen).toContain(`RESUMEN DE PEDIDO #${res.codigoCorto}`);
    expect(res.resumen).toContain("Cliente: Carlos Pérez");
    expect(res.resumen).toContain("Teléfono: +57 300 123 4567");
    expect(res.resumen).toContain("Modalidad: Domicilio");
    expect(res.resumen).toContain("Dirección: Cra 15 #82-40, Apto 402");
    expect(res.resumen).toContain("2x Burger Doble Queso — $32.000 c/u — $64.000");
    expect(res.resumen).toContain("Subtotal: $64.000");
    expect(res.resumen).toContain("Costo domicilio: $5.000");
    expect(res.resumen).toContain("Total: $69.000");
    expect(res.resumen).toContain("Medio de pago: Nequi");
    expect(res.resumen).toContain("Notas: Sin pepinillos");
    expect(res.resumen).toContain("Entrega estimada:");
  });

  it("para recoger no cobra domicilio y muestra el punto de recogida", async () => {
    const res = await createValidatedOrder(ctx.env as any, {
      nombre: "Ana Torres",
      telefono: "573009998877",
      tipo: "recoger",
      medioPago: "Efectivo",
      items: [{ producto: "Burger Doble Queso", cantidad: 1 }],
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.costoDomicilio).toBe(0);
    expect(res.total).toBe(32000);
    expect(res.resumen).toContain("Modalidad: Para recoger");
    expect(res.resumen).toContain("Recoger en:");
    expect(res.resumen).not.toContain("Costo domicilio:");
    expect(res.resumen).toContain("Medio de pago: Efectivo");
  });

  it("guarda el medio de pago en el pedido para el panel", async () => {
    const res = await createValidatedOrder(ctx.env as any, {
      nombre: "Carlos Pérez",
      telefono: "3001234567",
      tipo: "domicilio",
      direccion: "Cra 15 #82-40",
      medioPago: "Nequi",
      items: [{ producto: "Burger Doble Queso", cantidad: 1 }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const order = await new OrdersRepo(new Db(ctx.db)).getById(res.pedidoId as string);
    expect(order?.payment_method).toBe("Nequi");
    expect(order?.total).toBe(32000);
  });

  it("el prompt pide confirmar el medio de pago y enviar el resumen", async () => {
    await new SettingsRepo(new Db(ctx.db)).set(SETTING_KEYS.DELIVERY_FEE, "0");
    await new SettingsRepo(new Db(ctx.db)).set(SETTING_KEYS.POWER_ORDERS, "1");
    const cfg = await loadRestaurantConfig(ctx.env as any);
    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp");
    expect(prompt).toContain("medio_pago");
    expect(prompt).toContain("campo `resumen`");
    expect(prompt).toContain("EXACTAMENTE");
  });
});
