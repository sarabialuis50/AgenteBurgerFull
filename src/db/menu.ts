import { Db } from "./client";

export interface MenuItemRow {
  id: string;
  category: string;
  name: string;
  description: string;
  price: number;
  available: number; // 1 | 0
  notes: string;
  sort: number;
  updated_at: number;
}

export interface MenuItemInput {
  category: string;
  name: string;
  description?: string;
  price: number;
  available?: boolean;
  notes?: string;
  sort?: number;
}

export interface ImportValidationResult {
  valid: MenuItemInput[];
  errors: { row: number; message: string }[];
}

const MENU_CACHE_TTL_MS = 60_000;
let availableCache: { items: MenuItemRow[]; expiresAt: number } | null = null;

export function invalidateMenuCache(): void {
  availableCache = null;
}

function normalizeNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function parseBoolFlexible(val: unknown, defaultValue = true): boolean | null {
  if (val === undefined || val === null || String(val).trim() === "") return defaultValue;
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = normalizeNameKey(String(val));
  if (["true", "1", "si", "yes", "disponible", "activo"].includes(s)) return true;
  if (["false", "0", "no", "agotado", "inactivo"].includes(s)) return false;
  return null;
}

export function validateMenuImportRows(
  rows: Record<string, unknown>[],
): ImportValidationResult {
  const valid: MenuItemInput[] = [];
  const errors: { row: number; message: string }[] = [];

  rows.forEach((raw, idx) => {
    const rowNum = idx + 2; // fila 1 suele ser encabezado
    const normalized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      normalized[normalizeNameKey(k)] = v;
    }

    const name = String(normalized.producto ?? normalized.name ?? normalized.nombre ?? "").trim();
    const category = String(normalized.categoria ?? normalized.category ?? "General").trim() || "General";
    const description = String(normalized.descripcion ?? normalized.description ?? "").trim();
    const notes = String(normalized.notas ?? normalized.notes ?? "").trim();

    if (!name) {
      errors.push({ row: rowNum, message: "El nombre del producto es obligatorio" });
      return;
    }

    const rawPrice = normalized.precio ?? normalized.price;
    let finalPrice = NaN;
    if (typeof rawPrice === "number") {
      finalPrice = Math.round(rawPrice);
    } else if (rawPrice !== undefined && rawPrice !== null) {
      const cleaned = String(rawPrice).replace(/[$€£,\s]/g, "").trim();
      if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
        finalPrice = Math.round(Number(cleaned));
      }
    }

    if (!Number.isFinite(finalPrice) || finalPrice < 0) {
      errors.push({ row: rowNum, message: `Precio inválido para "${name}"` });
      return;
    }

    const availParsed = parseBoolFlexible(normalized.disponible ?? normalized.available, true);
    if (availParsed === null) {
      errors.push({ row: rowNum, message: `Valor de disponibilidad inválido para "${name}" (usa TRUE/FALSE o Sí/No)` });
      return;
    }

    valid.push({
      category,
      name,
      description,
      price: finalPrice,
      available: availParsed,
      notes,
      sort: idx + 1,
    });
  });

  return { valid, errors };
}

export class MenuRepo {
  constructor(private readonly db: Db) {}

  async listAll(): Promise<MenuItemRow[]> {
    return this.db.all<MenuItemRow>(
      "SELECT * FROM menu_items ORDER BY category ASC, sort ASC, name ASC",
    );
  }

  /** Devuelve únicamente productos disponibles (available = 1), con caché de 60s. */
  async listAvailableCached(bypassCache = false): Promise<MenuItemRow[]> {
    const now = Date.now();
    if (!bypassCache && availableCache && availableCache.expiresAt > now) {
      return availableCache.items;
    }
    const items = await this.db.all<MenuItemRow>(
      "SELECT * FROM menu_items WHERE available = 1 ORDER BY category ASC, sort ASC, name ASC",
    );
    availableCache = { items, expiresAt: now + MENU_CACHE_TTL_MS };
    return items;
  }

