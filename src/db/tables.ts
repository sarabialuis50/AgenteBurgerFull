import { Db } from "./client";

export type TableStatus = "disponible" | "ocupada" | "reservada" | "inactiva";

export interface RestaurantTableRow {
  id: string;
  name: string;
  zone: string;
  capacity: number;
  status: TableStatus;
  notes: string;
  sort: number;
  updated_at: number;
}

export interface TableInput {
  name: string;
  zone?: string;
  capacity: number;
  status?: TableStatus;
  notes?: string;
  sort?: number;
}

function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export class TablesRepo {
  constructor(private readonly db: Db) {}

  async listAll(): Promise<RestaurantTableRow[]> {
    return this.db.all<RestaurantTableRow>(
      "SELECT * FROM restaurant_tables ORDER BY zone ASC, sort ASC, name ASC",
    );
  }

  async getById(id: string): Promise<RestaurantTableRow | null> {
    return this.db.first<RestaurantTableRow>(
      "SELECT * FROM restaurant_tables WHERE id = ?",
      [id],
    );
  }

  async create(input: TableInput): Promise<RestaurantTableRow> {
    const id = crypto.randomUUID();
    const now = Date.now();
    const row: RestaurantTableRow = {
      id,
      name: input.name.trim(),
      zone: (input.zone ?? "Salón").trim() || "Salón",
      capacity: Math.max(1, Math.round(input.capacity)),
      status: input.status ?? "disponible",
      notes: (input.notes ?? "").trim(),
      sort: input.sort ?? 0,
      updated_at: now,
    };
    await this.db.run(
      `INSERT INTO restaurant_tables (id, name, zone, capacity, status, notes, sort, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.name, row.zone, row.capacity, row.status, row.notes, row.sort, row.updated_at],
    );
    return row;
  }

  async update(id: string, input: Partial<TableInput>): Promise<void> {
    const current = await this.getById(id);
    if (!current) return;
    await this.db.run(
      `UPDATE restaurant_tables
       SET name = ?, zone = ?, capacity = ?, status = ?, notes = ?, sort = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.name !== undefined ? input.name.trim() : current.name,
        input.zone !== undefined ? (input.zone.trim() || "Salón") : current.zone,
        input.capacity !== undefined ? Math.max(1, Math.round(input.capacity)) : current.capacity,
        input.status !== undefined ? input.status : current.status,
        input.notes !== undefined ? input.notes.trim() : current.notes,
        input.sort !== undefined ? input.sort : current.sort,
        Date.now(),
        id,
      ],
    );
  }

  async setStatus(id: string, status: TableStatus): Promise<void> {
    await this.db.run(
      "UPDATE restaurant_tables SET status = ?, updated_at = ? WHERE id = ?",
      [status, Date.now(), id],
    );
  }

  async toggleOccupied(id: string): Promise<TableStatus> {
    const current = await this.getById(id);
    if (!current) throw new Error("Mesa no encontrada");
    const next: TableStatus = current.status === "disponible" ? "ocupada" : "disponible";
    await this.setStatus(id, next);
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.db.run("DELETE FROM restaurant_tables WHERE id = ?", [id]);
  }

  /**
   * Devuelve mesas con estado `disponible`, excluyendo las ya reservadas en esa fecha/hora,
   * filtradas por capacidad mínima y ordenadas por mejor ajuste (capacity ASC).
   */
  async findAvailableForSlot(opts?: {
    date?: string;
    time?: string;
    partySize?: number;
    zone?: string;
  }): Promise<RestaurantTableRow[]> {
    const tables = await this.db.all<RestaurantTableRow>(
      "SELECT * FROM restaurant_tables WHERE status = 'disponible' ORDER BY capacity ASC, sort ASC, name ASC",
    );

    let bookedIds = new Set<string>();
    if (opts?.date && opts?.time) {
      const bookedRows = await this.db.all<{ table_id: string | null }>(
        `SELECT table_id FROM reservations
         WHERE date = ? AND time = ? AND table_id IS NOT NULL AND status IN ('pendiente', 'confirmada')`,
        [opts.date.trim(), opts.time.trim()],
      );
      bookedIds = new Set(
        bookedRows.map((r) => r.table_id).filter((id): id is string => Boolean(id)),
      );
    }

    const partySize = opts?.partySize ?? 1;
    const free = tables.filter((t) => !bookedIds.has(t.id) && t.capacity >= partySize);

    if (opts?.zone?.trim()) {
      const zNorm = normalize(opts.zone);
      const inZone = free.filter((t) => normalize(t.zone).includes(zNorm));
      if (inZone.length > 0) return inZone;
    }

    return free;
  }
}
