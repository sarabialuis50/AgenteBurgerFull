import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { searchKnowledgeBase } from "../kb/index";

export function buscarConocimientoTool(env: Env) {
  return tool({
    description:
      "Busca en la base de conocimiento del restaurante: políticas, alérgenos, zonas de domicilio, medios de pago, eventos o preguntas frecuentes.",
    inputSchema: z.object({
      consulta: z.string().min(2).describe("Pregunta o tema a buscar"),
    }),
    execute: async ({ consulta }) => {
      const matches = await searchKnowledgeBase(env, consulta, 4);
      if (matches.length === 0) {
        return {
          encontrados: 0,
          resultados: [],
          nota: "No encontré información registrada sobre ese punto.",
        };
      }
      return {
        encontrados: matches.length,
        resultados: matches.map((m) => ({
          titulo: m.title,
          contenido: m.content,
        })),
      };
    },
  });
}
