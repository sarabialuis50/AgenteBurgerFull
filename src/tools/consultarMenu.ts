import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { MenuRepo } from "../db/menu";

/**
 * Herramienta consultarMenu:
 * - Solo consulta menu_items WHERE available = 1 (nunca devuelve productos agotados).
 * - Usa caché de 60s en memoria.
 */
export function consultarMenuTool(env: Env) {
  return tool({
    description:
      "Consulta el menú disponible del restaurante (productos, categorías, precios y notas). Nunca devuelve productos agotados. Úsala siempre antes de responder sobre precios o disponibilidad.",
    inputSchema: z.object({
      categoria: z
        .string()
        .optional()
        .describe("Filtrar por categoría (ej. Hamburguesas, Bebidas, Acompañamientos)"),
      busqueda: z
        .string()
        .optional()
        .describe("Texto de búsqueda por nombre, ingrediente o nota"),
    }),
    execute: async ({ categoria, busqueda }) => {
      const repo = new MenuRepo(new Db(env.DB));
      const rows = await repo.searchAvailable({ categoria, busqueda });
      if (rows.length === 0) {
        return {
          total: 0,
          productos: [],
          nota: "No hay productos disponibles que coincidan con esa búsqueda.",
        };
      }
      return {
        total: rows.length,
        productos: rows.map((r) => ({
          categoria: r.category,
          producto: r.name,
          descripcion: r.description,
          precio: r.price,
          notas: r.notes || undefined,
        })),
      };
    },
  });
}
