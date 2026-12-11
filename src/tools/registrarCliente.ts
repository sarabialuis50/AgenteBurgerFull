import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { CustomersRepo } from "../db/customers";

export function registrarClienteTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Registra o actualiza el cliente de ESTA conversación (nombre, teléfono, dirección y notas). Úsalo cuando un cliente nuevo comparta sus datos sin haber hecho un pedido. Los pedidos registran al cliente automáticamente. No puedes cambiar el estado nuevo/antiguo ni los datos de un cliente que pertenece a otra conversación.",
    inputSchema: z.object({
      nombre: z.string().min(1).max(120).describe("Nombre completo del cliente"),
      telefono: z
        .string()
        .max(30)
        .optional()
        .describe("Teléfono o WhatsApp de contacto"),
      direccion: z
        .string()
        .max(300)
        .optional()
        .describe("Dirección de entrega"),
      notas: z
        .string()
        .max(500)
        .optional()
        .describe("Preferencias, alérgenos o referencias de entrega"),
    }),
    execute: async (args) => {
      try {
        const { customer, created, updated } = await new CustomersRepo(
          new Db(env.DB),
        ).registerContact({
          name: args.nombre,
          phone: args.telefono,
          address: args.direccion,
          notes: args.notas,
          conversationId: getConversationId(),
        });
        return {
          ok: true,
          creado: created,
          actualizado: updated,
          ...(created || updated
            ? {}
            : {
                aviso:
                  "El cliente ya existe y está vinculado a otra conversación. No se modificaron sus datos; pide al cliente confirmar por el canal original o deriva al restaurante.",
              }),
          cliente: {
            nombre: customer.name,
            telefono: customer.phone || undefined,
            direccion: customer.address || undefined,
            estado: customer.status,
            pedidos: customer.orders_count,
          },
        };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "No se pudo registrar el cliente.",
        };
      }
    },
  });
}
