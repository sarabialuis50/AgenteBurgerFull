import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { invalidateMenuCache } from "../src/db/menu";
import { OrdersRepo } from "../src/db/orders";
import { ReservationsRepo } from "../src/db/reservations";
import { TablesRepo } from "../src/db/tables";
import { TicketsRepo } from "../src/db/tickets";
import { AdminUsersRepo } from "../src/db/users";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string, username = "admin") {
  const token = Buffer.from(`${username}:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

function extractSessionCookie(res: Response, name: string): string {
  const list = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  const match = list.find((s) => s.startsWith(`${name}=`));
  return match ? match.split(";")[0] : "";
}

describe("Resumen operativo + Usuarios y Permisos por Sección", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("Resumen reemplaza tarjetas de Costos por métricas operativas (Pedidos pendientes, Mesas libres, Reservas hoy)", async () => {
    const db = new Db(ctx.db);
    await new TablesRepo(db).create({ name: "Mesa 1", zone: "Salón", capacity: 4, status: "disponible" });
    await new TablesRepo(db).create({ name: "Mesa 2", zone: "Salón", capacity: 2, status: "ocupada" });
    await new OrdersRepo(db).create({
      customerName: "Ana",
      items: [{ menuItemId: "m1", name: "Burger", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "domicilio",
      kitchenStation: "cocina_oculta",
      source: "bot",
    });

    const todayIso = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    await new ReservationsRepo(db).create({
      name: "Carlos",
      date: todayIso,
      time: "19:30",
      partySize: 4,
    });

    const res = await app.fetch(
      new Request("http://localhost/admin/overview", {
        headers: authHeaders(ctx.env.DASHBOARD_PASSWORD),
      }),
      ctx.env as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Pedidos pendientes");
    expect(html).toContain("Mesas libres");
    expect(html).toContain("1/2");
    expect(html).toContain("Reservas para hoy");
    expect(html).not.toContain("Costo IA del día");
    expect(html).not.toContain("WhatsApp (mes)");
    expect(html).toContain("/admin/users");
  });

  it("redirige navegadores HTML a /admin/login cuando no hay sesión y mantiene 401 para peticiones API", async () => {
    const apiRes = await app.fetch(
      new Request("http://localhost/admin/overview"),
      ctx.env as any,
    );
    expect(apiRes.status).toBe(401);

    const htmlRes = await app.fetch(
      new Request("http://localhost/admin/orders?status=nuevo", {
        headers: { Accept: "text/html,application/xhtml+xml" },
      }),
      ctx.env as any,
    );
    expect(htmlRes.status).toBe(302);
    expect(htmlRes.headers.get("Location")).toBe(
      `/admin/login?next=${encodeURIComponent("/admin/orders?status=nuevo")}`,
    );

    const loginPage = await app.fetch(new Request("http://localhost/admin/login"), ctx.env as any);
    expect(loginPage.status).toBe(200);
    expect(await loginPage.text()).toContain("Acceso al Panel");
  });

  it("aísla secciones, menú lateral, rutas, KDS y campana por permisos de usuario y refleja cambios al instante", async () => {
    const adminAuth = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    // 1. Super Admin crea un usuario "operador" solo con Inicio + Operación diaria
    const createForm = new FormData();
    createForm.set("display_name", "Laura Pedidos");
    createForm.set("username", "operador");
    createForm.set("role_label", "Encargado de Pedidos");
    createForm.set("password", "clave1234");
    for (const p of ["overview", "conversations", "menu", "tables", "orders", "reservations"]) {
      createForm.append("perm", p);
    }

    const createRes = await app.fetch(
      new Request("http://localhost/admin/users", {
        method: "POST",
        headers: adminAuth,
        body: createForm,
      }),
      ctx.env as any,
    );
    expect(createRes.status).toBe(303);

    // 2. El usuario inicia sesión en /admin/login
    const loginForm = new URLSearchParams({
      username: "operador",
      password: "clave1234",
      next: "/admin",
    });
    const loginRes = await app.fetch(
      new Request("http://localhost/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: loginForm.toString(),
      }),
      ctx.env as any,
    );
    expect(loginRes.status).toBe(303);
    expect(loginRes.headers.get("Location")).toBe("/admin/overview");

    const sessionCookie = extractSessionCookie(loginRes, "admin_session");
    expect(sessionCookie).toBeTruthy();

    // 3. Puede entrar a sus secciones permitidas y la barra lateral solo muestra Inicio y Operación diaria
    const overviewRes = await app.fetch(
      new Request("http://localhost/admin/overview", {
        headers: { Cookie: sessionCookie, Accept: "text/html" },
      }),
      ctx.env as any,
    );
    expect(overviewRes.status).toBe(200);
    const overviewHtml = await overviewRes.text();
    expect(overviewHtml).toContain("Laura Pedidos");
    expect(overviewHtml).toContain("@operador");
    expect(overviewHtml).toContain('href="/admin/orders"');
    expect(overviewHtml).toContain('href="/admin/conversations"');
    expect(overviewHtml).toContain('href="/admin/menu"');
    expect(overviewHtml).toContain('href="/admin/tables"');
    expect(overviewHtml).toContain('href="/admin/reservations"');
    // No debe ver secciones restringidas en el menú lateral
    expect(overviewHtml).not.toContain('href="/admin/costs"');
    expect(overviewHtml).not.toContain('href="/admin/ai-analytics"');
    expect(overviewHtml).not.toContain('href="/admin/settings"');
    expect(overviewHtml).not.toContain('href="/admin/users"');
    expect(overviewHtml).not.toContain('href="/admin/agent-settings"');
    expect(overviewHtml).not.toContain('href="/cocina/oculta"');

    for (const allowedPath of [
      "/admin/conversations",
      "/admin/menu",
      "/admin/tables",
      "/admin/orders",
      "/admin/reservations",
    ]) {
      const r = await app.fetch(
        new Request(`http://localhost${allowedPath}`, { headers: { Cookie: sessionCookie } }),
        ctx.env as any,
      );
      expect(r.status).toBe(200);
    }

    // 4. Bloqueo estricto (403) al intentar abrir rutas fuera de permiso
    for (const blockedPath of [
      "/admin/costs",
      "/admin/metrics",
      "/admin/ai-analytics",
      "/admin/settings",
      "/admin/users",
      "/admin/agent-settings",
    ]) {
      const rHtml = await app.fetch(
        new Request(`http://localhost${blockedPath}`, {
          headers: { Cookie: sessionCookie, Accept: "text/html" },
        }),
        ctx.env as any,
      );
      expect(rHtml.status).toBe(403);
      expect(await rHtml.text()).toContain("Sección no habilitada");

      const rJson = await app.fetch(
        new Request(`http://localhost${blockedPath}`, { headers: { Cookie: sessionCookie } }),
        ctx.env as any,
      );
      expect(rJson.status).toBe(403);
    }

    // 5. No puede saltarse el PIN de Cocina Oculta sin permiso kds-oculta
    const kdsRes = await app.fetch(
      new Request("http://localhost/cocina/oculta", { headers: { Cookie: sessionCookie } }),
      ctx.env as any,
    );
    expect(kdsRes.status).toBe(200);
    expect(await kdsRes.text()).toContain("Ingresar a Pantalla de Cocina");

    // 6. Seed de ticket, pedido y reserva para probar filtro del feed de notificaciones
    const db = new Db(ctx.db);
    const conv = await new ConversationsRepo(db).getOrCreate("whatsapp", "573001112233", "Sofía");
    await new TicketsRepo(db).create({ conversationId: conv.id, reason: "Duda sin respuesta" });
    await new OrdersRepo(db).create({
      customerName: "Mario",
      items: [{ menuItemId: "m1", name: "Burger", quantity: 1, unitPrice: 24000, subtotal: 24000 }],
      total: 24000,
      deliveryType: "domicilio",
      kitchenStation: "cocina_oculta",
      source: "bot",
    });
    await new ReservationsRepo(db).create({
      name: "Lucía",
      date: "2028-07-01",
      time: "20:00",
      partySize: 2,
    });

    // Reducimos los permisos de @operador a SOLO "orders"
    const usersRepo = new AdminUsersRepo(db);
    const createdUser = await usersRepo.getByUsername("operador");
    expect(createdUser).not.toBeNull();

    const editForm = new FormData();
    editForm.set("display_name", "Laura Pedidos");
    editForm.set("role_label", "Solo Pedidos");
    editForm.set("active", "1");
    editForm.append("perm", "orders");
    const editRes = await app.fetch(
      new Request(`http://localhost/admin/users/${createdUser!.id}`, {
        method: "POST",
        headers: adminAuth,
        body: editForm,
      }),
      ctx.env as any,
    );
    expect(editRes.status).toBe(303);

    // Feed de notificaciones ahora solo devuelve pedidos (handoffs=0, orders=1, reservations=0)
    const feedRes = await app.fetch(
      new Request("http://localhost/admin/notifications/feed", {
        headers: { Cookie: sessionCookie },
      }),
      ctx.env as any,
    );
    expect(feedRes.status).toBe(200);
    const feed = (await feedRes.json()) as {
      counts: { handoffs: number; orders: number; reservations: number; total: number };
    };
    expect(feed.counts).toEqual({ handoffs: 0, orders: 1, reservations: 0, total: 1 });

    // /admin/overview queda bloqueado para @operador al instante
    const overviewAfter = await app.fetch(
      new Request("http://localhost/admin/overview", { headers: { Cookie: sessionCookie } }),
      ctx.env as any,
    );
    expect(overviewAfter.status).toBe(403);

    // 7. Desactivar usuario revoca la sesión inmediatamente
    await app.fetch(
      new Request(`http://localhost/admin/users/${createdUser!.id}/toggle`, {
        method: "POST",
        headers: adminAuth,
      }),
      ctx.env as any,
    );
    const ordersAfterDisable = await app.fetch(
      new Request("http://localhost/admin/orders", { headers: { Cookie: sessionCookie } }),
      ctx.env as any,
    );
    expect(ordersAfterDisable.status).toBe(401);

    // 8. Cerrar sesión limpia la cookie y redirige a /admin/login para navegadores HTML
    const logoutRes = await app.fetch(
      new Request("http://localhost/admin/logout", {
        headers: { Cookie: sessionCookie, Accept: "text/html" },
      }),
      ctx.env as any,
    );
    expect(logoutRes.status).toBe(302);
    expect(logoutRes.headers.get("Location")).toBe("/admin/login");
  });
});
