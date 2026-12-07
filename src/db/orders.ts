import { Db } from "./client";

export type KitchenStation = "cocina_oculta" | "cocina_local";
export type OrderDeliveryType = "domicilio" | "mesa" | "recoger";
export type OrderSource = "bot" | "qr_mesa" | "mesero";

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
  status: string;
  created_at: number;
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
  }): Promise<string> {
    const id = crypto.randomUUID();
    const kitchenStation = input.kitchenStation ?? resolveKitchenStation(input.deliveryType);
    const source = input.source ?? "bot";

    await this.db.run(
      `INSERT INTO orders (
         id, conversation_id, customer_name, customer_phone,
         items_json, total, delivery_type, kitchen_station,
         table_id, table_name, source, address, notes, status, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nuevo', ?)`,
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
        Date.now(),
      ],
    );
    return id;
  }

  async getById(id: string): Promise<OrderRow | null> {
    return this.db.first<OrderRow>("SELECT * FROM orders WHERE id = ?", [id]);
  }

  async updateStatus(id: string, status: string): Promise<void> {
    await this.db.run("UPDATE orders SET status = ? WHERE id = ?", [status, id]);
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
