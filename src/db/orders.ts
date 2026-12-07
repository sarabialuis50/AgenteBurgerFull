import { Db } from "./client";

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
    deliveryType: "mesa" | "recoger" | "domicilio";
    address?: string | null;
    notes?: string | null;
  }): Promise<string> {
    const id = crypto.randomUUID();
    await this.db.run(
      `INSERT INTO orders (id, conversation_id, customer_name, customer_phone, items_json, total, delivery_type, address, notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'nuevo', ?)`,
      [
        id,
        input.conversationId ?? null,
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        JSON.stringify(input.items),
        input.total,
        input.deliveryType,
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

  async listRecent(limit = 100, status?: string): Promise<OrderRow[]> {
    if (status && status !== "all") {
      return this.db.all<OrderRow>(
        "SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC LIMIT ?",
        [status, limit],
      );
    }
    return this.db.all<OrderRow>(
      "SELECT * FROM orders ORDER BY created_at DESC LIMIT ?",
      [limit],
    );
  }
}
