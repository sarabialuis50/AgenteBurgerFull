import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { CustomersRepo } from "../db/customers";

export function registrarClienteTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Registra o actualiza un cliente en la base de clientes (nombre, teléfono, dirección y estado). Úsalo cuando un cliente nuevo comparta sus datos sin haber hecho un pedido, o para corregir su dirección/teléfono. Los pedidos registran al cliente automáticamente.",
    inputSchema: z.object({
      nombre: z.string().min(1).describe("Nombre completo del cliente"),
      telefono: z.string().optional().describe("Teléfono o WhatsApp de contacto"),
      direccion: z.string().optional().describe("Dirección de entrega"),
      estado: z
        .enum(["nuevo", "antiguo"])
        .optional()
        .describe("Estado del cliente; por defecto nuevo"),
      notas: z.string().optional().describe("Preferencias, alérgenos o referencias de entrega"),
    }),
    execute: async (args) => {
      try {
        const { customer, created } = await new CustomersRepo(new Db(env.DB)).registerContact({
          name: args.nombre,
          phone: args.telefono,
          address: args.direccion,
          status: args.estado,
          notes: args.notas,
          conversationId: getConversationId(),
        });
        return {
          ok: true,
          creado: created,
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
