import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { app } from "../src/index";
import { Db } from "../src/db/client";
import { TablesRepo } from "../src/db/tables";
import { consultarMesasTool } from "../src/tools/consultarMesas";
import { createValidatedReservation } from "../src/tools/crearReserva";
import { createTestEnv } from "./helpers/miniflare";

function authHeaders(password: string) {
  const token = Buffer.from(`admin:${password}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

describe("Mesas (/admin/tables) y Reservas con mesas disponibles", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("permite crear mesas y alternar disponible <-> ocupada vía /admin/tables/:id/toggle", async () => {
    const headers = authHeaders(ctx.env.DASHBOARD_PASSWORD);

    const createRes = await app.fetch(
      new Request("http://localhost/admin/tables", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          name: "Mesa Terraza 1",
          zone: "Terraza",
          capacity: "4",
          status: "disponible",
          notes: "Vista al parque",
          sort: "1",
        }).toString(),
      }),
      ctx.env as any,
    );
    expect(createRes.status).toBe(303);

    const db = new Db(ctx.db);
    const tables = await new TablesRepo(db).listAll();
    expect(tables).toHaveLength(1);
    expect(tables[0].status).toBe("disponible");

    // Alternar a ocupada
    const toggle1 = await app.fetch(
      new Request(`http://localhost/admin/tables/${tables[0].id}/toggle`, {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    expect(toggle1.status).toBe(200);
    const json1 = (await toggle1.json()) as { ok: boolean; status: string };
    expect(json1.status).toBe("ocupada");

    // Alternar de vuelta a disponible
    const toggle2 = await app.fetch(
      new Request(`http://localhost/admin/tables/${tables[0].id}/toggle`, {
        method: "POST",
        headers,
      }),
      ctx.env as any,
    );
    const json2 = (await toggle2.json()) as { ok: boolean; status: string };
    expect(json2.status).toBe("disponible");
  });

  it("consultarMesas solo devuelve mesas desocupadas/disponibles y excluye ocupadas o ya reservadas en la franja", async () => {
    const repo = new TablesRepo(new Db(ctx.db));
    const m1 = await repo.create({ name: "Mesa 1", zone: "Salón", capacity: 2, status: "disponible" });
    await repo.create({ name: "Mesa 2", zone: "Salón", capacity: 4, status: "ocupada" });
    await repo.create({ name: "Mesa 3", zone: "Salón", capacity: 6, status: "inactiva" });
    const m4 = await repo.create({ name: "VIP 1", zone: "VIP", capacity: 6, status: "disponible" });

    const tool = consultarMesasTool(ctx.env as any);
    const res1 = (await (tool as any).execute({ personas: 2 })) as {
      totalDisponibles: number;
      mesasDisponibles: { id: string; nombre: string }[];
    };
    expect(res1.totalDisponibles).toBe(2);
    expect(res1.mesasDisponibles.map((m) => m.id)).toEqual([m1.id, m4.id]);

    // Si se reserva Mesa 1 para 2028-07-10 19:00, ya no aparece en esa franja
    const booked = await createValidatedReservation(ctx.env as any, {
      nombre: "Carlos",
      fecha: "2028-07-10",
      hora: "19:00",
      personas: 2,
    });
    expect(booked.ok).toBe(true);
    expect(booked.mesaAsignada?.id).toBe(m1.id);

    const resSlot = (await (tool as any).execute({
      personas: 2,
      fecha: "2028-07-10",
      hora: "19:00",
    })) as {
      totalDisponibles: number;
      mesasDisponibles: { id: string }[];
    };
    expect(resSlot.totalDisponibles).toBe(1);
    expect(resSlot.mesasDisponibles[0].id).toBe(m4.id);
  });

  it("crearReserva rechaza mesas ocupadas y evita doble reserva en la misma mesa y hora", async () => {
    const repo = new TablesRepo(new Db(ctx.db));
    await repo.create({ name: "Mesa Ocupada", zone: "Salón", capacity: 4, status: "ocupada" });
    await repo.create({ name: "Mesa Libre", zone: "Salón", capacity: 4, status: "disponible" });

    // Pedir explícitamente la mesa ocupada debe fallar indicando alternativa
    const failReq = await createValidatedReservation(ctx.env as any, {
      nombre: "Lucía",
      fecha: "2028-08-12",
      hora: "20:00",
      personas: 4,
      mesa: "Mesa Ocupada",
    });
    expect(failReq.ok).toBe(false);
    expect(failReq.error).toContain("Mesa Libre");

    // Reserva automática toma Mesa Libre
    const first = await createValidatedReservation(ctx.env as any, {
      nombre: "Lucía",
      fecha: "2028-08-12",
      hora: "20:00",
      personas: 4,
    });
    expect(first.ok).toBe(true);
    expect(first.mesaAsignada?.nombre).toBe("Mesa Libre");

    // Segundo cliente a la misma hora ya no tiene mesas libres
    const second = await createValidatedReservation(ctx.env as any, {
      nombre: "Mateo",
      fecha: "2028-08-12",
      hora: "20:00",
      personas: 2,
    });
    expect(second.ok).toBe(false);
    expect(second.error).toContain("No hay mesas desocupadas");
  });
});
