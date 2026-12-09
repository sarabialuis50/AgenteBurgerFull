import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { OrdersRepo } from "../src/db/orders";
import { ReservationsRepo } from "../src/db/reservations";
import { TablesRepo } from "../src/db/tables";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { createTestEnv } from "./helpers/miniflare";

function extractSessionCookie(res: Response, name: string): string {
  const list = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  const match = list.find((s) => s.startsWith(`${name}=`));
  return match ? match.split(";")[0] : "";
}

describe("Opción B: QR en Mesas, Enrutamiento Dual y Pantallas KDS Separadas", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("carta QR pública (/mesa/:id) crea pedido en cocina_local, calcula desde D1 y ocupa la mesa", async () => {
    const db = new Db(ctx.env.DB);
    const tablesRepo = new TablesRepo(db);
    const menuRepo = new MenuRepo(db);

    const table = await tablesRepo.create({
      name: "Mesa 4",
      zone: "Salón",
      capacity: 4,
      status: "disponible",
    });
    await menuRepo.create({
      category: "Hamburguesas",
      name: "Burger Doble Queso",
      description: "Doble carne",
      price: 32000,
      available: true,
    });

    const pageRes = await app.fetch(
      new Request(`http://localhost/mesa/${table.id}`),
      ctx.env as any,
    );
    expect(pageRes.status).toBe(200);
    const pageHtml = await pageRes.text();
    expect(pageHtml).toContain("Mesa 4");
    expect(pageHtml).toContain("Burger Doble Queso");
    expect(pageHtml).toContain("ENVIAR PEDIDO A COCINA");
    expect(pageHtml).not.toContain("Cocina Local");
    expect(pageHtml).not.toContain("· Salón");

    // Vista previa pública (/menu) y enlace "Ver menú" en /admin/menu
    const previewRes = await app.fetch(new Request("http://localhost/menu"), ctx.env as any);
    expect(previewRes.status).toBe(200);
    const previewHtml = await previewRes.text();
    expect(previewHtml).toContain("Carta Digital");
    expect(previewHtml).toContain("Burger Doble Queso");
    expect(previewHtml).toContain("ENVIAR PEDIDO A COCINA");
    expect(previewHtml).not.toContain("Cocina Local");

    const basic = Buffer.from(`admin:${ctx.env.DASHBOARD_PASSWORD}`).toString("base64");
    const adminMenuRes = await app.fetch(
      new Request("http://localhost/admin/menu", { headers: { Authorization: `Basic ${basic}` } }),
      ctx.env as any,
    );
    expect(adminMenuRes.status).toBe(200);
    const adminMenuHtml = await adminMenuRes.text();
    expect(adminMenuHtml).toContain('href="/menu"');
    expect(adminMenuHtml).toContain("Ver menú");

    const orderRes = await app.fetch(
      new Request(`http://localhost/mesa/${table.id}/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: "Sofía",
          deliveryType: "mesa",
          items: [{ producto: "Burger Doble Queso", cantidad: 2 }],
        }),
      }),
      ctx.env as any,
    );
    expect(orderRes.status).toBe(200);
    const json = (await orderRes.json()) as {
      ok: boolean;
      pedidoId: string;
      total: number;
      tableName: string;
    };
    expect(json.ok).toBe(true);
    expect(json.total).toBe(64000);
    expect(json.tableName).toBe("Mesa 4");

    const storedOrder = await new OrdersRepo(db).getById(json.pedidoId);
    expect(storedOrder?.kitchen_station).toBe("cocina_local");
    expect(storedOrder?.source).toBe("qr_mesa");
    expect(storedOrder?.table_id).toBe(table.id);
    expect(storedOrder?.table_name).toBe("Mesa 4");

    const updatedTable = await tablesRepo.getById(table.id);
    expect(updatedTable?.status).toBe("ocupada");
  });

  it("enruta domicilio a cocina_oculta y mesa desde bot a cocina_local ocupando la mesa", async () => {
    const db = new Db(ctx.env.DB);
    const tablesRepo = new TablesRepo(db);
    const menuRepo = new MenuRepo(db);

    const mesa2 = await tablesRepo.create({
      name: "Mesa 2",
      zone: "Terraza",
      capacity: 4,
      status: "disponible",
    });
    await menuRepo.create({
      category: "Hamburguesas",
      name: "Burger Clásica",
      price: 24000,
      available: true,
    });

    const domicilio = await createValidatedOrder(ctx.env as any, {
      nombre: "Juan",
      tipo: "domicilio",
      direccion: "Calle 10 #20-30",
      items: [{ producto: "Burger Clásica", cantidad: 1 }],
    });
    expect(domicilio.ok).toBe(true);
    expect(domicilio.kitchenStation).toBe("cocina_oculta");

    const enMesa = await createValidatedOrder(ctx.env as any, {
      nombre: "Elena",
      tipo: "mesa",
      mesa: "Mesa 2",
      items: [{ producto: "Burger Clásica", cantidad: 2 }],
    });
    expect(enMesa.ok).toBe(true);
    expect(enMesa.kitchenStation).toBe("cocina_local");
    expect(enMesa.tableName).toBe("Mesa 2");

    const mesaAfter = await tablesRepo.getById(mesa2.id);
    expect(mesaAfter?.status).toBe("ocupada");
  });

  it("aísla /cocina/oculta y /cocina/local por PIN/cookie y protege estados entre estaciones", async () => {
    const db = new Db(ctx.env.DB);
    const ordersRepo = new OrdersRepo(db);
    const tablesRepo = new TablesRepo(db);
    const resRepo = new ReservationsRepo(db);

    const table = await tablesRepo.create({
      name: "Mesa 7",
      zone: "Salón",
      capacity: 2,
      status: "disponible",
    });
    const resId = await resRepo.create({
      tableId: table.id,
      tableName: table.name,
      name: "Andrés",
      date: "2026-12-25",
      time: "20:00",
      partySize: 2,
    });

    const ocultaOrderId = await ordersRepo.create({
      customerName: "Domicilio Uno",
      items: [{ menuItemId: "b1", name: "Burger", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "domicilio",
      address: "Av 1 #2-3",
    });
    const localOrderId = await ordersRepo.create({
      customerName: "Mesa Siete",
      items: [{ menuItemId: "b1", name: "Burger", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "mesa",
      tableId: table.id,
      tableName: table.name,
      source: "qr_mesa",
    });

    // Sin login muestra pantalla de PIN
    const pinScreen = await app.fetch(new Request("http://localhost/cocina/oculta"), ctx.env as any);
    expect(pinScreen.status).toBe(200);
    expect(await pinScreen.text()).toContain("PIN de estación");

    // Login en Cocina Oculta (PIN por defecto 1111)
    const loginOculta = await app.fetch(
      new Request("http://localhost/cocina/oculta/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "pin=1111",
      }),
      ctx.env as any,
    );
    expect(loginOculta.status).toBe(303);
    const cookieOculta = extractSessionCookie(loginOculta, "kitchen_session_cocina_oculta");
    expect(cookieOculta).toContain("kitchen_session_cocina_oculta=");

    // La cookie de Cocina Oculta NO autoriza Cocina Local
    const localWithOcultaCookie = await app.fetch(
      new Request("http://localhost/cocina/local/feed", {
        headers: { Cookie: cookieOculta },
      }),
      ctx.env as any,
    );
    expect(localWithOcultaCookie.status).toBe(401);

    // Feed de Cocina Oculta solo contiene pedidos de cocina_oculta
    const feedOcultaRes = await app.fetch(
      new Request("http://localhost/cocina/oculta/feed", {
        headers: { Cookie: cookieOculta },
      }),
      ctx.env as any,
    );
    expect(feedOcultaRes.status).toBe(200);
    const feedOculta = (await feedOcultaRes.json()) as { orderIds: string[] };
    expect(feedOculta.orderIds).toContain(ocultaOrderId);
    expect(feedOculta.orderIds).not.toContain(localOrderId);

    // Cocina Oculta NO puede modificar un pedido de Cocina Local (403)
    const crossUpdate = await app.fetch(
      new Request(`http://localhost/cocina/oculta/orders/${localOrderId}/status`, {
        method: "POST",
        headers: { Cookie: cookieOculta, "Content-Type": "application/x-www-form-urlencoded" },
        body: "status=listo",
      }),
      ctx.env as any,
    );
    expect(crossUpdate.status).toBe(403);

    // Login en Cocina Local (PIN por defecto 2222)
    const loginLocal = await app.fetch(
      new Request("http://localhost/cocina/local/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "pin=2222",
      }),
      ctx.env as any,
    );
    expect(loginLocal.status).toBe(303);
    const cookieLocal = extractSessionCookie(loginLocal, "kitchen_session_cocina_local");
    expect(cookieLocal).toContain("kitchen_session_cocina_local=");

    // Feed de Cocina Local solo contiene pedidos de cocina_local
    const feedLocalRes = await app.fetch(
      new Request("http://localhost/cocina/local/feed", {
        headers: { Cookie: cookieLocal },
      }),
      ctx.env as any,
    );
    expect(feedLocalRes.status).toBe(200);
    const feedLocal = (await feedLocalRes.json()) as { orderIds: string[] };
    expect(feedLocal.orderIds).toContain(localOrderId);
    expect(feedLocal.orderIds).not.toContain(ocultaOrderId);

    // Cocina Local puede cambiar estado de su pedido, alternar mesa y confirmar reserva
    const okUpdate = await app.fetch(
      new Request(`http://localhost/cocina/local/orders/${localOrderId}/status`, {
        method: "POST",
        headers: { Cookie: cookieLocal, "Content-Type": "application/x-www-form-urlencoded" },
        body: "status=preparando",
      }),
      ctx.env as any,
    );
    expect(okUpdate.status).toBe(200);
    expect((await ordersRepo.getById(localOrderId))?.status).toBe("preparando");

    await app.fetch(
      new Request(`http://localhost/cocina/local/tables/${table.id}/toggle`, {
        method: "POST",
        headers: { Cookie: cookieLocal },
      }),
      ctx.env as any,
    );
    expect((await tablesRepo.getById(table.id))?.status).toBe("ocupada");

    await app.fetch(
      new Request(`http://localhost/cocina/local/reservations/${resId}/status`, {
        method: "POST",
        headers: { Cookie: cookieLocal, "Content-Type": "application/x-www-form-urlencoded" },
        body: "status=confirmada",
      }),
      ctx.env as any,
    );
    expect((await resRepo.getById(resId))?.status).toBe("confirmada");
  });

  it("cerrar sesión (/logout) bloquea el reingreso automático aunque el navegador conserve Basic Auth de admin", async () => {
    const adminAuth = `Basic ${Buffer.from(`admin:${ctx.env.DASHBOARD_PASSWORD}`).toString("base64")}`;

    // Admin entra directamente a /cocina/oculta
    const enterRes = await app.fetch(
      new Request("http://localhost/cocina/oculta", {
        headers: { Authorization: adminAuth },
      }),
      ctx.env as any,
    );
    expect(enterRes.status).toBe(200);
    expect(await enterRes.text()).toContain("Cocina Oculta · Solo Domicilios");

    // Pulsa Salir (/cocina/oculta/logout)
    const logoutRes = await app.fetch(
      new Request("http://localhost/cocina/oculta/logout", {
        headers: { Authorization: adminAuth },
      }),
      ctx.env as any,
    );
    expect(logoutRes.status).toBe(302);
    const setCookies = logoutRes.headers.getSetCookie?.() ?? [logoutRes.headers.get("set-cookie") ?? ""];
    const joined = setCookies.join("; ");
    expect(joined).toContain("kitchen_locked_cocina_oculta=1");

    // Con la cookie de bloqueo, incluso con Basic Auth de admin muestra pantalla de PIN y bloquea feed
    const afterLogoutPage = await app.fetch(
      new Request("http://localhost/cocina/oculta", {
        headers: { Authorization: adminAuth, Cookie: "kitchen_locked_cocina_oculta=1" },
      }),
      ctx.env as any,
    );
    expect(afterLogoutPage.status).toBe(200);
    const afterHtml = await afterLogoutPage.text();
    expect(afterHtml).toContain("PIN de estación");
    expect(afterHtml).toContain("Volver al Panel Admin");

    const afterLogoutFeed = await app.fetch(
      new Request("http://localhost/cocina/oculta/feed", {
        headers: { Authorization: adminAuth, Cookie: "kitchen_locked_cocina_oculta=1" },
      }),
      ctx.env as any,
    );
    expect(afterLogoutFeed.status).toBe(401);

    // Volver a iniciar sesión con el PIN limpia el bloqueo y vuelve a autorizar
    const relogin = await app.fetch(
      new Request("http://localhost/cocina/oculta/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Cookie: "kitchen_locked_cocina_oculta=1",
        },
        body: "pin=1111",
      }),
      ctx.env as any,
    );
    expect(relogin.status).toBe(303);
    const sessionCookie = extractSessionCookie(relogin, "kitchen_session_cocina_oculta");
    expect(sessionCookie).toContain("kitchen_session_cocina_oculta=");

    const reopened = await app.fetch(
      new Request("http://localhost/cocina/oculta", {
        headers: { Cookie: sessionCookie },
      }),
      ctx.env as any,
    );
    expect(reopened.status).toBe(200);
    expect(await reopened.text()).toContain("Cocina Oculta · Solo Domicilios");
  });
});
