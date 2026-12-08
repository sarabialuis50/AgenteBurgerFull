import { Db } from "./client";

export interface ReservationRow {
  id: string;
  conversation_id: string | null;
  table_id: string | null;
  table_name: string | null;
  name: string;
  phone: string | null;
  date: string;
  time: string;
  party_size: number;
  status: string;
  notes: string | null;
  created_at: number;
}

export const RESERVATION_STATUSES = [
  "pendiente",
  "confirmada",
  "cancelada",
  "completada",
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export function isValidReservationStatus(status: string): status is ReservationStatus {
  return (RESERVATION_STATUSES as readonly string[]).includes(status);
}

export class ReservationsRepo {
  constructor(private readonly db: Db) {}

  async create(input: {
    conversationId?: string | null;
    tableId?: string | null;
    tableName?: string | null;
    name: string;
    phone?: string | null;
    date: string;
    time: string;
    partySize: number;
    notes?: string | null;
  }): Promise<string> {
    const id = crypto.randomUUID();
    await this.db.run(
      `INSERT INTO reservations (id, conversation_id, table_id, table_name, name, phone, date, time, party_size, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)`,
      [
        id,
        input.conversationId ?? null,
        input.tableId ?? null,
        input.tableName ?? null,
        input.name.trim(),
        input.phone?.trim() || null,
        input.date.trim(),
        input.time.trim(),
        input.partySize,
        input.notes?.trim() || null,
        Date.now(),
      ],
    );
    return id;
  }

  async getById(id: string): Promise<ReservationRow | null> {
    return this.db.first<ReservationRow>("SELECT * FROM reservations WHERE id = ?", [id]);
  }

  async bookedTableIdsForSlot(date: string, time: string): Promise<string[]> {
    const rows = await this.db.all<{ table_id: string | null }>(
      `SELECT table_id FROM reservations
       WHERE date = ? AND time = ? AND table_id IS NOT NULL AND status IN ('pendiente', 'confirmada')`,
      [date, time],
    );
    return rows.map((r) => r.table_id).filter((id): id is string => Boolean(id));
  }

  async reservedSeatsForSlot(date: string, time: string): Promise<number> {
    const row = await this.db.first<{ seats: number | null }>(
      `SELECT SUM(party_size) as seats FROM reservations
       WHERE date = ? AND time = ? AND status IN ('pendiente', 'confirmada')`,
      [date, time],
    );
    return row?.seats ?? 0;
  }

  async updateStatus(id: string, status: string): Promise<void> {
    if (!isValidReservationStatus(status)) {
      throw new Error(`Estado de reserva inválido: ${status}`);
    }
    const res = await this.db.run(
      "UPDATE reservations SET status = ? WHERE id = ?",
      [status, id],
    );
    if ((res.meta?.changes ?? 0) === 0) {
      throw new Error("Reserva no encontrada");
    }
  }

  async listRecent(limit = 100, status?: string): Promise<ReservationRow[]> {
    if (status && status !== "all") {
      return this.db.all<ReservationRow>(
        "SELECT * FROM reservations WHERE status = ? ORDER BY date DESC, time DESC, created_at DESC LIMIT ?",
        [status, limit],
      );
    }
    return this.db.all<ReservationRow>(
      "SELECT * FROM reservations ORDER BY date DESC, time DESC, created_at DESC LIMIT ?",
      [limit],
    );
  }
}
