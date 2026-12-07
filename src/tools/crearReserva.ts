import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { ReservationsRepo } from "../db/reservations";
import { TablesRepo, type RestaurantTableRow } from "../db/tables";
import { loadRestaurantConfig } from "../config";
import { getNowInTimezone, isTimeInsideDay } from "./consultarHorario";
import { notifyOwner } from "../notifications/owner";

const WEEKDAY_FROM_UTC = [
  "domingo",
  "lunes",
  "martes",
  "miercoles",
  "jueves",
  "viernes",
  "sabado",
];

function dayKeyForIsoDate(dateIso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return null;
  return WEEKDAY_FROM_UTC[d.getUTCDay()];
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function createValidatedReservation(
  env: Env,
  input: {
    conversationId?: string | null;
    nombre: string;
    telefono?: string;
    fecha: string;
    hora: string;
    personas: number;
    zona?: string;
    mesa?: string;
    notas?: string;
  },
) {
  const cfg = await loadRestaurantConfig(env);
  const now = getNowInTimezone(cfg.timezone);
  const fecha = input.fecha.trim();
  const hora = input.hora.trim();

  const dayKey = dayKeyForIsoDate(fecha);
  if (!dayKey) {
    return { ok: false, error: "Formato de fecha inválido. Usa YYYY-MM-DD (ej. 2026-12-20)." };
  }
  if (!/^\d{2}:\d{2}$/.test(hora)) {
    return { ok: false, error: "Formato de hora inválido. Usa HH:MM en 24 horas (ej. 19:30)." };
  }
  if (fecha < now.dateIso || (fecha === now.dateIso && hora <= now.timeHm)) {
    return { ok: false, error: "La fecha y hora de la reserva deben ser futuras." };
  }

  const slotCheck = isTimeInsideDay(hora, cfg.schedule, dayKey);
  if (!slotCheck.open) {
    return {
      ok: false,
      error: `Fuera de horario: ${slotCheck.reason}`,
    };
  }

  const db = new Db(env.DB);
  const repo = new ReservationsRepo(db);
  const tablesRepo = new TablesRepo(db);
  const allTables = await tablesRepo.listAll();

  let assignedTable: RestaurantTableRow | null = null;

  if (allTables.length > 0) {
    const freeTables = await tablesRepo.findAvailableForSlot({
      date: fecha,
      time: hora,
      partySize: input.personas,
      zone: input.zona,
    });

    if (input.mesa?.trim()) {
      const requested = norm(input.mesa);
      const match = freeTables.find(
        (t) => t.id === input.mesa!.trim() || norm(t.name) === requested,
      );
      if (!match) {
        const alternatives = freeTables.slice(0, 4).map((t) => `${t.name} (${t.zone}, ${t.capacity} pers.)`);
        return {
          ok: false,
          error:
            alternatives.length > 0
              ? `La mesa "${input.mesa}" no está disponible para ${input.personas} personas en esa fecha y hora. Mesas disponibles: ${alternatives.join(", ")}.`
              : `La mesa "${input.mesa}" no está disponible y no hay otras mesas libres para ${input.personas} personas en esa franja.`,
        };
      }
      assignedTable = match;
    } else {
      if (freeTables.length === 0) {
        return {
          ok: false,
          error: `No hay mesas desocupadas con capacidad para ${input.personas} personas el ${fecha} a las ${hora}.`,
        };
      }
      assignedTable = freeTables[0];
    }
  } else {
    const usedSeats = await repo.reservedSeatsForSlot(fecha, hora);
    if (usedSeats + input.personas > cfg.maxPartyPerSlot) {
      const remaining = Math.max(0, cfg.maxPartyPerSlot - usedSeats);
      return {
        ok: false,
        error: `No hay cupo suficiente para ${input.personas} personas a las ${hora} del ${fecha} (cupos restantes en esa franja: ${remaining}).`,
      };
    }
  }

  const id = await repo.create({
    conversationId: input.conversationId ?? null,
    tableId: assignedTable?.id ?? null,
    tableName: assignedTable ? `${assignedTable.name} (${assignedTable.zone})` : null,
    name: input.nombre,
    phone: input.telefono,
    date: fecha,
    time: hora,
    partySize: input.personas,
    notes: input.notas,
  });

  const tableLabel = assignedTable
    ? `${assignedTable.name} (${assignedTable.zone}, cap. ${assignedTable.capacity})`
    : "Sin mesa específica";

  await notifyOwner(
    env,
    `Nueva reserva · ${cfg.restaurantName}`,
    `Cliente: ${input.nombre}\nPersonas: ${input.personas}\nFecha: ${fecha} ${hora}\nMesa: ${tableLabel}${input.telefono ? `\nTel: ${input.telefono}` : ""}${input.notas ? `\nNotas: ${input.notas}` : ""}`,
  );

  return {
    ok: true,
    reservaId: id,
    estado: "pendiente",
    mesaAsignada: assignedTable
      ? { id: assignedTable.id, nombre: assignedTable.name, zona: assignedTable.zone, capacidad: assignedTable.capacity }
      : undefined,
    resumen: {
      nombre: input.nombre,
      fecha,
      hora,
      personas: input.personas,
      mesa: assignedTable ? `${assignedTable.name} (${assignedTable.zone})` : undefined,
    },
    mensaje: assignedTable
      ? `Reserva registrada exitosamente en ${assignedTable.name} (${assignedTable.zone}).`
      : "Reserva registrada exitosamente.",
  };
}

export function crearReservaTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Registra una reserva de mesa validando fecha futura, horario de atención y asignando una mesa disponible/desocupada según la capacidad requerida.",
    inputSchema: z.object({
      nombre: z.string().min(2).describe("Nombre completo del cliente"),
      telefono: z.string().optional().describe("Teléfono de contacto"),
      fecha: z.string().describe("Fecha en formato YYYY-MM-DD"),
      hora: z.string().describe("Hora en formato HH:MM (24h, ej. 19:30)"),
      personas: z.number().int().min(1).max(30).describe("Cantidad de comensales"),
      zona: z.string().optional().describe("Zona preferida (ej. Salón, Terraza, VIP)"),
      mesa: z.string().optional().describe("Nombre o ID de mesa específica si el cliente pidió una"),
      notas: z.string().optional().describe("Peticiones especiales"),
    }),
    execute: async (args) =>
      createValidatedReservation(env, {
        conversationId: getConversationId(),
        ...args,
      }),
  });
}
