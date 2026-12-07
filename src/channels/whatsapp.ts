import type { Env } from "../env";
import type { ChannelAdapter, IncomingMessage, OutgoingReply, SendResult } from "./types";
import { hmacSha256Hex, timingSafeEqual } from "./crypto";

const GRAPH_VERSION = "v21.0";
const MEDIA_TTL_MS = 10 * 60_000;

interface WaMessage {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; caption?: string };
  audio?: { id?: string };
}

interface WaValue {
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: WaMessage[];
  statuses?: unknown[];
}

export interface WaWebhookBody {
  object?: string;
  entry?: {
    id?: string;
    changes?: { field?: string; value?: WaValue }[];
  }[];
}

export async function buildSignedWaMediaUrl(
  mediaId: string,
  env: Env,
  origin: string,
): Promise<string | undefined> {
  const secret = env.APP_SECRET;
  const base = (origin || env.DASHBOARD_BASE_URL || "").replace(/\/$/, "");
  if (!secret || !base) return undefined;
  const exp = Date.now() + MEDIA_TTL_MS;
  const sig = await hmacSha256Hex(secret, `${mediaId}.${exp}`);
  return `${base}/webhooks/whatsapp/media/${encodeURIComponent(mediaId)}?exp=${exp}&sig=${sig}`;
}

export async function verifyWaMediaSignature(
  mediaId: string,
  expStr: string | undefined,
  sig: string | undefined,
  secret: string | undefined,
  now = Date.now(),
): Promise<boolean> {
  if (!secret || !expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < now) return false;
  const expected = await hmacSha256Hex(secret, `${mediaId}.${exp}`);
  return timingSafeEqual(expected, sig);
}

export async function parseWhatsAppEvents(
  body: WaWebhookBody,
  env: Env,
  origin: string,
): Promise<IncomingMessage[]> {
  const out: IncomingMessage[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field && change.field !== "messages") continue;
      const value = change.value;
      // Ignora recibos de entrega/lectura (statuses) y payloads sin mensajes
      if (!value?.messages?.length) continue;

      const names = new Map<string, string>();
      for (const c of value.contacts ?? []) {
        if (c.wa_id && c.profile?.name) {
          names.set(c.wa_id, c.profile.name);
        }
      }

      for (const m of value.messages) {
        if (!m.from) continue;
        let text: string | undefined;
        let audioUrl: string | undefined;
        let imageUrl: string | undefined;

        if (m.type === "text") {
          text = m.text?.body?.trim() || undefined;
        } else if (m.type === "audio" && m.audio?.id) {
          audioUrl = await buildSignedWaMediaUrl(m.audio.id, env, origin);
        } else if (m.type === "image" && m.image?.id) {
          imageUrl = await buildSignedWaMediaUrl(m.image.id, env, origin);
          text = m.image.caption?.trim() || undefined;
        }

        if (!text && !audioUrl && !imageUrl) continue;

        console.log(
          "[whatsapp] inbound",
          JSON.stringify({ type: m.type, hasText: !!text, hasMedia: !!(audioUrl || imageUrl) }),
        );

        out.push({
          channel: "whatsapp",
          channelUserId: m.from,
          displayName: names.get(m.from),
          text,
          audioUrl,
          imageUrl,
          providerMessageId: m.id,
          receivedAt: Date.now(),
        });
      }
    }
  }
  return out;
}

export async function fetchWhatsAppMedia(
  mediaId: string,
  accessToken: string,
): Promise<{ body: ArrayBuffer; contentType: string }> {
  const metaRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(mediaId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!metaRes.ok) {
    throw new Error(`WhatsApp media metadata failed: ${metaRes.status}`);
  }
  const meta = (await metaRes.json()) as { url?: string; mime_type?: string };
  if (!meta.url) {
    throw new Error("WhatsApp media metadata missing url");
  }
  const binRes = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!binRes.ok) {
    throw new Error(`WhatsApp media download failed: ${binRes.status}`);
  }
  return {
    body: await binRes.arrayBuffer(),
    contentType: meta.mime_type || binRes.headers.get("content-type") || "application/octet-stream",
  };
}

// Códigos de ventana de 24h expirada en WhatsApp Cloud API (no reintentar).
const WINDOW_EXPIRED_CODES = new Set([131047, 131026]);

export const whatsappAdapter: ChannelAdapter = {
  channel: "whatsapp",
  async sendReply(reply: OutgoingReply, env: Env): Promise<SendResult> {
    const token = env.WHATSAPP_ACCESS_TOKEN;
    const phoneId = env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneId) {
      return { ok: false, error: "WhatsApp no configurado (faltan credenciales)" };
    }

    const endpoint = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(phoneId)}/messages`;

    for (const chunk of reply.chunks) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: reply.channelUserId,
          type: "text",
          text: { body: chunk },
        }),
      });

      if (!res.ok) {
        let code: number | undefined;
        try {
          const errBody = (await res.json()) as { error?: { code?: number } };
          code = errBody?.error?.code;
        } catch {
          // ignore
        }
        const windowExpired = code !== undefined && WINDOW_EXPIRED_CODES.has(code);
        console.warn(
          "[whatsapp] send failed",
          JSON.stringify({ status: res.status, code, windowExpired }),
        );
        return {
          ok: false,
          windowExpired,
          error: windowExpired ? "Ventana de 24h expirada; no se reintenta" : `HTTP ${res.status}`,
        };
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
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: reply.channelUserId,
          type: "image",
          image: {
            link: m.url,
            ...(m.caption ? { caption: m.caption.slice(0, 1024) } : {}),
          },
        }),
      });
      if (!imgRes.ok) {
        console.warn("[whatsapp] image send failed", JSON.stringify({ status: imgRes.status }));
      }
    }

    return { ok: true };
  },
};
