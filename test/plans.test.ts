import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { loadRestaurantConfig } from "../src/config";
import { buildRestaurantSystemPrompt } from "../src/system-prompt";
import { buildRestaurantTools } from "../src/tools";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { SettingsRepo, SETTING_KEYS } from "../src/db/settings";
import { Db } from "../src/db/client";
import { TablesRepo } from "../src/db/tables";
import {
  lockedSections,
  maskLockedWording,
  normalizePlan,
  planAllowsSection,
  planBadge,
} from "../src/plans";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Planes: reglas base", () => {
  it("normaliza el plan y falla cerrado ante valores desconocidos", () => {
    expect(normalizePlan("pro")).toBe("pro");
    expect(normalizePlan("PLUS")).toBe("plus");
    expect(normalizePlan("premium")).toBe("plus");
    expect(normalizePlan("basico")).toBe("basico");
    expect(normalizePlan("")).toBe("basico");
    expect(normalizePlan(undefined)).toBe("basico");
    expect(normalizePlan("enterprise")).toBe("basico");
  });

  it("aplica el techo por plan a cada sección", () => {
    expect(planAllowsSection("basico", "overview")).toBe(true);
    expect(planAllowsSection("basico", "tables")).toBe(false);
    expect(planAllowsSection("basico", "reservations")).toBe(false);
    expect(planAllowsSection("basico", "kds-local")).toBe(false);

    expect(planAllowsSection("pro", "tables")).toBe(true);
    expect(planAllowsSection("pro", "reservations")).toBe(true);
    expect(planAllowsSection("pro", "kds-oculta")).toBe(false);

    expect(planAllowsSection("plus", "tables")).toBe(true);
    expect(planAllowsSection("plus", "kds-oculta")).toBe(true);
    expect(planAllowsSection("plus", "kds-local")).toBe(true);
  });

  it("expone badges y secciones bloqueadas", () => {
    expect(planBadge("pro")).toBe("Pro");
    expect(planBadge("plus")).toBe("Plus");
    expect(planBadge(null)).toBeNull();
    expect(lockedSections("basico").sort()).toEqual(
      ["kds-local", "kds-oculta", "reservations", "tables"].sort(),
    );
    expect(lockedSections("plus")).toEqual([]);
  });

  it("quita menciones a reservas y mesas de textos guardados", () => {
    expect(
      maskLockedWording("Cuando quieras volver a pedir o reservar, escríbenos.", "basico"),
    ).toBe("Cuando quieras volver a pedir, escríbenos.");
    expect(maskLockedWording("Pedidos a domicilio o en mesa.", "basico")).toBe(
      "Pedidos a domicilio.",
    );
    expect(maskLockedWording("Pedidos a domicilio o en mesa.", "pro")).toBe(
      "Pedidos a domicilio o en mesa.",
    );
  });
});

