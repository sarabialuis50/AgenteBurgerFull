import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { MenuRepo } from "../db/menu";
import { OrdersRepo, type OrderItemStored } from "../db/orders";
import { PaymentsRepo } from "../db/payments";
import { loadRestaurantConfig } from "../config";
import { notifyOwner } from "../notifications/owner";

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function createValidatedOrder(
  env: Env,
  input: {
    conversationId?: string | null;
    nombre?: string;
    telefono?: string;
    tipo: "mesa" | "recoger" | "domicilio";
    direccion?: string;
    notas?: string;
    items: { producto: string; cantidad: number; notas?: string }[];
  },
) {
  if (!input.items.length) {
    return { ok: false, error: "El pedido debe incluir al menos un producto." };
  }
  if (input.tipo === "domicilio" && !input.direccion?.trim()) {
    return { ok: false, error: "Para pedidos a domicilio la dirección es obligatoria." };
  }

  const db = new Db(env.DB);
  const menuRepo = new MenuRepo(db);
  // Consulta fresca en D1 (sin caché) para validar disponibilidad y precios reales
  const availableItems = await menuRepo.listAvailableCached(true);
  const byExactName = new Map(availableItems.map((m) => [norm(m.name), m]));

  const resolved: OrderItemStored[] = [];
  const missing: string[] = [];

  for (const reqItem of input.items) {
    const q = norm(reqItem.producto);
    let match = byExactName.get(q);
    if (!match) {
      const partials = availableItems.filter((m) => norm(m.name).includes(q));
      if (partials.length === 1) match = partials[0];
    }
    if (!match) {
      missing.push(reqItem.producto);
      continue;
    }
    const qty = Math.max(1, Math.round(reqItem.cantidad));
    resolved.push({
      menuItemId: match.id,
      name: match.name,
      quantity: qty,
      unitPrice: match.price,
      subtotal: match.price * qty,
      ...(reqItem.notas ? { notes: reqItem.notas } : {}),
    });
  }

  if (missing.length > 0) {
    return {
      ok: false,
      error: `Los siguientes productos no están disponibles o no existen en el menú activo: ${missing.join(", ")}.`,
    };
  }

  const total = resolved.reduce((acc, item) => acc + item.subtotal, 0);
  const ordersRepo = new OrdersRepo(db);
  const id = await ordersRepo.create({
    conversationId: input.conversationId ?? null,
    customerName: input.nombre,
    customerPhone: input.telefono,
    items: resolved,
    total,
    deliveryType: input.tipo,
    address: input.direccion,
    notes: input.notas,
  });

  const cfg = await loadRestaurantConfig(env);
  const paymentsRepo = new PaymentsRepo(db);
  await paymentsRepo.ensureDefaults();
  const enabledPayments = await paymentsRepo.listEnabled();

  const lines = resolved
    .map((i) => `- ${i.quantity}x ${i.name} ($${i.subtotal})`)
    .join("\n");
  await notifyOwner(
    env,
    `Nuevo pedido (${input.tipo}) · ${cfg.restaurantName}`,
    `${lines}\nTotal: $${total} ${cfg.currency}${input.nombre ? `\nCliente: ${input.nombre}` : ""}${input.direccion ? `\nDirección: ${input.direccion}` : ""}`,
  );

  return {
    ok: true,
    pedidoId: id,
    estado: "nuevo",
    tipo: input.tipo,
    direccion: input.direccion || undefined,
    items: resolved.map((i) => ({
      producto: i.name,
      cantidad: i.quantity,
      precioUnitario: i.unitPrice,
      subtotal: i.subtotal,
    })),
    total,
    moneda: cfg.currency,
    mediosPagoDisponibles: enabledPayments.map((p) => p.name),
  };
}

export function crearPedidoTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Crea un pedido para mesa, recoger o domicilio. Valida disponibilidad en D1 y calcula el total con precios oficiales del menú.",
    inputSchema: z.object({
      items: z
        .array(
          z.object({
            producto: z.string().describe("Nombre exacto del producto del menú"),
            cantidad: z.number().int().min(1).max(50),
            notas: z.string().optional().describe("Sin cebolla, término medio, etc."),
          }),
        )
        .min(1),
      tipo: z.enum(["mesa", "recoger", "domicilio"]),
      direccion: z.string().optional().describe("Obligatoria cuando tipo = domicilio"),
      nombre: z.string().optional().describe("Nombre del cliente"),
      telefono: z.string().optional().describe("Teléfono de contacto"),
      notas: z.string().optional().describe("Observaciones generales o método de pago"),
    }),
    execute: async (args) =>
      createValidatedOrder(env, {
        conversationId: getConversationId(),
        ...args,
      }),
  });
}
