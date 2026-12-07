import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { ConversationsRepo } from "../db/conversations";
import { TicketsRepo } from "../db/tickets";
import { loadRestaurantConfig } from "../config";
import { notifyOwner } from "../notifications/owner";

export async function triggerHandoff(
  env: Env,
  conversationId: string,
  reason: string,
  summary?: string,
): Promise<{ ticketId: string; pausedMinutes: number }> {
  const db = new Db(env.DB);
  const cfg = await loadRestaurantConfig(env);
  const tickets = new TicketsRepo(db);
  const convs = new ConversationsRepo(db);

  const ticketId = await tickets.create({
    conversationId,
    reason,
    summary,
  });
  await convs.pause(conversationId, cfg.takeoverMinutes, ticketId);

  const conv = await convs.getById(conversationId);
  const panelUrl = env.DASHBOARD_BASE_URL?.trim()
    ? `\nPanel: ${env.DASHBOARD_BASE_URL.trim().replace(/\/$/, "")}/admin/conversations?id=${encodeURIComponent(conversationId)}`
    : "";
  await notifyOwner(
    env,
    `Atención humana requerida · ${cfg.restaurantName}`,
    `Canal: ${conv?.channel ?? "?"}\nCliente: ${conv?.display_name || conv?.channel_user_id || conversationId}\nMotivo: ${reason}${summary ? `\nResumen: ${summary}` : ""}\nTicket: ${ticketId}${panelUrl}`,
    { cfg },
  );

  return { ticketId, pausedMinutes: cfg.takeoverMinutes };
}

export function handoffHumanoTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:
      "Transfiere la conversación a un humano del restaurante. Crea un ticket, pausa el bot y avisa al encargado.",
    inputSchema: z.object({
      motivo: z.string().min(2).describe("Motivo de la transferencia"),
      resumen: z.string().optional().describe("Breve resumen de lo que necesita el cliente"),
    }),
    execute: async ({ motivo, resumen }) => {
      const convId = getConversationId();
      if (!convId) {
        return { ok: false, error: "Conversación no identificada" };
      }
      const res = await triggerHandoff(env, convId, motivo, resumen);
      return {
        ok: true,
        ticketId: res.ticketId,
        pausadoMinutos: res.pausedMinutes,
        mensaje: "Ticket creado. Un humano del restaurante continuará la atención.",
      };
    },
  });
}
