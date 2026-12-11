import { Db } from "./client";

export type CustomerStatus = "nuevo" | "antiguo";

export const CUSTOMER_STATUSES: CustomerStatus[] = ["nuevo", "antiguo"];

export interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  phone_normalized: string | null;
  name_normalized: string;
  address: string;
  status: string;
  notes: string;
  conversation_id: string | null;
  orders_count: number;
  total_spent: number;
  last_order_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface CustomerInput {
  name: string;
  phone?: string;
  address?: string;
  status?: CustomerStatus;
  notes?: string;
}

export interface CustomerStats {
  total: number;
  nuevosMes: number;
  antiguos: number;
  conPedidos: number;
  totalOrders: number;
  totalSpent: number;
}

export interface CustomerImportValidationResult {
  valid: CustomerInput[];
  errors: { row: number; message: string }[];
}

export interface CustomerContactResult {
  customer: CustomerRow;
  created: boolean;
  /** false cuando el cliente existe pero la conversación no puede modificarlo. */
  updated: boolean;
}

export interface CustomerDeletionReport {
  found: boolean;
  conversations: number;
  messages: number;
  orders: number;
  leads: number;
  reservations: number;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const CREATE_CUSTOMERS_SQL = `CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  phone_normalized TEXT,
  name_normalized TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'nuevo' CHECK (status IN ('nuevo', 'antiguo')),
  notes TEXT NOT NULL DEFAULT '',
  conversation_id TEXT,
  orders_count INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  last_order_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`;

/** Normaliza un nombre para comparar sin acentos, mayúsculas ni espacios extra. */
export function normalizeCustomerName(name: string): string {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Normaliza un teléfono para deduplicar clientes.
 * Conserva solo dígitos y quita el indicativo de Colombia (57) cuando viene incluido.
 */
export function normalizeCustomerPhone(phone: string): string | null {
  let digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 12 && digits.startsWith("57")) digits = digits.slice(2);
  return digits;
}

function normalizeStatus(raw: unknown, fallback: CustomerStatus = "nuevo"): CustomerStatus | null {
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
  const s = normalizeCustomerName(String(raw));
  if (["nuevo", "nueva", "new", "nuevos"].includes(s)) return "nuevo";
  if (["antiguo", "antigua", "recurrente", "viejo", "old", "frecuente"].includes(s)) return "antiguo";
  return null;
}

/** Valida filas provenientes de Excel/CSV antes de importarlas. */
export function validateCustomerImportRows(
  rows: Record<string, unknown>[],
): CustomerImportValidationResult {
  const valid: CustomerInput[] = [];
  const errors: { row: number; message: string }[] = [];

  rows.forEach((raw, idx) => {
    const rowNum = idx + 2; // fila 1 = encabezado
    const normalized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      normalized[normalizeCustomerName(k).replace(/\s+/g, "_")] = v;
    }

    const name = String(
      normalized.nombre ?? normalized.name ?? normalized.cliente ?? normalized.customer ?? "",
    ).trim();
    const phone = String(
      normalized.telefono ?? normalized.phone ?? normalized.whatsapp ?? normalized.celular ?? "",
    ).trim();
    const address = String(
      normalized.direccion ?? normalized.address ?? normalized.domicilio ?? "",
    ).trim();
    const notes = String(normalized.notas ?? normalized.notes ?? "").trim();

    if (!name) {
      errors.push({ row: rowNum, message: "El nombre del cliente es obligatorio" });
      return;
    }

    const phoneNormalized = normalizeCustomerPhone(phone);
    if (phone && (!phoneNormalized || phoneNormalized.length < 7 || phoneNormalized.length > 15)) {
      errors.push({ row: rowNum, message: `Teléfono inválido para "${name}"` });
      return;
    }

    const status = normalizeStatus(normalized.estado ?? normalized.status, "nuevo");
    if (status === null) {
      errors.push({ row: rowNum, message: `Estado inválido para "${name}" (usa nuevo o antiguo)` });
      return;
    }

    valid.push({ name, phone, address, notes, status });
  });

