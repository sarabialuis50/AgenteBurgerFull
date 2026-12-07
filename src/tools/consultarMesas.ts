import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { TablesRepo } from "../db/tables";

export function consultarMesasTool(env: Env) {
  return tool({
    description:
      "Consulta qué mesas del restaurante están desocupadas/disponibles (nunca devuelve mesas ocupadas, reservadas ni inactivas), filtrando opcionalmente por cantidad de personas, fecha/hora y zona.",
    inputSchema: z.object({
      personas: z.number().int().min(1).max(50).optional().describe("Número de comensales"),
      fecha: z.string().optional().describe("Fecha en formato YYYY-MM-DD para verificar cruces de reserva"),
      hora: z.string().optional().describe("Hora en formato HH:MM (24h)"),
      zona: z.string().optional().describe("Zona preferida (ej. Salón, Terraza, VIP)"),
    }),
    execute: async ({ personas, fecha, hora, zona }) => {
      const repo = new TablesRepo(new Db(env.DB));
      const all = await repo.listAll();
      if (all.length === 0) {
        return {
          hayInventarioDeMesas: false,
          disponibles: [],
          nota: "El restaurante aún no ha configurado mesas individuales; se valida por cupo general.",
        };
      }

      const available = await repo.findAvailableForSlot({
        date: fecha,
        time: hora,
        partySize: personas,
        zone: zona,
      });

      return {
        hayInventarioDeMesas: true,
        totalConfiguradas: all.length,
        totalDisponibles: available.length,
        noDisponibles: all.length - all.filter((t) => t.status === "disponible").length,
        mesasDisponibles: available.map((t) => ({
          id: t.id,
          nombre: t.name,
          zona: t.zone,
          capacidad: t.capacity,
          notas: t.notes || undefined,
        })),
      };
    },
  });
}
