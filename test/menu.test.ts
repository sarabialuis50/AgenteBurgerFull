import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Db } from "../src/db/client";
import {
  MenuRepo,
  invalidateMenuCache,
  validateMenuImportRows,
} from "../src/db/menu";
import { consultarMenuTool } from "../src/tools/consultarMenu";
import { createTestEnv } from "./helpers/miniflare";

describe("Módulo Menú / Inventario e Importación Excel", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    invalidateMenuCache();
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("nunca devuelve productos con available = 0 y refleja cambios al instante tras invalidación", async () => {
    const repo = new MenuRepo(new Db(ctx.db));
    const itemA = await repo.create({
      category: "Hamburguesas",
      name: "Burger Clásica",
      description: "Carne 150g",
      price: 24000,
      available: true,
    });
    await repo.create({
      category: "Hamburguesas",
      name: "Burger Agotada",
      description: "Sin stock",
      price: 30000,
      available: false,
    });

    const tool = consultarMenuTool(ctx.env as any);
    const first = (await (tool as any).execute({})) as {
      total: number;
      productos: { producto: string }[];
    };
    expect(first.total).toBe(1);
    expect(first.productos[0].producto).toBe("Burger Clásica");

    // Cambiamos disponibilidad a agotado (invalida caché automáticamente)
    const nextState = await repo.toggleAvailable(itemA.id);
    expect(nextState).toBe(0);

    const second = (await (tool as any).execute({})) as {
      total: number;
      productos: { producto: string }[];
    };
    expect(second.total).toBe(0);
  });

  it("valida filas de Excel e importa 50 productos en modo replace y upsert", async () => {
    const rawRows = Array.from({ length: 50 }, (_, i) => ({
      categoria: i < 25 ? "Hamburguesas" : "Bebidas",
      producto: `Producto ${i + 1}`,
      descripcion: `Descripción del producto ${i + 1}`,
      precio: 15000 + i * 500,
      disponible: i % 10 === 0 ? "FALSE" : "TRUE",
      notas: i % 2 === 0 ? "Popular" : "",
    }));

    const { valid, errors } = validateMenuImportRows(rawRows);
    expect(errors).toHaveLength(0);
    expect(valid).toHaveLength(50);

    const repo = new MenuRepo(new Db(ctx.db));
    const res1 = await repo.bulkImport(valid, "replace");
    expect(res1.inserted).toBe(50);

    const all = await repo.listAll();
    expect(all).toHaveLength(50);

    // 5 productos marcados FALSE -> 45 disponibles
    const avail = await repo.listAvailableCached(true);
    expect(avail).toHaveLength(45);

    // Upsert actualiza por nombre sin duplicar
    const res2 = await repo.bulkImport(
      [{ category: "Hamburguesas", name: "Producto 2", price: 99000, available: true }],
      "upsert",
    );
    expect(res2.updated).toBe(1);
    expect(res2.inserted).toBe(0);
    const allAfter = await repo.listAll();
    expect(allAfter).toHaveLength(50);
  });

  it("reporta errores por fila cuando faltan campos o el precio es inválido", () => {
    const { valid, errors } = validateMenuImportRows([
      { categoria: "Bebidas", producto: "", precio: 5000, disponible: "TRUE" },
      { categoria: "Bebidas", producto: "Jugo", precio: "abc", disponible: "TRUE" },
      { categoria: "Bebidas", producto: "Agua", precio: 4000, disponible: "TALVEZ" },
    ]);
    expect(valid).toHaveLength(0);
    expect(errors).toHaveLength(3);
    expect(errors[0].row).toBe(2);
    expect(errors[1].row).toBe(3);
    expect(errors[2].row).toBe(4);
  });
});
