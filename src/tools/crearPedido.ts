import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { MenuRepo } from "../db/menu";
import {
  OrdersRepo,
  resolveKitchenStation,
  type KitchenStation,
  type OrderDeliveryType,
  type OrderItemStored,
  type OrderSource,
} from "../db/orders";
import { TablesRepo } from "../db/tables";
import { PaymentsRepo } from "../db/payments";
import { CustomersRepo } from "../db/customers";
import { loadRestaurantConfig } from "../config";
import { planAllowsSection } from "../plans";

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
    tipo: OrderDeliveryType;
    mesa?: string;
    tableId?: string | null;
    tableName?: string | null;
    kitchenStation?: KitchenStation;
    source?: OrderSource;
    direccion?: string;
    notas?: string;
    items: { producto: string; cantidad: number; notas?: string }[];
  },
) {
  if (!input.items.length) {
    return { ok: false, error: "El pedido debe incluir al menos un producto." };
  }
  if (input.items.length > 40) {
    return { ok: false, error: "El pedido supera el máximo de 40 productos." };
  }
  // El plan es el techo: sin Plan PRO no existen pedidos en mesa, ni por QR ni por el bot.
  const restaurantCfg = await loadRestaurantConfig(env);
  if (input.tipo === "mesa" && !planAllowsSection(restaurantCfg.plan, "tables")) {
    return {
      ok: false,
      error: "Por el momento no hay pedidos en mesa. Ofrece domicilio o para recoger.",
    };
  }
  if (input.tipo === "domicilio" && !input.direccion?.trim()) {
    return { ok: false, error: "Para pedidos a domicilio la dirección es obligatoria." };
  }
  if (input.nombre && input.nombre.length > 120) {
    return { ok: false, error: "El nombre del cliente es demasiado largo." };
  }
  if (input.telefono && input.telefono.length > 30) {
    return { ok: false, error: "El teléfono del cliente es demasiado largo." };
  }
  if (input.direccion && input.direccion.length > 300) {
    return { ok: false, error: "La dirección es demasiado larga." };
  }
  if (input.notas && input.notas.length > 500) {
    return { ok: false, error: "Las notas del pedido son demasiado largas." };
  }

  for (const [index, reqItem] of input.items.entries()) {
    if (!reqItem || typeof reqItem.producto !== "string" || !reqItem.producto.trim()) {
      return { ok: false, error: `Producto inválido en la posición ${index + 1}.` };
    }
    const qty = Number(reqItem.cantidad);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      return {
        ok: false,
        error: `Cantidad inválida para "${reqItem.producto.trim()}". Debe ser un entero entre 1 y 50.`,
      };
    }
    if (reqItem.notas && String(reqItem.notas).length > 300) {
      return { ok: false, error: `Las notas de "${reqItem.producto.trim()}" son demasiado largas.` };
    }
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
    const qty = Number(reqItem.cantidad);
    const itemNotes =
      typeof reqItem.notas === "string" ? reqItem.notas.trim().slice(0, 300) : "";
    resolved.push({
      menuItemId: match.id,
      name: match.name,
      quantity: qty,
      unitPrice: match.price,
      subtotal: match.price * qty,
      ...(itemNotes ? { notes: itemNotes } : {}),
    });
  }

  if (missing.length > 0) {
    return {
      ok: false,
      error: `Los siguientes productos no están disponibles o no existen en el menú activo: ${missing.join(", ")}.`,
    };
  }

  let resolvedTableId = input.tableId ?? null;
  let resolvedTableName = input.tableName?.trim() || input.mesa?.trim() || null;

  if (input.tipo === "mesa" || resolvedTableId) {
    const tablesRepo = new TablesRepo(db);
    let matchedTable = resolvedTableId ? await tablesRepo.getById(resolvedTableId) : null;
    if (!matchedTable && resolvedTableName) {
      const allTables = await tablesRepo.listAll();
      const target = norm(resolvedTableName);
      matchedTable =
        allTables.find((t) => norm(t.name) === target) ??
        allTables.find((t) => norm(t.name).includes(target)) ??
        null;
    }
    if (matchedTable && matchedTable.status !== "inactiva") {
      resolvedTableId = matchedTable.id;
      resolvedTableName = matchedTable.name;
      if (input.tipo === "mesa") {
        await tablesRepo.setStatus(matchedTable.id, "ocupada");
      }
    }
  }

  const kitchenStation = input.kitchenStation ?? resolveKitchenStation(input.tipo);
  const source: OrderSource = input.source ?? "bot";
  const total = resolved.reduce((acc, item) => acc + item.subtotal, 0);

  const ordersRepo = new OrdersRepo(db);
  const id = await ordersRepo.create({
    conversationId: input.conversationId ?? null,
    customerName: input.nombre,
    customerPhone: input.telefono,
    items: resolved,
    total,
    deliveryType: input.tipo,
    kitchenStation,
    tableId: resolvedTableId,
    tableName: resolvedTableName,
    source,
    address: input.direccion,
    notes: input.notas,
  });

  const cfg = await loadRestaurantConfig(env);
  const paymentsRepo = new PaymentsRepo(db);
  await paymentsRepo.ensureDefaults();
  const enabledPayments = await paymentsRepo.listEnabled();

  // Base de clientes: registra automáticamente al comprador si aún no existe.
  let customerRegistered: { id: string; created: boolean } | null = null;
  try {
    const record = await new CustomersRepo(db).recordPurchase({
      name: input.nombre,
      phone: input.telefono,
      address: input.direccion,
      amount: total,
      conversationId: input.conversationId ?? null,
    });
    if (record) {
      customerRegistered = { id: record.customer.id, created: record.created };
    }
  } catch (e) {
    console.warn(
      "[crearPedido] no se pudo registrar el cliente:",
      e instanceof Error ? e.message : String(e),
    );
  }

  return {
    ok: true,
    pedidoId: id,
    estado: "nuevo",
    tipo: input.tipo,
    kitchenStation,
    tableName: resolvedTableName || undefined,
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
    clienteRegistrado: customerRegistered
      ? { creado: customerRegistered.created }
      : undefined,
  };
}

export function crearPedidoTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Crea un pedido para domicilio (Cocina Oculta), en mesa o para recoger (Cocina Local). Valida disponibilidad en D1 y calcula el total con precios oficiales del menú.",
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
      tipo: z.enum(["domicilio", "mesa", "recoger"]),
      mesa: z.string().optional().describe("Nombre o número de mesa cuando tipo = mesa (ej. Mesa 4)"),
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
