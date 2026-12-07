import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { loadRestaurantConfig } from "../config";
import type { WeeklySchedule } from "../db/settings";

const WEEKDAY_MAP: Record<string, string> = {
  mon: "lunes",
  tue: "martes",
  wed: "miercoles",
  thu: "jueves",
  fri: "viernes",
  sat: "sabado",
  sun: "domingo",
};

export function getNowInTimezone(timezone: string, nowDate = new Date()): {
  dayKey: string;
  dateIso: string;
  timeHm: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(nowDate);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const wd = get("weekday").toLowerCase().slice(0, 3);
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    dayKey: WEEKDAY_MAP[wd] ?? "lunes",
    dateIso: `${get("year")}-${get("month")}-${get("day")}`,
    timeHm: `${hour}:${get("minute")}`,
  };
}

export function isTimeInsideDay(
  timeHm: string,
  schedule: WeeklySchedule,
  dayKey: string,
): { open: boolean; reason?: string; daySchedule?: { open: string; close: string } } {
  const day = schedule[dayKey];
  if (!day || day.closed) {
    return { open: false, reason: `Cerrado los ${dayKey}.` };
  }
  if (timeHm < day.open || timeHm > day.close) {
    return {
      open: false,
      reason: `El horario de ${dayKey} es de ${day.open} a ${day.close}.`,
      daySchedule: { open: day.open, close: day.close },
    };
  }
  return { open: true, daySchedule: { open: day.open, close: day.close } };
}

export function consultarHorarioTool(env: Env) {
  return tool({
    description:
      "Consulta el horario de atención de hoy, si el restaurante está abierto ahora, las sedes, direcciones y teléfonos.",
    inputSchema: z.object({}),
    execute: async () => {
      const cfg = await loadRestaurantConfig(env);
      const now = getNowInTimezone(cfg.timezone);
      const status = isTimeInsideDay(now.timeHm, cfg.schedule, now.dayKey);
      const todaySchedule = cfg.schedule[now.dayKey];

      return {
        restaurante: cfg.restaurantName,
        zonaHoraria: cfg.timezone,
        fechaHoy: now.dateIso,
        dia: now.dayKey,
        horaActual: now.timeHm,
        abiertoAhora: status.open,
        horarioHoy: todaySchedule?.closed
          ? "Cerrado hoy"
          : `${todaySchedule?.open ?? "?"} - ${todaySchedule?.close ?? "?"}`,
        horarioSemanal: cfg.schedule,
        sedes: cfg.branches,
        telefonoPrincipal: cfg.phone,
        direccionPrincipal: cfg.address,
        sugerencia: status.open
          ? "Estamos atendiendo en este momento."
          : "En este momento estamos cerrados; puedes ofrecer al cliente dejar una reserva para cuando abramos.",
      };
    },
  });
}
