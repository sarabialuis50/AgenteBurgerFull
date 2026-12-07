import type { Env } from "../env";
import type { ChannelAdapter, IncomingMessage, OutgoingReply, SendResult } from "./types";
import { timingSafeEqual } from "./crypto";

interface TgUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TgMessage {
  message_id?: number;
  from?: TgUser;
  chat?: { id: number; type?: string };
  text?: string;
  caption?: string;
  voice?: { file_id: string };
  audio?: { file_id: string };
  photo?: { file_id: string }[];
}

export interface TelegramUpdate {
  update_id?: number;
  message?: TgMessage;
}

export function verifyTelegramSecret(
  headerValue: string | null | undefined,
  expectedSecret: string | undefined,
): boolean {
  if (!expectedSecret || !headerValue) return false;
  return timingSafeEqual(headerValue, expectedSecret);
}

async function resolveTelegramFileUrl(fileId: string, token: string): Promise<string | undefined> {
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`,
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as { ok?: boolean; result?: { file_path?: string } };
    const path = data?.result?.file_path;
    if (!path) return undefined;
    return `https://api.telegram.org/file/bot${token}/${path}`;
  } catch {
    return undefined;
  }
}

export async function parseTelegramUpdate(
  body: TelegramUpdate,
  env: Env,
): Promise<IncomingMessage | null> {
  const m = body.message;
  if (!m || !m.chat?.id) return null;

  const displayName = m.from
    ? [m.from.first_name, m.from.last_name].filter(Boolean).join(" ").trim() || m.from.username
    : undefined;

  let text = m.text?.trim() || m.caption?.trim() || undefined;
  let audioUrl: string | undefined;
  let imageUrl: string | undefined;

  const token = env.TELEGRAM_BOT_TOKEN;
  const voiceOrAudio = m.voice?.file_id ?? m.audio?.file_id;
  if (voiceOrAudio && token) {
    audioUrl = await resolveTelegramFileUrl(voiceOrAudio, token);
  }
  if (m.photo?.length && token) {
    const largest = m.photo[m.photo.length - 1];
    imageUrl = await resolveTelegramFileUrl(largest.file_id, token);
  }

  if (!text && !audioUrl && !imageUrl) return null;

  return {
    channel: "telegram",
    channelUserId: String(m.chat.id),
    displayName,
    text,
    audioUrl,
    imageUrl,
    providerMessageId: m.message_id ? `tg:${m.chat.id}:${m.message_id}` : undefined,
    receivedAt: Date.now(),
  };
}

export const telegramAdapter: ChannelAdapter = {
  channel: "telegram",
  async sendReply(reply: OutgoingReply, env: Env): Promise<SendResult> {
    const token = env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      return { ok: false, error: "TELEGRAM_BOT_TOKEN no configurado" };
    }
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    for (const chunk of reply.chunks) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: reply.channelUserId,
          text: chunk,
        }),
      });
      if (!res.ok) {
        console.warn("[telegram] send failed", JSON.stringify({ status: res.status }));
        return { ok: false, error: `Telegram HTTP ${res.status}` };
      }
    }

    for (const m of reply.media ?? []) {
      if (m.type !== "image") continue;
      const photoRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: reply.channelUserId,
          photo: m.url,
          ...(m.caption ? { caption: m.caption.slice(0, 1024) } : {}),
        }),
      });
      if (!photoRes.ok) {
        console.warn("[telegram] photo send failed", JSON.stringify({ status: photoRes.status }));
      }
    }

    return { ok: true };
  },
};
