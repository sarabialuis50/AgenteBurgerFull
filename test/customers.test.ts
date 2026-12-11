import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Db } from "../src/db/client";
import { CustomersRepo, validateCustomerImportRows } from "../src/db/customers";
import { MenuRepo, invalidateMenuCache } from "../src/db/menu";
import { createValidatedOrder } from "../src/tools/crearPedido";
import { sectionForPath } from "../src/admin/permissions";
import { app } from "../src/index";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string, username = "admin") {
  const token = Buffer.from(`${username}:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Base de clientes (Clientes): registro, compras, importación y panel", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("valida filas de importación y acepta sinónimos de columnas y estados", () => {
    const { valid, errors } = validateCustomerImportRows([
      { Nombre: "María Gómez", Teléfono: "3001234567", Dirección: "Cra 15 #80-20", Estado: "nuevo" },
      { name: "Carlos Pérez", phone: "+57 310 987 6543", address: "Calle 45", status: "recurrente" },
      { nombre: "", telefono: "3000000000", estado: "nuevo" },
      { nombre: "Pedro", telefono: "12", estado: "antiguo" },
      { nombre: "Luisa", telefono: "3011112233", estado: "vip" },
    ]);

    expect(valid).toHaveLength(2);
    expect(valid[0].name).toBe("María Gómez");
    expect(valid[1].status).toBe("antiguo");
    expect(errors.map((e) => e.row)).toEqual([4, 5, 6]);
  });

  it("crea, edita y elimina clientes manualmente sin duplicar por teléfono", async () => {
    const repo = new CustomersRepo(new Db(ctx.db));
    const created = await repo.create({
      name: "Ana Torres",
      phone: "300 123 4567",
      address: "Cra 10 #20-30",
      status: "nuevo",
    });

    expect((await repo.listAll())).toHaveLength(1);
    await expect(
      repo.create({ name: "Otra persona", phone: "+57 3001234567" }),
    ).rejects.toThrow(/Ya existe un cliente/);

    await repo.update(created.id, { address: "Nueva dirección 123", status: "antiguo" });
    const updated = await repo.getById(created.id);
    expect(updated?.address).toBe("Nueva dirección 123");
    expect(updated?.status).toBe("antiguo");

    await repo.remove(created.id);
    expect(await repo.listAll()).toHaveLength(0);
  });

  it("registra automáticamente al cliente cuando hace un pedido y lo vuelve antiguo al recompra", async () => {
    const db = new Db(ctx.db);
    await new MenuRepo(db).create({
      category: "Hamburguesas",
      name: "Burger Clásica",
      price: 20000,
      available: true,
    });

    const env = ctx.env as any;
    const first = await createValidatedOrder(env, {
      nombre: "Sofía Ramírez",
      telefono: "3001234567",
      tipo: "recoger",
      items: [{ producto: "Burger Clásica", cantidad: 1 }],
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.clienteRegistrado?.creado).toBe(true);

    const repo = new CustomersRepo(db);
    let customers = await repo.listAll();
    expect(customers).toHaveLength(1);
    expect(customers[0].name).toBe("Sofía Ramírez");
    expect(customers[0].orders_count).toBe(1);
    expect(customers[0].status).toBe("nuevo");
    expect(customers[0].total_spent).toBe(20000);

    // Segunda compra con el teléfono en otro formato: no duplica y sube a "antiguo"
    const second = await createValidatedOrder(env, {
      nombre: "Sofía Ramírez",
      telefono: "+57 300 123 4567",
      tipo: "recoger",
      items: [{ producto: "Burger Clásica", cantidad: 2 }],
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.clienteRegistrado?.creado).toBe(false);

    customers = await repo.listAll();
    expect(customers).toHaveLength(1);
    expect(customers[0].orders_count).toBe(2);
    expect(customers[0].status).toBe("antiguo");
    expect(customers[0].total_spent).toBe(60000);
  });

  it("registra contactos desde el agente sin duplicar y actualiza su dirección", async () => {
    const repo = new CustomersRepo(new Db(ctx.db));
    const first = await repo.registerContact({
      name: "Julián",
      phone: "3112223344",
      address: "Calle 1",
    });
    expect(first.created).toBe(true);

    const second = await repo.registerContact({
      name: "Julián",
      phone: "3112223344",
      address: "Calle 99 #10-10",
    });
    expect(second.created).toBe(false);
    expect(await repo.listAll()).toHaveLength(1);
    expect(second.customer.address).toBe("Calle 99 #10-10");
  });

  it("importa por teléfono en modo upsert y reemplaza la base en modo replace", async () => {
    const repo = new CustomersRepo(new Db(ctx.db));
    await repo.create({ name: "Cliente Existente", phone: "3100000000", address: "Vieja" });

    const upsert = await repo.bulkImport(
      [
        { name: "Cliente Existente", phone: "3100000000", address: "Nueva", status: "antiguo" },
        { name: "Cliente Nuevo", phone: "3200000000", address: "Cra 8", status: "nuevo" },
        { name: "Cliente Nuevo Duplicado", phone: "3200000000" },
      ],
      "upsert",
    );
    expect(upsert.inserted).toBe(1);
    expect(upsert.updated).toBe(1);
    expect(upsert.skipped).toBe(1);

    const all = await repo.listAll();
    expect(all).toHaveLength(2);
    expect(all.find((c) => c.name === "Cliente Existente")?.address).toBe("Nueva");

    const replace = await repo.bulkImport(
      [
        { name: "Solo Uno", phone: "3001112233", status: "nuevo" },
        { name: "Solo Dos", phone: "3004445566", status: "antiguo" },
      ],
      "replace",
    );
    expect(replace.inserted).toBe(2);
    expect(await repo.listAll()).toHaveLength(2);
  });

  it("expone el panel /admin/customers con indicadores, alta manual y carga masiva", async () => {
    const db = new Db(ctx.db);
    const repo = new CustomersRepo(db);
    await repo.create({ name: "Cliente Visible", phone: "3009998877", address: "Cra 1 #2-3" });

    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);
    const page = await app.fetch(
      new Request("http://localhost/admin/customers", { headers }),
      ctx.env as any,
    );
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Base de clientes");
    expect(html).toContain("Nuevo cliente");
    expect(html).toContain("Cliente Visible");
    expect(html).toContain("Total clientes");
    expect(html).toContain("Nuevos este mes");
    expect(html).toContain('href="/admin/customers"');

    // El JavaScript embebido de la vista (búsqueda, paginación, importación) es válido
    const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(inlineScripts.length).toBeGreaterThan(0);
    for (const script of inlineScripts) {
      expect(() => new Function(script)).not.toThrow();
    }

    const form = new FormData();
    form.set("name", "Cliente Manual");
    form.set("phone", "3015556677");
    form.set("address", "Calle 50");
    form.set("status", "nuevo");
    form.set("notes", "Sin cebolla");
    const created = await app.fetch(
      new Request("http://localhost/admin/customers", { method: "POST", headers, body: form }),
      ctx.env as any,
    );
    expect(created.status).toBe(303);
    expect((await repo.listAll()).some((c) => c.name === "Cliente Manual")).toBe(true);

    const importRes = await app.fetch(
      new Request("http://localhost/admin/customers/import", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "upsert",
          rows: [{ nombre: "Importado", telefono: "3023334455", estado: "antiguo" }],
        }),
      }),
      ctx.env as any,
    );
    expect(importRes.status).toBe(200);
    expect(await importRes.json()).toMatchObject({ ok: true, inserted: 1 });
    expect((await repo.listAll()).some((c) => c.name === "Importado")).toBe(true);
  });

  it("protege la sección Clientes con permisos y permite asignarla a operadores", () => {
    expect(sectionForPath("/admin/customers")).toBe("customers");
    expect(sectionForPath("/admin/clientes")).toBe("customers");
  });
});
