import type { Env } from "../env";
import type { ChannelAdapter, ChannelId, IncomingMessage, OutgoingReply, SendResult } from "./types";

const GRAPH_VERSION = "v21.0";

interface MetaMessaging {
  sender?: { id: string };
  recipient?: { id: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    attachments?: { type: string; payload?: { url?: string } }[];
  };
}

export interface MetaWebhookBody {
  object?: string;
  entry?: {
    id?: string;
    messaging?: MetaMessaging[];
    changes?: { field?: string; value?: MetaMessaging }[];
  }[];
}

export function parseMetaEvents(body: MetaWebhookBody): IncomingMessage[] {
  const channel: ChannelId = body.object === "instagram" ? "instagram" : "messenger";
  const out: IncomingMessage[] = [];

  const handleEvent = (ev: MetaMessaging) => {
    const m = ev.message;
    if (!m || m.is_echo) return;
    const sender = ev.sender?.id;
    if (!sender) return;

    const audio = m.attachments?.find((a) => a.type === "audio");
    const image = m.attachments?.find((a) => a.type === "image");
    const text = m.text?.trim() || undefined;
    const audioUrl = audio?.payload?.url;
    const imageUrl = image?.payload?.url;

    if (!text && !audioUrl && !imageUrl) return;

    console.log(
      "[meta] inbound",
      JSON.stringify({ channel, hasText: !!text, hasMedia: !!(audioUrl || imageUrl) }),
    );

    out.push({
      channel,
      channelUserId: String(sender),
      text,
      audioUrl,
      imageUrl,
      providerMessageId: m.mid,
      receivedAt: Date.now(),
    });
  };

  for (const entry of body.entry ?? []) {
    for (const ev of entry.messaging ?? []) {
      handleEvent(ev);
    }
    for (const ch of entry.changes ?? []) {
      if (ch.field === "messages" && ch.value) {
        handleEvent(ch.value);
      }
    }
  }

  return out;
}

async function sendMetaReply(
  channel: "messenger" | "instagram",
  reply: OutgoingReply,
  env: Env,
): Promise<SendResult> {
  const token =
    channel === "instagram"
      ? env.INSTAGRAM_ACCESS_TOKEN || env.PAGE_ACCESS_TOKEN
      : env.PAGE_ACCESS_TOKEN;

  if (!token) {
    return { ok: false, error: `Falta PAGE_ACCESS_TOKEN para ${channel}` };
  }

  const pageId = env.PAGE_ID?.trim() || "me";
  const endpoint = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(pageId)}/messages`;

  for (const chunk of reply.chunks) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: { id: reply.channelUserId },
        messaging_type: "RESPONSE",
        message: { text: chunk },
      }),
    });

    if (!res.ok) {
      console.warn("[meta] send failed", JSON.stringify({ channel, status: res.status }));
      return { ok: false, error: `Meta HTTP ${res.status}` };
    }
  }

  for (const m of reply.media ?? []) {
    if (m.type !== "image") continue;
    const imgRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: { id: reply.channelUserId },
        messaging_type: "RESPONSE",
        message: {
          attachment: {
            type: "image",
            payload: { url: m.url, is_reusable: true },
          },
        },
      }),
    });
    if (!imgRes.ok) {
      console.warn("[meta] image send failed", JSON.stringify({ channel, status: imgRes.status }));
    }
  }

  return { ok: true };
}

export const messengerAdapter: ChannelAdapter = {
  channel: "messenger",
  sendReply: (reply, env) => sendMetaReply("messenger", reply, env),
};

export const instagramAdapter: ChannelAdapter = {
  channel: "instagram",
  sendReply: (reply, env) => sendMetaReply("instagram", reply, env),
};
