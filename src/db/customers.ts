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

  private async findExisting(input: { name?: string; phone?: string }): Promise<CustomerRow | null> {
    if (input.phone) {
      const byPhone = await this.findByPhone(input.phone);
      if (byPhone) return byPhone;
    }
    if (input.name) return this.findByName(input.name);
    return null;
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
        throw new Error(`Ya existe un cliente con el teléfono ${existing.phone || phone}.`);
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
        throw new Error(`Ya existe un cliente con el teléfono ${duplicate.phone || phone}.`);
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
   * Registra o actualiza un contacto sin compra (usado por el agente cuando el cliente
   * comparte nombre, teléfono o dirección). Nunca duplica por teléfono o nombre.
   */
  async registerContact(
    input: CustomerInput & { conversationId?: string | null },
  ): Promise<{ customer: CustomerRow; created: boolean }> {
    await this.ensureTable();
    const existing = await this.findExisting({ name: input.name, phone: input.phone });

    if (!existing) {
      const customer = await this.create(input);
      if (input.conversationId) {
        await this.db.run("UPDATE customers SET conversation_id = ? WHERE id = ?", [
          input.conversationId,
          customer.id,
        ]);
        customer.conversation_id = input.conversationId;
      }
      return { customer, created: true };
    }

    const nextName = input.name?.trim() || existing.name;
    const nextPhone = input.phone?.trim() || existing.phone;
    const nextAddress = input.address?.trim() || existing.address;
    const nextNotes = input.notes?.trim() || existing.notes;

    await this.db.run(
      `UPDATE customers
       SET name = ?, phone = ?, phone_normalized = ?, name_normalized = ?, address = ?,
           notes = ?, conversation_id = COALESCE(conversation_id, ?), updated_at = ?
       WHERE id = ?`,
      [
        nextName,
        nextPhone,
        normalizeCustomerPhone(nextPhone),
        normalizeCustomerName(nextName),
        nextAddress,
        nextNotes,
        input.conversationId ?? null,
        Date.now(),
        existing.id,
      ],
    );

    return { customer: (await this.getById(existing.id)) ?? existing, created: false };
  }

  /**
   * Registra una compra: crea el cliente si no existe o actualiza sus contadores.
   * Se llama automáticamente desde `crearPedido`.
   */
  async recordPurchase(input: {
    name?: string | null;
    phone?: string | null;
    address?: string | null;
    amount: number;
    conversationId?: string | null;
  }): Promise<{ customer: CustomerRow; created: boolean } | null> {
    const name = String(input.name ?? "").trim();
    const phone = String(input.phone ?? "").trim();
    if (!name && !phone) return null;

    await this.ensureTable();
    const existing = await this.findExisting({ name, phone });
    const now = Date.now();
    const amount = Math.max(0, Math.round(Number(input.amount) || 0));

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
      return { customer: (await this.getById(customer.id)) ?? customer, created: true };
    }

    const nextOrders = (existing.orders_count ?? 0) + 1;
    const currentName = existing.name.trim();
    const currentNameNorm = normalizeCustomerName(currentName);
    const existingPhoneNorm = normalizeCustomerPhone(existing.phone ?? "") ?? "";
    const isPlaceholderName =
      !currentName ||
      currentNameNorm === "cliente" ||
      (existingPhoneNorm.length > 0 && currentName.replace(/\D/g, "") === existingPhoneNorm);
    const nextName = name && isPlaceholderName ? name : existing.name;
    const nextPhone = phone || existing.phone;
    const nextAddress = input.address?.trim() || existing.address;

    await this.db.run(
      `UPDATE customers
       SET name = ?, phone = ?, phone_normalized = ?, name_normalized = ?, address = ?,
           status = ?, orders_count = ?, total_spent = ?, last_order_at = ?,
           conversation_id = COALESCE(conversation_id, ?), updated_at = ?
       WHERE id = ?`,
      [
        nextName,
        nextPhone,
        normalizeCustomerPhone(nextPhone),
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

    return { customer: (await this.getById(existing.id)) ?? existing, created: false };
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
