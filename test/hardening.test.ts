import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { OrdersRepo, activeOrdersByTable, isValidOrderStatus, type OrderRow } from "../src/db/orders";
import { ReservationsRepo, isValidReservationStatus } from "../src/db/reservations";
import { TablesRepo } from "../src/db/tables";
import { claimMessageId } from "../src/db/dedup";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { normalizeTimezone, startOfDayMs } from "../src/timezone";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Endurecimiento: validaciones, rate limit y zona horaria", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("normaliza zonas horarias inválidas y calcula el inicio del día local", () => {
    expect(normalizeTimezone("No/Existe")).toBe("America/Bogota");
    expect(normalizeTimezone("")).toBe("America/Bogota");
    expect(normalizeTimezone("America/Bogota")).toBe("America/Bogota");

    const start = startOfDayMs("America/Bogota", new Date("2026-12-07T15:30:00Z"));
    expect(new Date(start).toISOString()).toBe("2026-12-07T05:00:00.000Z");
  });

  it("rechaza cantidades y pedidos fuera de rango antes de tocar el menú", async () => {
    const zero = await createValidatedOrder(ctx.env as any, {
      tipo: "recoger",
      items: [{ producto: "Burger", cantidad: 0 }],
    });
    expect(zero.ok).toBe(false);
    expect(zero.error).toContain("Cantidad inválida");

    const huge = await createValidatedOrder(ctx.env as any, {
      tipo: "recoger",
      items: [{ producto: "Burger", cantidad: 999 }],
    });
    expect(huge.ok).toBe(false);

    const decimal = await createValidatedOrder(ctx.env as any, {
      tipo: "recoger",
      items: [{ producto: "Burger", cantidad: 1.5 }],
    });
    expect(decimal.ok).toBe(false);

    const tooMany = await createValidatedOrder(ctx.env as any, {
      tipo: "recoger",
      items: Array.from({ length: 41 }, () => ({ producto: "Burger", cantidad: 1 })),
    });
    expect(tooMany.ok).toBe(false);
    expect(tooMany.error).toContain("40");
  });

  it("valida estados permitidos en pedidos y reservas", async () => {
    expect(isValidOrderStatus("listo")).toBe(true);
    expect(isValidOrderStatus("hackeado")).toBe(false);
    expect(isValidReservationStatus("confirmada")).toBe(true);
    expect(isValidReservationStatus("hackeada")).toBe(false);

    const db = new Db(ctx.env.DB);
    const ordersRepo = new OrdersRepo(db);
    const orderId = await ordersRepo.create({
      customerName: "Test",
      items: [{ menuItemId: "m1", name: "Burger", quantity: 1, unitPrice: 1000, subtotal: 1000 }],
      total: 1000,
      deliveryType: "recoger",
    });
    await expect(ordersRepo.updateStatus(orderId, "hackeado")).rejects.toThrow();

    const resId = await new ReservationsRepo(db).create({
      name: "Test",
      date: "2030-01-10",
      time: "19:00",
      partySize: 2,
    });
    await expect(new ReservationsRepo(db).updateStatus(resId, "hackeada")).rejects.toThrow();
  });

  it("el endpoint público de mesa rechaza cantidades inválidas", async () => {
    const db = new Db(ctx.env.DB);
    const table = await new TablesRepo(db).create({
      name: "Mesa Prueba",
      zone: "Salón",
      capacity: 4,
      status: "disponible",
    });
    await new MenuRepo(db).create({
      category: "Hamburguesas",
      name: "Burger Prueba",
      price: 20000,
      available: true,
    });

    const res = await app.fetch(
      new Request(`http://localhost/mesa/${table.id}/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "3.3.3.3" },
        body: JSON.stringify({
          deliveryType: "mesa",
          items: [{ producto: "Burger Prueba", cantidad: 1000 }],
        }),
      }),
      ctx.env as any,
    );
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error).toContain("Cantidad inválida");
  });

  it("permite 35 pedidos por IP cada 10 minutos y bloquea el 36", async () => {
    const db = new Db(ctx.env.DB);
    const table = await new TablesRepo(db).create({
      name: "Mesa Límite",
      zone: "Salón",
      capacity: 8,
      status: "disponible",
    });

    const post = (ip: string) =>
      app.fetch(
        new Request(`http://localhost/mesa/${table.id}/order`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
          body: JSON.stringify({ items: [{ producto: "X", cantidad: 0 }] }),
        }),
        ctx.env as any,
      );

    // El rate limit se evalúa antes de validar el cuerpo: estos intentos cuentan.
    for (let i = 0; i < 35; i++) {
      const res = await post("8.8.4.4");
      expect(res.status).toBe(400);
    }

    const blocked = await post("8.8.4.4");
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { ok: boolean }).ok).toBe(false);

    // Otra IP conserva su propio cupo.
    const otherIp = await post("8.8.8.8");
    expect(otherIp.status).toBe(400);
  });

  it("agrupa pedidos activos por mesa e ignora entregados y cancelados", () => {
    const row = (tableId: string | null, status: string) =>
      ({ table_id: tableId, status }) as unknown as OrderRow;

    expect(
      activeOrdersByTable([
        row("mesa-1", "nuevo"),
        row("mesa-1", "preparando"),
        row("mesa-1", "entregado"),
        row(null, "nuevo"),
        row("mesa-2", "cancelado"),
        row("mesa-2", "listo"),
      ]),
    ).toEqual({ "mesa-1": 2, "mesa-2": 1 });
  });

  it("rechaza estados inválidos en los endpoints administrativos", async () => {
    const db = new Db(ctx.env.DB);
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const ordersRepo = new OrdersRepo(db);
    const orderId = await ordersRepo.create({
      customerName: "Test",
      items: [{ menuItemId: "m1", name: "Burger", quantity: 1, unitPrice: 1000, subtotal: 1000 }],
      total: 1000,
      deliveryType: "recoger",
    });

    const orderRes = await app.fetch(
      new Request(`http://localhost/admin/orders/${orderId}/status`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: "status=hackeado",
      }),
      ctx.env as any,
    );
    expect(orderRes.status).toBe(400);
    expect((await ordersRepo.getById(orderId))?.status).toBe("nuevo");

    const resRepo = new ReservationsRepo(db);
    const resId = await resRepo.create({
      name: "Test",
      date: "2030-01-10",
      time: "19:00",
      partySize: 2,
    });
    const resStatus = await app.fetch(
      new Request(`http://localhost/admin/reservations/${resId}/status`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: "status=hackeada",
      }),
      ctx.env as any,
    );
    expect(resStatus.status).toBe(400);
    expect((await resRepo.getById(resId))?.status).toBe("pendiente");
  });

  it("limita los intentos de login de administrador y de cocina", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await app.fetch(
        new Request("http://localhost/admin/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "CF-Connecting-IP": "7.7.7.7",
          },
          body: "username=admin&password=incorrecta",
        }),
        ctx.env as any,
      );
      expect(res.status).toBe(401);
    }
    const blocked = await app.fetch(
      new Request("http://localhost/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "CF-Connecting-IP": "7.7.7.7",
        },
        body: "username=admin&password=incorrecta",
      }),
      ctx.env as any,
    );
    expect(blocked.status).toBe(429);

    for (let i = 0; i < 10; i++) {
      const res = await app.fetch(
        new Request("http://localhost/cocina/local/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "X-Forwarded-For": "6.6.6.6",
          },
          body: "pin=0000",
        }),
        ctx.env as any,
      );
      expect(res.status).toBe(401);
    }
    const blockedKitchen = await app.fetch(
      new Request("http://localhost/cocina/local/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Forwarded-For": "6.6.6.6",
        },
        body: "pin=0000",
      }),
      ctx.env as any,
    );
    expect(blockedKitchen.status).toBe(429);
  });

  it("impide dos reservas activas para la misma mesa y franja", async () => {
    const repo = new ReservationsRepo(new Db(ctx.env.DB));
    await repo.create({
      tableId: "mesa-x",
      date: "2030-02-10",
      time: "19:00",
      name: "Primera",
      partySize: 2,
    });
    await expect(
      repo.create({
        tableId: "mesa-x",
        date: "2030-02-10",
        time: "19:00",
        name: "Segunda",
        partySize: 2,
      }),
    ).rejects.toThrow();
  });

  it("la deduplicación de mensajes es atómica y respeta la ventana", async () => {
    const db = new Db(ctx.env.DB);
    const now = 1_800_000_000_000;
    expect(await claimMessageId(db, "msg-1", "web", now)).toBe(true);
    expect(await claimMessageId(db, "msg-1", "web", now + 1000)).toBe(false);
    expect(await claimMessageId(db, "msg-1", "web", now + 11 * 60_000)).toBe(true);
  });

  it("no devuelve cabecera CORS para orígenes no permitidos", async () => {
    const env = { ...ctx.env, WEB_ALLOWED_ORIGINS: "https://permitido.example" };

    const blocked = await app.fetch(
      new Request("http://localhost/web/session", {
        method: "POST",
        headers: { Origin: "https://malicioso.example" },
      }),
      env as any,
    );
    expect(blocked.headers.get("access-control-allow-origin")).toBeNull();

    const allowed = await app.fetch(
      new Request("http://localhost/web/session", {
        method: "POST",
        headers: { Origin: "https://permitido.example" },
      }),
      env as any,
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://permitido.example");
  });
});
