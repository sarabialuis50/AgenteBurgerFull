import type { Env } from "../env";
import { loadRestaurantConfig } from "../config";
import { Db } from "../db/client";
import { MessagesRepo } from "../db/messages";
import { purgeExpiredDedup } from "../db/dedup";
import { pickAdapter } from "../channels/router";
import type { ChannelId } from "../channels/types";
import { detectImprovements, runCopilotAutoApply } from "../improvements/engine";
import { runRetention } from "../db/retention";

const RETENTION_MS = 365 * 24 * 3600_000;
const FOLLOWUP_IDLE_MS = 24 * 3600_000;
const FOLLOWUP_MAX_AGE_MS = 72 * 3600_000;

export interface DailyCronReport {
  purgedMessages: number;
  purgedDedup: number;
  purgedConversations: number;
  anonymizedOrders: number;
  followupsSent: number;
  surveysSent: number;
}

export async function runDailyCron(env: Env, now = Date.now()): Promise<DailyCronReport> {
  const db = new Db(env.DB);
  const msgs = new MessagesRepo(db);
  const cfg = await loadRestaurantConfig(env);

  // 1. Purga de mensajes > 12 meses, conversaciones antiguas y PII de pedidos
  const purgedMessages = await msgs.purgeOlderThan(now - RETENTION_MS);
  const purgedDedup = await purgeExpiredDedup(db, now);
  const retention = await runRetention(db, now);

  let followupsSent = 0;
  let surveysSent = 0;

  // 2. Seguimientos automáticos (solo si activos y no_followup = 0)
  if (cfg.followupEnabled) {
    const candidates = await db.all<{
      id: string;
      channel: string;
      channel_user_id: string;
      display_name: string | null;
    }>(
      `SELECT c.id, c.channel, c.channel_user_id, c.display_name
       FROM conversations c
       WHERE c.no_followup = 0
         AND (c.paused_until IS NULL OR c.paused_until < ?)
         AND c.last_message_at BETWEEN ? AND ?
         AND NOT EXISTS (
           SELECT 1 FROM followup_sends f WHERE f.conversation_id = c.id AND f.reason = 'idle_24h'
         )
       LIMIT 30`,
      [now, now - FOLLOWUP_MAX_AGE_MS, now - FOLLOWUP_IDLE_MS],
    );

    for (const c of candidates) {
      const greeting = c.display_name ? `Hola ${c.display_name}` : "Hola";
      const text = `${greeting}, te escribimos de ${cfg.restaurantName}. ¿Te gustaría completar tu pedido o reserva? Si no deseas más mensajes, solo responde "No, gracias".`;
      const res = await pickAdapter(c.channel as ChannelId).sendReply(
        { channel: c.channel as ChannelId, channelUserId: c.channel_user_id, chunks: [text] },
        env,
      );
      if (res.ok) {
        await msgs.append({ conversationId: c.id, role: "assistant", content: text });
        await db.run(
          "INSERT OR IGNORE INTO followup_sends (conversation_id, reason, sent_at) VALUES (?, 'idle_24h', ?)",
          [c.id, now],
        );
        followupsSent++;
      } else if (res.windowExpired) {
        // Marca como enviado para no reintentar fuera de ventana
        await db.run(
          "INSERT OR IGNORE INTO followup_sends (conversation_id, reason, sent_at) VALUES (?, 'idle_24h', ?)",
          [c.id, now],
        );
      }
    }
  }

  // 3. Encuestas / reseñas (opcionales, si hay review_url y survey_enabled)
  if (cfg.surveyEnabled && cfg.reviewUrl) {
    const surveyCandidates = await db.all<{
      id: string;
      channel: string;
      channel_user_id: string;
      display_name: string | null;
    }>(
      `SELECT c.id, c.channel, c.channel_user_id, c.display_name
       FROM conversations c
       WHERE c.no_followup = 0
         AND c.last_message_at BETWEEN ? AND ?
         AND NOT EXISTS (
           SELECT 1 FROM survey_sends s WHERE s.conversation_id = c.id
         )
       LIMIT 30`,
      [now - FOLLOWUP_MAX_AGE_MS, now - FOLLOWUP_IDLE_MS],
    );

    for (const c of surveyCandidates) {
      const text = `¡Gracias por comunicarte con ${cfg.restaurantName}! ¿Cómo calificarías tu experiencia? Puedes dejarnos tu reseña aquí: ${cfg.reviewUrl}`;
      const res = await pickAdapter(c.channel as ChannelId).sendReply(
        { channel: c.channel as ChannelId, channelUserId: c.channel_user_id, chunks: [text] },
        env,
      );
      if (res.ok || res.windowExpired) {
        if (res.ok) {
          await msgs.append({ conversationId: c.id, role: "assistant", content: text });
          surveysSent++;
        }
        await db.run(
          "INSERT OR IGNORE INTO survey_sends (conversation_id, sent_at) VALUES (?, ?)",
          [c.id, now],
        );
      }
    }
  }

  // 4. Autoevaluación nocturna y auto-aplicación en modo copiloto
  try {
    await detectImprovements(env, 14, now);
    await runCopilotAutoApply(env);
  } catch (e) {
    console.warn("[dailyCron] improvements failed:", e instanceof Error ? e.message : String(e));
  }

  return {
    purgedMessages,
    purgedDedup,
    purgedConversations: retention.conversations,
    anonymizedOrders: retention.ordersAnonymized,
    followupsSent,
    surveysSent,
  };
}