  async searchAvailable(opts?: {
    categoria?: string;
    busqueda?: string;
    bypassCache?: boolean;
  }): Promise<MenuItemRow[]> {
    const items = await this.listAvailableCached(opts?.bypassCache ?? false);
    const catNorm = opts?.categoria ? normalizeNameKey(opts.categoria) : "";
    const qNorm = opts?.busqueda ? normalizeNameKey(opts.busqueda) : "";

    return items.filter((item) => {
      if (catNorm && !normalizeNameKey(item.category).includes(catNorm)) return false;
      if (qNorm) {
        const hay = `${normalizeNameKey(item.name)} ${normalizeNameKey(item.description)} ${normalizeNameKey(item.notes)}`;
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }

  async getById(id: string): Promise<MenuItemRow | null> {
    return this.db.first<MenuItemRow>("SELECT * FROM menu_items WHERE id = ?", [id]);
  }

  async create(input: MenuItemInput): Promise<MenuItemRow> {
    const id = crypto.randomUUID();
    const now = Date.now();
    const row: MenuItemRow = {
      id,
      category: input.category.trim() || "General",
      name: input.name.trim(),
      description: (input.description ?? "").trim(),
      price: Math.max(0, Math.round(input.price)),
      available: input.available === false ? 0 : 1,
      notes: (input.notes ?? "").trim(),
      sort: input.sort ?? 0,
      updated_at: now,
    };
    await this.db.run(
      `INSERT INTO menu_items (id, category, name, description, price, available, notes, sort, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.category, row.name, row.description, row.price, row.available, row.notes, row.sort, row.updated_at],
    );
    invalidateMenuCache();
    return row;
  }

  async update(id: string, input: Partial<MenuItemInput>): Promise<void> {
    const current = await this.getById(id);
    if (!current) return;
    await this.db.run(
      `UPDATE menu_items
       SET category = ?, name = ?, description = ?, price = ?, available = ?, notes = ?, sort = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.category !== undefined ? input.category.trim() : current.category,
        input.name !== undefined ? input.name.trim() : current.name,
        input.description !== undefined ? input.description.trim() : current.description,
        input.price !== undefined ? Math.max(0, Math.round(input.price)) : current.price,
        input.available !== undefined ? (input.available ? 1 : 0) : current.available,
        input.notes !== undefined ? input.notes.trim() : current.notes,
        input.sort !== undefined ? input.sort : current.sort,
        Date.now(),
        id,
      ],
    );
    invalidateMenuCache();
  }

  async toggleAvailable(id: string): Promise<number> {
    const current = await this.getById(id);
    if (!current) throw new Error("Producto no encontrado");
    const next = current.available === 1 ? 0 : 1;
    await this.db.run(
      "UPDATE menu_items SET available = ?, updated_at = ? WHERE id = ?",
      [next, Date.now(), id],
    );
    invalidateMenuCache();
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.db.run("DELETE FROM menu_items WHERE id = ?", [id]);
    invalidateMenuCache();
  }

  async bulkImport(
    items: MenuItemInput[],
    mode: "replace" | "upsert",
  ): Promise<{ inserted: number; updated: number }> {
    const now = Date.now();
    let inserted = 0;
    let updated = 0;

    if (mode === "replace") {
      await this.db.run("DELETE FROM menu_items");
      const stmts = items.map((item, idx) => {
        inserted++;
        return {
          sql: `INSERT INTO menu_items (id, category, name, description, price, available, notes, sort, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            crypto.randomUUID(),
            item.category.trim() || "General",
            item.name.trim(),
            (item.description ?? "").trim(),
            Math.max(0, Math.round(item.price)),
            item.available === false ? 0 : 1,
            (item.notes ?? "").trim(),
            item.sort ?? idx + 1,
            now,
          ],
        };
      });
      // D1 batch en bloques de 50 para evitar límites por lote
      for (let i = 0; i < stmts.length; i += 50) {
        await this.db.batch(stmts.slice(i, i + 50));
      }
      invalidateMenuCache();
      return { inserted, updated };
    }

    const existing = await this.listAll();
    const byNormName = new Map<string, MenuItemRow>();
    for (const row of existing) {
      byNormName.set(normalizeNameKey(row.name), row);
    }

    const stmts: { sql: string; params: unknown[] }[] = [];
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const key = normalizeNameKey(item.name);
      const match = byNormName.get(key);
      if (match) {
        updated++;
        stmts.push({
          sql: `UPDATE menu_items
                SET category = ?, name = ?, description = ?, price = ?, available = ?, notes = ?, sort = ?, updated_at = ?
                WHERE id = ?`,
          params: [
            item.category.trim() || "General",
            item.name.trim(),
            (item.description ?? "").trim(),
            Math.max(0, Math.round(item.price)),
            item.available === false ? 0 : 1,
            (item.notes ?? "").trim(),
            item.sort ?? match.sort,
            now,
            match.id,
          ],
        });
      } else {
        inserted++;
        stmts.push({
          sql: `INSERT INTO menu_items (id, category, name, description, price, available, notes, sort, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            crypto.randomUUID(),
            item.category.trim() || "General",
            item.name.trim(),
            (item.description ?? "").trim(),
            Math.max(0, Math.round(item.price)),
            item.available === false ? 0 : 1,
            (item.notes ?? "").trim(),
            item.sort ?? idx + 1,
            now,
          ],
        });
      }
    }

    for (let i = 0; i < stmts.length; i += 50) {
      await this.db.batch(stmts.slice(i, i + 50));
    }
    invalidateMenuCache();
    return { inserted, updated };
  }
}
