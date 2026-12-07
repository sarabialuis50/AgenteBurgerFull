import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Db } from "../src/db/client";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { SETTING_KEYS, SettingsRepo } from "../src/db/settings";
import { createValidatedReservation } from "../src/tools/crearReserva";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { consultarHorarioTool } from "../src/tools/consultarHorario";
import { KbRepo } from "../src/db/kb";
import { searchKnowledgeBase } from "../src/kb/index";
import { createTestEnv } from "./helpers/miniflare";

describe("Flujos del restaurante (Horarios, Reservas, Pedidos, KB)", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("consultarHorario devuelve sede, teléfono y estado de apertura", async () => {
    const tool = consultarHorarioTool(ctx.env as any);
    const res = (await (tool as any).execute({})) as {
      restaurante: string;
      sedes: unknown[];
      horarioHoy: string;
    };
    expect(res.restaurante).toBe("Burger Full");
    expect(res.sedes.length).toBeGreaterThan(0);
    expect(res.horarioHoy).toBeTruthy();
  });

  it("crearReserva valida fecha futura, horario y cupo máximo por franja", async () => {
    const db = new Db(ctx.db);
    await new SettingsRepo(db).set(SETTING_KEYS.MAX_PARTY_PER_SLOT, "10");

    // Fecha pasada debe fallar
    const past = await createValidatedReservation(ctx.env as any, {
      nombre: "Laura",
      fecha: "2020-01-10",
      hora: "19:00",
      personas: 2,
    });
    expect(past.ok).toBe(false);

    // Fecha futura fuera de horario (03:00 AM) debe fallar
    const late = await createValidatedReservation(ctx.env as any, {
      nombre: "Laura",
      fecha: "2028-06-15",
      hora: "03:00",
      personas: 2,
    });
    expect(late.ok).toBe(false);

    // Reserva válida dentro de horario
    const okRes = await createValidatedReservation(ctx.env as any, {
      nombre: "Laura Gómez",
      telefono: "3001234567",
      fecha: "2028-06-15", // jueves
      hora: "19:30",
      personas: 8,
    });
    expect(okRes.ok).toBe(true);

    // Segunda reserva en la misma franja que excede el cupo de 10 (8 + 4 > 10) debe fallar
    const overCap = await createValidatedReservation(ctx.env as any, {
      nombre: "Pedro",
      fecha: "2028-06-15",
      hora: "19:30",
      personas: 4,
    });
    expect(overCap.ok).toBe(false);
    expect(overCap.error).toContain("cupo");
  });

  it("crearPedido valida disponibilidad, exige dirección en domicilio y calcula total desde D1", async () => {
    const db = new Db(ctx.db);
    const menu = new MenuRepo(db);
    await menu.create({
      category: "Hamburguesas",
      name: "Burger Clásica",
      price: 24000,
      available: true,
    });
    await menu.create({
      category: "Bebidas",
      name: "Malteada de Oreo",
      price: 14000,
      available: false, // agotada
    });

    // Producto agotado debe ser rechazado
    const outOfStock = await createValidatedOrder(ctx.env as any, {
      tipo: "recoger",
      items: [{ producto: "Malteada de Oreo", cantidad: 1 }],
    });
    expect(outOfStock.ok).toBe(false);

    // Domicilio sin dirección debe ser rechazado
    const noAddress = await createValidatedOrder(ctx.env as any, {
      tipo: "domicilio",
      items: [{ producto: "Burger Clásica", cantidad: 2 }],
    });
    expect(noAddress.ok).toBe(false);

    // Pedido válido calcula 2 * 24000 = 48000 desde D1
    const okOrder = await createValidatedOrder(ctx.env as any, {
      nombre: "Sofía",
      tipo: "domicilio",
      direccion: "Cra 15 #80-20",
      items: [{ producto: "Burger Clásica", cantidad: 2 }],
    });
    expect(okOrder.ok).toBe(true);
    expect(okOrder.total).toBe(48000);
  });

  it("buscarConocimiento usa fallback en D1 cuando no hay Vectorize remoto", async () => {
    const kb = new KbRepo(new Db(ctx.db));
    await kb.upsert({
      title: "Alérgenos y opciones sin gluten",
      content: "Nuestras papas rústicas son libres de gluten. El pan brioche contiene trigo y huevo.",
    });

    const hits = await searchKnowledgeBase(ctx.env as any, "gluten papas", 3);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].title).toContain("Alérgenos");
  });
});