  return { valid, errors };
}

/** Evita filas duplicadas (mismo teléfono o mismo nombre) dentro de una misma importación. */
function dedupeCustomerInputs(items: CustomerInput[]): CustomerInput[] {
  const seenPhones = new Set<string>();
  const seenNames = new Set<string>();
  const out: CustomerInput[] = [];
  for (const item of items) {
    const phoneKey = normalizeCustomerPhone(item.phone ?? "");
    const nameKey = normalizeCustomerName(item.name);
    if (phoneKey ? seenPhones.has(phoneKey) : seenNames.has(nameKey)) continue;
    if (phoneKey) seenPhones.add(phoneKey);
    seenNames.add(nameKey);
    out.push(item);
  }
  return out;
}

export class CustomersRepo {
  constructor(private readonly db: Db) {}

  async ensureTable(): Promise<void> {
    await this.db.batch([
      { sql: CREATE_CUSTOMERS_SQL },
      { sql: "CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_phone_norm ON customers(phone_normalized)" },
      { sql: "CREATE INDEX IF NOT EXISTS idx_customers_name_norm ON customers(name_normalized)" },
      { sql: "CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status, created_at DESC)" },
    ]);
  }

  async listAll(opts?: { search?: string; status?: string }): Promise<CustomerRow[]> {
    await this.ensureTable();
    const clauses: string[] = [];
    const params: unknown[] = [];

    const q = normalizeCustomerName(opts?.search ?? "");
    if (q) {
      clauses.push(
        "(name_normalized LIKE ? OR phone LIKE ? OR phone_normalized LIKE ? OR lower(address) LIKE ?)",
      );
      const like = `%${q}%`;
      params.push(like, `%${String(opts?.search ?? "").trim()}%`, like, like);
    }

    const status = normalizeStatus(opts?.status, "nuevo");
    if (status && opts?.status && opts?.status !== "all") {
      clauses.push("status = ?");
      params.push(status);
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    return this.db.all<CustomerRow>(
      `SELECT * FROM customers ${where}
       ORDER BY CASE WHEN last_order_at IS NULL THEN created_at ELSE last_order_at END DESC, created_at DESC`,
      params,
    );
  }

  async stats(monthStart: number): Promise<CustomerStats> {
    await this.ensureTable();
    const row = await this.db.first<{
      total: number | null;
      nuevos_mes: number | null;
      antiguos: number | null;
      con_pedidos: number | null;
      total_orders: number | null;
      total_spent: number | null;
    }>(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) as nuevos_mes,
              SUM(CASE WHEN status = 'antiguo' THEN 1 ELSE 0 END) as antiguos,
              SUM(CASE WHEN orders_count > 0 THEN 1 ELSE 0 END) as con_pedidos,
              COALESCE(SUM(orders_count), 0) as total_orders,
              COALESCE(SUM(total_spent), 0) as total_spent
       FROM customers`,
      [monthStart],
    );

    return {
      total: row?.total ?? 0,
      nuevosMes: row?.nuevos_mes ?? 0,
      antiguos: row?.antiguos ?? 0,
      conPedidos: row?.con_pedidos ?? 0,
      totalOrders: row?.total_orders ?? 0,
      totalSpent: row?.total_spent ?? 0,
    };
  }

  async getById(id: string): Promise<CustomerRow | null> {
    await this.ensureTable();
    return this.db.first<CustomerRow>("SELECT * FROM customers WHERE id = ?", [id]);
  }

  async findByPhone(phone: string): Promise<CustomerRow | null> {
    const normalized = normalizeCustomerPhone(phone);
    if (!normalized) return null;
    await this.ensureTable();
    return this.db.first<CustomerRow>("SELECT * FROM customers WHERE phone_normalized = ?", [
      normalized,
    ]);
  }

  async findByName(name: string): Promise<CustomerRow | null> {
    const normalized = normalizeCustomerName(name);
    if (!normalized) return null;
    await this.ensureTable();
    return this.db.first<CustomerRow>("SELECT * FROM customers WHERE name_normalized = ?", [
      normalized,
    ]);
  }

  private isOwnedByConversation(
    customer: CustomerRow,
    conversationId?: string | null,
  ): boolean {
    return Boolean(conversationId) && customer.conversation_id === conversationId;
  }

  /**
   * Una conversación solo puede escribir sobre un cliente que ya le pertenece o
   * que todavía no está vinculado a ninguna conversación. Nunca se actualiza por nombre.
   */
  private canWriteCustomer(customer: CustomerRow, conversationId?: string | null): boolean {
    return !customer.conversation_id || this.isOwnedByConversation(customer, conversationId);
  }

  private async findByConversationId(
    conversationId?: string | null,
  ): Promise<CustomerRow | null> {
    if (!conversationId) return null;
    return this.db.first<CustomerRow>(
      "SELECT * FROM customers WHERE conversation_id = ? ORDER BY updated_at DESC LIMIT 1",
      [conversationId],
    );
  }

  async create(input: CustomerInput): Promise<CustomerRow> {
    await this.ensureTable();
    const name = String(input.name ?? "").trim();
    if (!name) throw new Error("El nombre del cliente es obligatorio.");

    const phone = String(input.phone ?? "").trim();
    const phoneNormalized = normalizeCustomerPhone(phone);
    if (phone && !phoneNormalized) {
      throw new Error("El teléfono del cliente no es válido.");
    }
    if (phoneNormalized) {
      const existing = await this.findByPhone(phone);
      if (existing) {
        throw new Error("Ya existe un cliente con ese teléfono.");
      }
    }

    const now = Date.now();
    const row: CustomerRow = {
      id: crypto.randomUUID(),
      name,
      phone,
      phone_normalized: phoneNormalized,
      name_normalized: normalizeCustomerName(name),
      address: String(input.address ?? "").trim(),
      status: input.status ?? "nuevo",
      notes: String(input.notes ?? "").trim(),
      conversation_id: null,
      orders_count: 0,
      total_spent: 0,
      last_order_at: null,
      created_at: now,
      updated_at: now,
    };

    await this.db.run(
      `INSERT INTO customers
       (id, name, phone, phone_normalized, name_normalized, address, status, notes,
        conversation_id, orders_count, total_spent, last_order_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.name,
        row.phone,
        row.phone_normalized,
        row.name_normalized,
        row.address,
        row.status,
        row.notes,
        row.conversation_id,
        row.orders_count,
        row.total_spent,
        row.last_order_at,
        row.created_at,
        row.updated_at,
      ],
    );
    return row;
  }

