import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { invalidateMenuCache } from "../src/db/menu";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Panel Administrativo (/admin)", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("renderiza las vistas principales autenticado con Basic Auth", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const paths = [
      "/admin/overview",
      "/admin/conversations",
      "/admin/menu",
      "/admin/tables",
      "/admin/reservations",
      "/admin/orders",
      "/admin/payments",
      "/admin/kb",
      "/admin/agent-settings",
      "/admin/improvements",
      "/admin/connections",
      "/admin/settings",
      "/admin/metrics",
      "/admin/costs",
    ];
    for (const p of paths) {
      const res = await app.fetch(new Request(`http://localhost${p}`, { headers }), ctx.env as any);
      expect(res.status).toBe(200);
    }
  });

  it("muestra el botón de actualizar listado en Pedidos, Mesas y Reservas", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const expectations: Array<[string, string]> = [
      ["/admin/orders", "Actualizar estado de pedidos"],
      ["/admin/tables", "Actualizar mesas"],
      ["/admin/reservations", "Actualizar reservas"],
    ];
    for (const [path, title] of expectations) {
      const res = await app.fetch(new Request(`http://localhost${path}`, { headers }), ctx.env as any);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('id="admin-orders-refresh-btn"');
      expect(html).toContain(`title="${title}"`);
      expect(html).toContain('data-lucide="refresh-cw"');
    }

    const overviewRes = await app.fetch(
      new Request("http://localhost/admin/overview", { headers }),
      ctx.env as any,
    );
    const overviewHtml = await overviewRes.text();
    expect(overviewHtml).not.toContain('id="admin-orders-refresh-btn"');
  });

  it("permite crear producto y alternar disponibilidad vía /admin/menu/:id/toggle", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const form = new URLSearchParams({
      category: "Hamburguesas",
      name: "Burger Especial",
      description: "Con queso azul",
      price: "34000",
      available: "1",
      notes: "",
      sort: "1",
    });
    const createRes = await app.fetch(
      new Request("http://localhost/admin/menu", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      }),
      ctx.env as any,
    );
    expect(createRes.status).toBe(303);

    const row = await new Db(ctx.db).first<{ id: string; available: number }>(
      "SELECT id, available FROM menu_items WHERE name = ?",
      ["Burger Especial"],
    );
    expect(row).not.toBeNull();
    expect(row?.available).toBe(1);

    const toggleRes = await app.fetch(
      new Request(`http://localhost/admin/menu/${row!.id}/toggle`, {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    expect(toggleRes.status).toBe(200);
    const toggleJson = (await toggleRes.json()) as { ok: boolean; available: number };
    expect(toggleJson.available).toBe(0);
  });

  it("responder como humano desde /admin/conversations pausa el bot y devolverlo lo reanuda", async () => {
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const conv = await convs.getOrCreate("web", "sess_admin_test", "Visitante");
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const replyRes = await app.fetch(
      new Request(`http://localhost/admin/conversations/${conv.id}/reply`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ text: "Hola, te atiende Luis del restaurante" }).toString(),
      }),
      ctx.env as any,
    );
    expect(replyRes.status).toBe(303);
    expect(await convs.isPaused(conv.id)).toBe(true);

    const resumeRes = await app.fetch(
      new Request(`http://localhost/admin/conversations/${conv.id}/resume`, {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    expect(resumeRes.status).toBe(303);
    expect(await convs.isPaused(conv.id)).toBe(false);
  });

  it("muestra estado conectado y faltantes en /admin/connections y redirige /admin/conexiones", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const redirRes = await app.fetch(
      new Request("http://localhost/admin/conexiones", { headers }),
      ctx.env as any,
    );
    expect(redirRes.status).toBe(302);
    expect(redirRes.headers.get("Location")).toBe("/admin/connections");

    const okRes = await app.fetch(
      new Request("http://localhost/admin/connections", { headers }),
      ctx.env as any,
    );
    expect(okRes.status).toBe(200);
    const okHtml = await okRes.text();
    expect(okHtml).toContain("5</span> / 5 canales conectados");
    expect(okHtml).toContain("/webhooks/whatsapp");
    expect(okHtml).toContain("/webhooks/telegram");
    expect(okHtml).toContain("/webhooks/meta");
    expect(okHtml).toContain("/widget.js");
    expect(okHtml).not.toContain(ctx.env.WHATSAPP_ACCESS_TOKEN);

    const partialEnv = {
      ...ctx.env,
      TELEGRAM_BOT_TOKEN: undefined,
      WHATSAPP_ACCESS_TOKEN: undefined,
    };
    const partialRes = await app.fetch(
      new Request("http://localhost/admin/connections", { headers }),
      partialEnv as any,
    );
    expect(partialRes.status).toBe(200);
    const partialHtml = await partialRes.text();
    expect(partialHtml).toContain("3</span> / 5 canales conectados");
    expect(partialHtml).toContain("Sin conectar");
    expect(partialHtml).toContain("TELEGRAM_BOT_TOKEN");
    expect(partialHtml).toContain("WHATSAPP_ACCESS_TOKEN");
  });

  it("permite abrir /admin/kb, /admin/kb/new, crear y editar documentos de conocimiento", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const kbListRes = await app.fetch(new Request("http://localhost/admin/kb", { headers }), ctx.env as any);
    expect(kbListRes.status).toBe(200);
    const kbListHtml = await kbListRes.text();
    expect(kbListHtml).toContain("+ Nuevo documento");
    expect(kbListHtml).toContain("/admin/kb/new");

    const newRes = await app.fetch(new Request("http://localhost/admin/kb/new", { headers }), ctx.env as any);
    expect(newRes.status).toBe(200);
    expect(await newRes.text()).toContain("Guardar e indexar");

    const createForm = new FormData();
    createForm.set("title", "Zonas de domicilio");
    createForm.set("content", "Cubrimos norte y centro con envío de $5.000 COP.");
    const createRes = await app.fetch(
      new Request("http://localhost/admin/kb", {
        method: "POST",
        headers,
        body: createForm,
      }),
      ctx.env as any,
    );
    expect(createRes.status).toBe(303);

    const doc = await new Db(ctx.db).first<{ id: string; title: string }>(
      "SELECT id, title FROM kb_documents WHERE title = ?",
      ["Zonas de domicilio"],
    );
    expect(doc).not.toBeNull();

    const editPageRes = await app.fetch(
      new Request(`http://localhost/admin/kb/${doc!.id}/edit`, { headers }),
      ctx.env as any,
    );
    expect(editPageRes.status).toBe(200);
    expect(await editPageRes.text()).toContain("Editar documento");

    const editForm = new FormData();
    editForm.set("title", "Zonas de domicilio actualizadas");
    editForm.set("content", "Cubrimos toda la ciudad.");
    const updateRes = await app.fetch(
      new Request(`http://localhost/admin/kb/${doc!.id}`, {
        method: "POST",
        headers,
        body: editForm,
      }),
      ctx.env as any,
    );
    expect(updateRes.status).toBe(303);

    const updated = await new Db(ctx.db).first<{ title: string }>(
      "SELECT title FROM kb_documents WHERE id = ?",
      [doc!.id],
    );
    expect(updated?.title).toBe("Zonas de domicilio actualizadas");
  });
});
