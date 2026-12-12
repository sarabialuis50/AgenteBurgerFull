import { Db } from "./client";
import { TablesRepo } from "./tables";

export type KitchenStation = "cocina_oculta" | "cocina_local";
export type OrderDeliveryType = "domicilio" | "mesa" | "recoger";
export type OrderSource = "bot" | "qr_mesa" | "mesero";

export const ORDER_STATUSES = [
  "nuevo",
  "preparando",
  "listo",
  "entregado",
  "cancelado",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export function isValidOrderStatus(status: string): status is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(status);
}

export function resolveKitchenStation(deliveryType: OrderDeliveryType): KitchenStation {
  return deliveryType === "domicilio" ? "cocina_oculta" : "cocina_local";
}

export interface OrderItemStored {
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  notes?: string;
}

export interface OrderRow {
  id: string;
  conversation_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  items_json: string;
  total: number;
  delivery_type: string;
  kitchen_station: string;
  table_id: string | null;
  table_name: string | null;
  source: string;
  address: string | null;
  notes: string | null;
  payment_method: string | null;
  status: string;
  created_at: number;
}

/** A partir de este número de pedidos activos, cocina resalta la mesa como cargada. */
export const TABLE_BUSY_ORDERS_THRESHOLD = 4;

/** Cuenta pedidos activos (no entregados ni cancelados) agrupados por mesa. */
export function activeOrdersByTable(orders: OrderRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const order of orders) {
    if (!order.table_id) continue;
    if (order.status === "entregado" || order.status === "cancelado") continue;
    counts[order.table_id] = (counts[order.table_id] ?? 0) + 1;
  }
  return counts;
}

export class OrdersRepo {
  constructor(private readonly db: Db) {}

  async create(input: {
    conversationId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    items: OrderItemStored[];
    total: number;
    deliveryType: OrderDeliveryType;
    kitchenStation?: KitchenStation;
    tableId?: string | null;
    tableName?: string | null;
    source?: OrderSource;
    address?: string | null;
    notes?: string | null;
    paymentMethod?: string | null;
    createdAt?: number;
  }): Promise<string> {
    const id = crypto.randomUUID();
    const kitchenStation = input.kitchenStation ?? resolveKitchenStation(input.deliveryType);
    const source = input.source ?? "bot";

    await this.db.run(
      `INSERT INTO orders (
         id, conversation_id, customer_name, customer_phone,
         items_json, total, delivery_type, kitchen_station,
         table_id, table_name, source, address, notes, payment_method, status, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nuevo', ?)`,
      [
        id,
        input.conversationId ?? null,
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        JSON.stringify(input.items),
        input.total,
        input.deliveryType,
        kitchenStation,
        input.tableId ?? null,
        input.tableName?.trim() || null,
        source,
        input.address?.trim() || null,
        input.notes?.trim() || null,
        input.paymentMethod?.trim() || null,
        input.createdAt ?? Date.now(),
      ],
    );
    return id;
  }

  async getById(id: string): Promise<OrderRow | null> {
    return this.db.first<OrderRow>("SELECT * FROM orders WHERE id = ?", [id]);
  }

  async updateStatus(id: string, status: string): Promise<void> {
    if (!isValidOrderStatus(status)) {
      throw new Error(`Estado de pedido inválido: ${status}`);
    }
    const res = await this.db.run("UPDATE orders SET status = ? WHERE id = ?", [status, id]);
    if ((res.meta?.changes ?? 0) === 0) {
      throw new Error("Pedido no encontrado");
    }
  }

  async hasActiveOrdersForTable(tableId: string, excludeOrderId?: string): Promise<boolean> {
    const row = await this.db.first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM orders
       WHERE table_id = ? AND id != ? AND status NOT IN ('entregado', 'cancelado')`,
      [tableId, excludeOrderId ?? ""],
    );
    return (row?.count ?? 0) > 0;
  }

  async listRecent(limit = 100, status?: string, kitchen?: string): Promise<OrderRow[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (status && status !== "all") {
      clauses.push("status = ?");
      params.push(status);
    }
    if (kitchen && kitchen !== "all") {
      clauses.push("kitchen_station = ?");
      params.push(kitchen);
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    params.push(limit);

    return this.db.all<OrderRow>(
      `SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT ?`,
      params,
    );
  }

  async listByKitchen(station: KitchenStation, limit = 100, status?: string): Promise<OrderRow[]> {
    return this.listRecent(limit, status, station);
  }
}

/**
 * Si el pedido era de mesa y se cancela, libera la mesa solo cuando no quedan
 * otros pedidos activos asociados a ella.
 */
export async function releaseTableIfNoActiveOrders(
  db: Db,
  order: Pick<OrderRow, "id" | "table_id">,
): Promise<void> {
  if (!order.table_id) return;
  const ordersRepo = new OrdersRepo(db);
  if (await ordersRepo.hasActiveOrdersForTable(order.table_id, order.id)) return;

  const tablesRepo = new TablesRepo(db);
  const table = await tablesRepo.getById(order.table_id);
  if (table?.status === "ocupada") {
    await tablesRepo.setStatus(order.table_id, "disponible");
  }
}