describe("Planes: configuración del agente y rutas", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;
  const basicEnv = () => ({ ...ctx.env, PLAN: "basico" });
  const proEnv = () => ({ ...ctx.env, PLAN: "pro" });
  const plusEnv = () => ({ ...ctx.env, PLAN: "plus" });

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("el plan básico fuerza reservas apagadas aunque el panel las tenga activadas", async () => {
    await new SettingsRepo(new Db(ctx.db)).set(SETTING_KEYS.POWER_RESERVATIONS, "1");
    const cfg = await loadRestaurantConfig(basicEnv() as any);
    expect(cfg.plan).toBe("basico");
    expect(cfg.superpowers.reservations).toBe(false);
  });

  it("el plan PRO respeta el interruptor de reservas del panel", async () => {
    const cfg = await loadRestaurantConfig(proEnv() as any);
    expect(cfg.plan).toBe("pro");
    expect(cfg.superpowers.reservations).toBe(true);
  });

  it("el prompt básico no ofrece reservas ni mesas y da la respuesta acordada", async () => {
    const cfg = await loadRestaurantConfig(basicEnv() as any);
    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp");
    expect(prompt).toContain("Por el momento no estamos tomando reservas de mesa");
    expect(prompt).toContain("No ofrezcas, no insinúes ni aceptes reservas");
    expect(prompt).not.toContain("consultarMesas");
    expect(prompt).not.toContain("crearReserva");
    expect(prompt).toContain("No existen pedidos en mesa ni carta QR por mesa");
  });

  it("el prompt PRO sí habilita reservas y pedidos en mesa", async () => {
    const cfg = await loadRestaurantConfig(proEnv() as any);
    const prompt = buildRestaurantSystemPrompt(cfg, "whatsapp");
    expect(prompt).toContain("consultarMesas");
    expect(prompt).toContain("crearReserva");
  });

  it("el plan básico no entrega tools de mesas/reservas al agente", async () => {
    const cfgBasic = await loadRestaurantConfig(basicEnv() as any);
    const toolsBasic = buildRestaurantTools(basicEnv() as any, () => null, {
      superpowers: cfgBasic.superpowers,
    });
    expect(toolsBasic.consultarMesas).toBeUndefined();
    expect(toolsBasic.crearReserva).toBeUndefined();

    const cfgPro = await loadRestaurantConfig(proEnv() as any);
    const toolsPro = buildRestaurantTools(proEnv() as any, () => null, {
      superpowers: cfgPro.superpowers,
    });
    expect(toolsPro.consultarMesas).toBeDefined();
    expect(toolsPro.crearReserva).toBeDefined();
  });

  it("rechaza pedidos en mesa sin Plan PRO", async () => {
    const res = await createValidatedOrder(basicEnv() as any, {
      nombre: "Cliente",
      tipo: "mesa",
      items: [{ producto: "Burger Clásica", cantidad: 1 }],
    });
    expect(res.ok).toBe(false);
    expect("error" in res ? res.error : "").toContain("no hay pedidos en mesa");
  });

  it("bloquea las tarjetas de Mesas y Reservas del Resumen en plan básico", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/overview", { headers }),
      basicEnv() as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Mesas libres");
    expect(html).toContain("Reservas para hoy");
    expect(html).toContain("Disponible en Plan PRO");
    expect(html).toContain(">00<");
    expect(html).not.toContain("ocupadas o reservadas");
  });

  it("con Plan PRO el Resumen vuelve a mostrar mesas y reservas reales", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    await new TablesRepo(new Db(ctx.db)).create({
      name: "Mesa 1",
      zone: "Salón",
      capacity: 4,
      status: "disponible",
      notes: "",
      sort: 1,
    });
    const res = await app.fetch(
      new Request("http://localhost/admin/overview", { headers }),
      proEnv() as any,
    );
    const html = await res.text();
    expect(html).toContain("ocupadas o reservadas");
    expect(html).not.toContain("Disponible en Plan PRO");
  });

  it("bloquea y pone en cero Mesas, Reservas y QR en Análisis IA", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/ai-analytics", { headers }),
      basicEnv() as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Mesas &amp; Reservas");
    expect(html).toContain("Pedidos QR en Mesas");
    expect(html).toContain("Disponible en Plan PRO");
    expect((html.match(/>00</g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(html).toContain("En Mesa y pedidos por QR: Plan PRO.");
    expect(html).not.toContain("📱 Pedidos QR en Mesas");
    expect(html).not.toContain("Carta QR en Mesas");
  });

  it("con Plan PRO Análisis IA muestra las tarjetas y recomendaciones de QR", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/ai-analytics", { headers }),
      proEnv() as any,
    );
    const html = await res.text();
    expect(html).toContain("📱 Pedidos QR en Mesas");
    expect(html).toContain("Carta QR en Mesas");
    expect(html).not.toContain("En Mesa y pedidos por QR: Plan PRO.");
  });

  it("bloquea los PINs y botones de cocina en Configuración", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/settings", { headers }),
      basicEnv() as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Bloqueado · Plan PLUS");
    expect(html).toMatch(/name="kitchen_oculta_pin"[^>]*disabled/);
    expect(html).toMatch(/name="kitchen_local_pin"[^>]*disabled/);
    expect(html).toContain("Los PIN se habilitan al contratar el Plan PLUS");
    expect(html).not.toContain('href="/cocina/oculta" target="_blank"');
    expect(html).not.toContain('href="/cocina/local" target="_blank"');
  });

  it("no permite cambiar los PIN de cocina sin Plan PLUS", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const repo = new SettingsRepo(new Db(ctx.db));
    await repo.set(SETTING_KEYS.KITCHEN_OCULTA_PIN, "9999");
    await repo.set(SETTING_KEYS.KITCHEN_LOCAL_PIN, "8888");
    const res = await app.fetch(
      new Request("http://localhost/admin/settings", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          restaurant_name: "Burger Full",
          kitchen_oculta_pin: "1234",
          kitchen_local_pin: "5678",
        }).toString(),
      }),
      basicEnv() as any,
    );
    expect(res.status).toBe(303);
    const raw = await repo.getAll();
    expect(raw[SETTING_KEYS.KITCHEN_OCULTA_PIN]).toBe("9999");
    expect(raw[SETTING_KEYS.KITCHEN_LOCAL_PIN]).toBe("8888");
  });

  it("con Plan PLUS los PINs de cocina vuelven a estar editables", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/settings", { headers }),
      plusEnv() as any,
    );
    const html = await res.text();
    expect(html).not.toMatch(/name="kitchen_oculta_pin"[^>]*disabled/);
    expect(html).toContain('href="/cocina/oculta" target="_blank"');
  });

  it("en Pedidos usa Domicilios/Local en lugar de las cocinas", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/orders", { headers }),
      basicEnv() as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(">Domicilios</a>");
    expect(html).toContain(">Recoger</a>");
    expect(html).toContain("Modalidad / Entrega");
    expect(html).not.toContain("Todas las sedes");
    expect(html).toContain("text-orange-200");
    expect(html).toContain("text-emerald-200");
    expect(html).toContain("bg-orange-600 border-orange-500");

    const domicilios = await app.fetch(
      new Request("http://localhost/admin/orders?kitchen=cocina_oculta", { headers }),
      basicEnv() as any,
    );
    expect(await domicilios.text()).toContain("bg-amber-400 border-amber-300");

    const local = await app.fetch(
      new Request("http://localhost/admin/orders?kitchen=cocina_local", { headers }),
      basicEnv() as any,
    );
    expect(await local.text()).toContain("bg-emerald-600 border-emerald-500");

    const nuevo = await app.fetch(
      new Request("http://localhost/admin/orders?status=nuevo", { headers }),
      basicEnv() as any,
    );
    expect(await nuevo.text()).toContain("bg-amber-400 border-amber-300");
  });

  it("bloquea las rutas PRO/Premium para el admin y para acciones POST", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const env = basicEnv() as any;

    const tables = await app.fetch(
      new Request("http://localhost/admin/tables", { headers }),
      env,
    );
    expect(tables.status).toBe(200);
    const tablesHtml = await tables.text();
    expect(tablesHtml).toContain("Plan PRO");
    expect(tablesHtml).toContain(
      "Esta función no está disponible en el plan actual del restaurante. Si eres el administrador, solicita la activación del plan correspondiente.",
    );
    expect(tablesHtml).toContain('aria-label="Cerrar"');
    expect(tablesHtml).toContain("(bloqueado por tu plan)");

    const createTable = await app.fetch(
      new Request("http://localhost/admin/tables", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: "name=Mesa+1",
      }),
      env,
    );
    expect(createTable.status).toBe(403);

    const reservations = await app.fetch(
      new Request("http://localhost/admin/reservations", { headers }),
      env,
    );
    expect(reservations.status).toBe(200);
    expect(await reservations.text()).toContain("Plan PRO");

    const reservationsPost = await app.fetch(
      new Request("http://localhost/admin/reservations/abc/status", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: "status=confirmada",
      }),
      env,
    );
    expect(reservationsPost.status).toBe(403);
  });

  it("cierra las cocinas, la carta QR y el formulario de PIN en plan básico", async () => {
    const env = basicEnv() as any;

    const kitchen = await app.fetch(new Request("http://localhost/cocina/local"), env);
    expect(kitchen.status).toBe(403);
    const kitchenHtml = await kitchen.text();
    expect(kitchenHtml).toContain("Plan PLUS");
    expect(kitchenHtml).not.toContain("PIN de estación");

    const kitchenLogin = await app.fetch(
      new Request("http://localhost/cocina/oculta/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "pin=1111",
      }),
      env,
    );
    expect(kitchenLogin.status).toBe(403);

    const mesa = await app.fetch(new Request("http://localhost/mesa/cualquiera"), env);
    expect(mesa.status).toBe(404);
    const mesaHtml = await mesa.text();
    expect(mesaHtml).toContain("Plan PRO");
    expect(mesaHtml).toContain(
      "Esta función no está disponible en el plan actual del restaurante. Si eres el administrador, solicita la activación del plan correspondiente.",
    );
    expect(mesaHtml).toContain('aria-label="Cerrar"');

    const mesaOrder = await app.fetch(
      new Request("http://localhost/mesa/cualquiera/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
      env,
    );
    expect(mesaOrder.status).toBe(404);
  });

  it("en Usuarios no se pueden asignar secciones bloqueadas", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const res = await app.fetch(
      new Request("http://localhost/admin/users", { headers }),
      basicEnv() as any,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("no se pueden asignar");
    expect(html).toContain("Disponible en Plan PRO");
    expect(html).not.toContain('name="perm" value="tables"');
    expect(html).not.toContain('name="perm" value="reservations"');
    expect(html).not.toContain('name="perm" value="kds-local"');
    // Las secciones básicas siguen siendo asignables.
    expect(html).toContain('name="perm" value="orders"');
  });

  it("al guardar permisos descarta las secciones bloqueadas por el plan", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const body = new URLSearchParams([
      ["display_name", "Domicilios"],
      ["username", "domicilios1"],
      ["role_label", "Domicilios"],
      ["password", "clave123"],
      ["perm", "orders"],
      ["perm", "tables"],
      ["perm", "reservations"],
    ]);
    const res = await app.fetch(
      new Request("http://localhost/admin/users", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }),
      basicEnv() as any,
    );
    expect(res.status).toBe(303);

    const row = await ctx.db
      .prepare("SELECT permissions_json FROM admin_users WHERE username = ?")
      .bind("domicilios1")
      .first<{ permissions_json: string }>();
    const perms = JSON.parse(row?.permissions_json ?? "[]") as string[];
    expect(perms).toContain("orders");
    expect(perms).not.toContain("tables");
    expect(perms).not.toContain("reservations");
  });

  it("con Plan PRO las mesas y reservas vuelven a estar operativas", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const env = proEnv() as any;

    const tables = await app.fetch(
      new Request("http://localhost/admin/tables", { headers }),
      env,
    );
    expect(tables.status).toBe(200);
    const tablesHtml = await tables.text();
    expect(tablesHtml).not.toContain(
      "Esta función no está disponible en el plan actual del restaurante",
    );
    expect(tablesHtml).toContain("Agregar mesa");

    const kitchen = await app.fetch(new Request("http://localhost/cocina/local"), env);
    expect(kitchen.status).toBe(403);
  });
});