  async update(id: string, input: Partial<CustomerInput>): Promise<void> {
    await this.ensureTable();
    const current = await this.getById(id);
    if (!current) throw new Error("Cliente no encontrado.");

    const name = input.name !== undefined ? String(input.name).trim() : current.name;
    if (!name) throw new Error("El nombre del cliente es obligatorio.");

    const phone = input.phone !== undefined ? String(input.phone).trim() : current.phone;
    const phoneNormalized = normalizeCustomerPhone(phone);
    if (phone && !phoneNormalized) {
      throw new Error("El teléfono del cliente no es válido.");
    }
    if (phoneNormalized) {
      const duplicate = await this.findByPhone(phone);
      if (duplicate && duplicate.id !== id) {
        throw new Error("Ya existe un cliente con ese teléfono.");
      }
    }

    await this.db.run(
      `UPDATE customers
       SET name = ?, phone = ?, phone_normalized = ?, name_normalized = ?, address = ?,
           status = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        name,
        phone,
        phoneNormalized,
        normalizeCustomerName(name),
        input.address !== undefined ? String(input.address).trim() : current.address,
        input.status !== undefined ? input.status : current.status,
        input.notes !== undefined ? String(input.notes).trim() : current.notes,
        Date.now(),
        id,
      ],
    );
  }

  async remove(id: string): Promise<void> {
    await this.ensureTable();
    await this.db.run("DELETE FROM customers WHERE id = ?", [id]);
  }

  /**
   * Elimina un cliente y borra/anonimiza sus datos personales en cascada.
   * Los pedidos se conservan (productos, importes y fechas) por obligación contable/fiscal,
   * pero se les quita nombre, teléfono, dirección y notas.
   */
  async deleteWithData(id: string): Promise<CustomerDeletionReport> {
    await this.ensureTable();
    const customer = await this.getById(id);
    if (!customer) {
      return {
        found: false,
        conversations: 0,
        messages: 0,
        orders: 0,
        leads: 0,
        reservations: 0,
      };
    }

    const phoneNormalized =
      customer.phone_normalized || normalizeCustomerPhone(customer.phone);
    const conversationIds = new Set<string>();
    if (customer.conversation_id) conversationIds.add(customer.conversation_id);

    if (phoneNormalized) {
      const variants = [phoneNormalized, `57${phoneNormalized}`];
      const rows = await this.db.all<{ id: string }>(
        `SELECT id FROM conversations
         WHERE channel = 'whatsapp'
           AND channel_user_id IN (${variants.map(() => "?").join(", ")})`,
        variants,
      );
      for (const row of rows) conversationIds.add(row.id);
    }

    const orders = await this.db.all<{
      id: string;
      conversation_id: string | null;
      customer_phone: string | null;
    }>("SELECT id, conversation_id, customer_phone FROM orders");

    const orderIds: string[] = [];
    for (const order of orders) {
      const matchesPhone =
        Boolean(phoneNormalized) &&
        normalizeCustomerPhone(order.customer_phone ?? "") === phoneNormalized;
      if (order.conversation_id && conversationIds.has(order.conversation_id)) {
        orderIds.push(order.id);
      } else if (matchesPhone) {
        orderIds.push(order.id);
        if (order.conversation_id) conversationIds.add(order.conversation_id);
      }
    }

    const leads = await this.db.all<{
      id: string;
      conversation_id: string | null;
      phone: string | null;
    }>("SELECT id, conversation_id, phone FROM leads");
    const leadIds = leads
      .filter((lead) => {
        if (lead.conversation_id && conversationIds.has(lead.conversation_id)) return true;
        return (
          Boolean(phoneNormalized) &&
          normalizeCustomerPhone(lead.phone ?? "") === phoneNormalized
        );
      })
      .map((lead) => lead.id);

    const reservations = await this.db.all<{
      id: string;
      conversation_id: string | null;
      phone: string | null;
    }>("SELECT id, conversation_id, phone FROM reservations");
    const reservationIds = reservations
      .filter((reservation) => {
        if (reservation.conversation_id && conversationIds.has(reservation.conversation_id)) {
          return true;
        }
        return (
          Boolean(phoneNormalized) &&
          normalizeCustomerPhone(reservation.phone ?? "") === phoneNormalized
        );
      })
      .map((reservation) => reservation.id);

    const convIds = [...conversationIds];
    const CHUNK = 50;
    let messages = 0;

    for (const part of chunkArray(convIds, CHUNK)) {
      const placeholders = part.map(() => "?").join(", ");
      const deleted = await this.db.run(
        `DELETE FROM messages WHERE conversation_id IN (${placeholders})`,
        part,
      );
      messages += deleted.meta?.changes ?? 0;
      await this.db.batch([
        { sql: `DELETE FROM followup_sends WHERE conversation_id IN (${placeholders})`, params: part },
        { sql: `DELETE FROM survey_sends WHERE conversation_id IN (${placeholders})`, params: part },
        { sql: `DELETE FROM reengage_sends WHERE conversation_id IN (${placeholders})`, params: part },
        { sql: `DELETE FROM keyword_hits WHERE conversation_id IN (${placeholders})`, params: part },
        { sql: `DELETE FROM improvement_suggestions WHERE source_conversation_id IN (${placeholders})`, params: part },
        { sql: `UPDATE tickets SET summary = NULL WHERE conversation_id IN (${placeholders})`, params: part },
      ]);
    }

    for (const part of chunkArray(orderIds, CHUNK)) {
      await this.db.batch(
        part.map((orderId) => ({
          sql: `UPDATE orders
                SET customer_name = 'Cliente eliminado', customer_phone = NULL,
                    address = NULL, notes = NULL
                WHERE id = ?`,
          params: [orderId],
        })),
      );
    }

    for (const part of chunkArray(leadIds, CHUNK)) {
      await this.db.run(
        `DELETE FROM leads WHERE id IN (${part.map(() => "?").join(", ")})`,
        part,
      );
    }

    for (const part of chunkArray(reservationIds, CHUNK)) {
      await this.db.batch(
        part.map((reservationId) => ({
          sql: `UPDATE reservations
                SET name = 'Cliente eliminado', phone = NULL, notes = NULL
                WHERE id = ?`,
          params: [reservationId],
        })),
      );
    }

    for (const convId of convIds) {
      await this.db.run(
        `UPDATE conversations
         SET display_name = NULL, channel_user_id = ?, metadata = NULL,
             no_followup = 1, paused_until = NULL, open_ticket_id = NULL
         WHERE id = ?`,
        [`anon:${convId}`, convId],
      );
    }

    await this.db.run("DELETE FROM customers WHERE id = ?", [id]);

    return {
      found: true,
      conversations: convIds.length,
      messages,
      orders: orderIds.length,
      leads: leadIds.length,
      reservations: reservationIds.length,
    };
  }

  /**
   * Registra o actualiza un contacto sin compra (usado por el agente cuando el cliente
   * comparte nombre, teléfono o dirección).
   *
   * Reglas de seguridad:
   * - Solo se busca por teléfono o por la conversación actual; nunca por nombre.
   * - Una conversación no puede modificar un cliente vinculado a otra conversación.
   * - Los datos existentes solo se sobrescriben si el cliente pertenece a la conversación;
   *   si aún no está vinculado, solo se completan campos vacíos.
   */
  async registerContact(
    input: CustomerInput & { conversationId?: string | null },
  ): Promise<CustomerContactResult> {
    await this.ensureTable();
    const conversationId = input.conversationId ?? null;
    const name = String(input.name ?? "").trim();
    const phone = String(input.phone ?? "").trim();
    const phoneNormalized = normalizeCustomerPhone(phone);

    const existing = phoneNormalized
      ? await this.findByPhone(phone)
      : await this.findByConversationId(conversationId);

    if (!existing) {
      const customer = await this.create({
        name: name || phone || "Cliente",
        phone,
        address: input.address,
        status: "nuevo",
      });
      if (conversationId) {
        await this.db.run("UPDATE customers SET conversation_id = ? WHERE id = ?", [
          conversationId,
          customer.id,
        ]);
        customer.conversation_id = conversationId;
      }
      return { customer, created: true, updated: false };
    }

    if (!this.canWriteCustomer(existing, conversationId)) {
      return { customer: existing, created: false, updated: false };
    }

    const owned = this.isOwnedByConversation(existing, conversationId);
    const currentName = existing.name.trim();
    const currentNameNorm = normalizeCustomerName(currentName);
    const existingPhoneNorm = normalizeCustomerPhone(existing.phone ?? "") ?? "";
    const isPlaceholderName =
      !currentName ||
      currentNameNorm === "cliente" ||
      (existingPhoneNorm.length > 0 && currentName.replace(/\D/g, "") === existingPhoneNorm);

    const nextName = name && (owned || isPlaceholderName) ? name : existing.name;
    const nextPhone = phone || existing.phone;
    const nextPhoneNormalized = normalizeCustomerPhone(nextPhone);
    if (
      nextPhoneNormalized &&
      nextPhoneNormalized !== existing.phone_normalized
    ) {
      const duplicate = await this.findByPhone(nextPhone);
      if (duplicate && duplicate.id !== existing.id) {
        return { customer: existing, created: false, updated: false };
      }
    }

    const trimmedAddress = String(input.address ?? "").trim();
    const nextAddress =
      trimmedAddress && (owned || !existing.address.trim()) ? trimmedAddress : existing.address;
    const trimmedNotes = String(input.notes ?? "").trim();
    const nextNotes =
      trimmedNotes && (owned || !existing.notes.trim()) ? trimmedNotes : existing.notes;

    await this.db.run(
      `UPDATE customers
       SET name = ?, phone = ?, phone_normalized = ?, name_normalized = ?, address = ?,
           notes = ?, conversation_id = COALESCE(conversation_id, ?), updated_at = ?
       WHERE id = ?`,
      [
        nextName,
        nextPhone,
        nextPhoneNormalized,
        normalizeCustomerName(nextName),
        nextAddress,
        nextNotes,
        conversationId,
        Date.now(),
        existing.id,
      ],
    );

    return {
      customer: (await this.getById(existing.id)) ?? existing,
      created: false,
      updated: true,
    };
  }

  /**
   * Registra una compra: crea el cliente si no existe o actualiza sus contadores.
   * Se llama automáticamente desde `crearPedido`.
   *
   * Nunca busca por nombre: solo por teléfono. Si el teléfono pertenece a un cliente
   * vinculado a otra conversación, no se modifican sus datos (el pedido se guarda igual).
   */
  async recordPurchase(input: {
    name?: string | null;
    phone?: string | null;
    address?: string | null;
    amount: number;
    conversationId?: string | null;
  }): Promise<CustomerContactResult | null> {
    const name = String(input.name ?? "").trim();
    const phone = String(input.phone ?? "").trim();
    if (!name && !phone) return null;

    await this.ensureTable();
    const phoneNormalized = normalizeCustomerPhone(phone);
    let existing = phoneNormalized ? await this.findByPhone(phone) : null;
    if (!existing) {
      // Sin coincidencia por teléfono, se busca por la conversación actual (nunca por nombre)
      // para no duplicar al mismo cliente cuando aún no ha compartido su número.
      existing = await this.findByConversationId(input.conversationId ?? null);
    }
    const now = Date.now();
    const amount = Math.max(0, Math.round(Number(input.amount) || 0));

    if (existing && !this.canWriteCustomer(existing, input.conversationId)) {
      return { customer: existing, created: false, updated: false };
    }

    const owned = Boolean(
      existing && this.isOwnedByConversation(existing, input.conversationId),
    );

    if (!existing) {
      const customer = await this.create({
        name: name || phone || "Cliente",
        phone,
        address: input.address ?? "",
        status: "nuevo",
      });
      await this.db.run(
        `UPDATE customers
         SET orders_count = 1, total_spent = ?, last_order_at = ?, conversation_id = ?
         WHERE id = ?`,
        [amount, now, input.conversationId ?? null, customer.id],
      );
      return {
        customer: (await this.getById(customer.id)) ?? customer,
        created: true,
        updated: true,
      };
    }

    const nextOrders = (existing.orders_count ?? 0) + 1;
    const currentName = existing.name.trim();
    const currentNameNorm = normalizeCustomerName(currentName);
    const existingPhoneNorm = normalizeCustomerPhone(existing.phone ?? "") ?? "";
    const isPlaceholderName =
      !currentName ||
      currentNameNorm === "cliente" ||
      (existingPhoneNorm.length > 0 && currentName.replace(/\D/g, "") === existingPhoneNorm);
    const nextName = name && (owned || isPlaceholderName) ? name : existing.name;
    let nextPhone = existing.phone;
    let nextPhoneNormalized = normalizeCustomerPhone(nextPhone);
    if (!nextPhoneNormalized && phoneNormalized) {
      const duplicate = await this.findByPhone(phone);
      if (!duplicate || duplicate.id === existing.id) {
        nextPhone = phone;
        nextPhoneNormalized = phoneNormalized;
      }
    }
    const trimmedAddress = String(input.address ?? "").trim();
    const nextAddress =
      trimmedAddress && (owned || !existing.address.trim()) ? trimmedAddress : existing.address;

    await this.db.run(
      `UPDATE customers
       SET name = ?, phone = ?, phone_normalized = ?, name_normalized = ?, address = ?,
           status = ?, orders_count = ?, total_spent = ?, last_order_at = ?,
           conversation_id = COALESCE(conversation_id, ?), updated_at = ?
       WHERE id = ?`,
      [
        nextName,
        nextPhone,
        nextPhoneNormalized,
        normalizeCustomerName(nextName),
        nextAddress,
        nextOrders >= 2 ? "antiguo" : existing.status,
        nextOrders,
        (existing.total_spent ?? 0) + amount,
        now,
        input.conversationId ?? null,
        now,
        existing.id,
      ],
    );

    return {
      customer: (await this.getById(existing.id)) ?? existing,
      created: false,
      updated: true,
    };
  }

  async bulkImport(
    items: CustomerInput[],
    mode: "replace" | "upsert",
  ): Promise<{ inserted: number; updated: number; skipped: number }> {
    await this.ensureTable();
    const now = Date.now();
    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    if (mode === "replace") {
      await this.db.run("DELETE FROM customers");
      const deduped = dedupeCustomerInputs(items);
      skipped = items.length - deduped.length;
      const stmts = deduped.map((item) => {
        inserted++;
        return {
          sql: `INSERT INTO customers
                (id, name, phone, phone_normalized, name_normalized, address, status, notes,
                 conversation_id, orders_count, total_spent, last_order_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, ?, ?)`,
          params: [
            crypto.randomUUID(),
            item.name.trim(),
            String(item.phone ?? "").trim(),
            normalizeCustomerPhone(item.phone ?? ""),
            normalizeCustomerName(item.name),
            String(item.address ?? "").trim(),
            item.status ?? "nuevo",
            String(item.notes ?? "").trim(),
            now,
            now,
          ],
        };
      });
      for (let i = 0; i < stmts.length; i += 50) {
        await this.db.batch(stmts.slice(i, i + 50));
      }
      return { inserted, updated, skipped };
    }

    const existing = await this.listAll();
    const byPhone = new Map<string, CustomerRow>();
    const byName = new Map<string, CustomerRow>();
    for (const row of existing) {
      if (row.phone_normalized) byPhone.set(row.phone_normalized, row);
      byName.set(row.name_normalized, row);
    }

    const deduped = dedupeCustomerInputs(items);
    skipped = items.length - deduped.length;
    const stmts: { sql: string; params: unknown[] }[] = [];

    for (const item of deduped) {
      const phoneNormalized = normalizeCustomerPhone(item.phone ?? "");
      const nameNormalized = normalizeCustomerName(item.name);
      const match =
        (phoneNormalized ? byPhone.get(phoneNormalized) : undefined) ?? byName.get(nameNormalized);

      if (match) {
        updated++;
        stmts.push({
          sql: `UPDATE customers
                SET name = ?, phone = ?, phone_normalized = ?, name_normalized = ?, address = ?,
                    status = ?, notes = ?, updated_at = ?
                WHERE id = ?`,
          params: [
            item.name.trim(),
            item.phone?.trim() || match.phone,
            phoneNormalized ?? match.phone_normalized,
            nameNormalized,
            item.address !== undefined ? String(item.address).trim() : match.address,
            item.status ?? match.status,
            item.notes !== undefined ? String(item.notes).trim() : match.notes,
            now,
            match.id,
          ],
        });
      } else {
        inserted++;
        stmts.push({
          sql: `INSERT INTO customers
                (id, name, phone, phone_normalized, name_normalized, address, status, notes,
                 conversation_id, orders_count, total_spent, last_order_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, ?, ?)`,
          params: [
            crypto.randomUUID(),
            item.name.trim(),
            String(item.phone ?? "").trim(),
            phoneNormalized,
            nameNormalized,
            String(item.address ?? "").trim(),
            item.status ?? "nuevo",
            String(item.notes ?? "").trim(),
            now,
            now,
          ],
        });
      }
    }

    for (let i = 0; i < stmts.length; i += 50) {
      await this.db.batch(stmts.slice(i, i + 50));
    }
    return { inserted, updated, skipped };
  }
}
