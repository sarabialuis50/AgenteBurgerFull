import { Resend } from "resend";
import type { Env } from "../env";
import { whatsappAdapter } from "../channels/whatsapp";
import { loadRestaurantConfig, type RestaurantConfig } from "../config";

export interface NotifyOwnerResult {
  sent: string[];
  skipped: string[];
  errors: { channel: string; error: string }[];
}

export function getConfiguredHandoffAlertChannels(
  env: Env,
  cfg: RestaurantConfig,
): { active: string[]; missing: string[] } {
  const active: string[] = [];

  const tgChatId = (cfg.ownerTelegramChatId || env.OWNER_TELEGRAM_CHAT_ID || "").trim();
  if (cfg.alertHandoffTelegram && env.TELEGRAM_BOT_TOKEN?.trim() && tgChatId) {
    active.push("Telegram");
  }

  const waNumber = (cfg.ownerWaNumber || env.OWNER_WA_NUMBER || "").trim().replace(/[^\d]/g, "");
  if (
    cfg.alertHandoffWhatsapp &&
    env.WHATSAPP_ACCESS_TOKEN?.trim() &&
    env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
    waNumber
  ) {
    active.push("WhatsApp");
  }

  const email = (cfg.ownerEmail || env.OWNER_EMAIL || "").trim();
  if (cfg.alertHandoffEmail && env.RESEND_API_KEY?.trim() && email) {
    active.push("Email");
  }

  return {
    active,
    missing:
      active.length > 0
        ? []
        : ["Configuración → Alertas Externas (WhatsApp / Telegram / Email)"],
  };
}

export async function notifyOwner(
  env: Env,
  subject: string,
  bodyText: string,
  opts?: { cfg?: RestaurantConfig },
): Promise<NotifyOwnerResult> {
  const cfg = opts?.cfg ?? (await loadRestaurantConfig(env).catch(() => null));

  const tgChatId = (cfg?.ownerTelegramChatId || env.OWNER_TELEGRAM_CHAT_ID || "").trim();
  const waNumber = (cfg?.ownerWaNumber || env.OWNER_WA_NUMBER || "").trim().replace(/[^\d]/g, "");
  const email = (cfg?.ownerEmail || env.OWNER_EMAIL || "").trim();

  const tgEnabled = cfg ? cfg.alertHandoffTelegram : true;
  const waEnabled = cfg ? cfg.alertHandoffWhatsapp : true;
  const emailEnabled = cfg ? cfg.alertHandoffEmail : true;

  const sent: string[] = [];
  const skipped: string[] = [];
  const errors: { channel: string; error: string }[] = [];
  const tasks: Promise<void>[] = [];

  if (tgEnabled && env.TELEGRAM_BOT_TOKEN?.trim() && tgChatId) {
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN.trim()}/sendMessage`;
    tasks.push(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: `${subject}\n\n${bodyText}`.slice(0, 4000),
        }),
      })
        .then(async (res) => {
          if (res.ok) {
            sent.push("Telegram");
          } else {
            const detail = await res.text().catch(() => "");
            const msg = `HTTP ${res.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`;
            console.warn("[notifyOwner] telegram error:", msg);
            errors.push({ channel: "Telegram", error: msg });
          }
        })
        .catch((e) => {
          const msg = e instanceof Error ? e.message : String(e);
          console.warn("[notifyOwner] telegram error:", msg);
          errors.push({ channel: "Telegram", error: msg });
        }),
    );
  } else {
    skipped.push("Telegram");
  }

  if (
    waEnabled &&
    env.WHATSAPP_ACCESS_TOKEN?.trim() &&
    env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
    waNumber
  ) {
    tasks.push(
      whatsappAdapter
        .sendReply(
          {
            channel: "whatsapp",
            channelUserId: waNumber,
            chunks: [`${subject}\n\n${bodyText}`.slice(0, 3500)],
          },
          env,
        )
        .then((res) => {
          if (res.ok) {
            sent.push("WhatsApp");
          } else {
            const msg = res.error || "Error WhatsApp";
            console.warn("[notifyOwner] whatsapp error:", msg);
            errors.push({ channel: "WhatsApp", error: msg });
          }
        })
        .catch((e) => {
          const msg = e instanceof Error ? e.message : String(e);
          console.warn("[notifyOwner] whatsapp error:", msg);
          errors.push({ channel: "WhatsApp", error: msg });
        }),
    );
  } else {
    skipped.push("WhatsApp");
  }

  if (emailEnabled && env.RESEND_API_KEY?.trim() && email) {
    const resend = new Resend(env.RESEND_API_KEY.trim());
    tasks.push(
      resend.emails
        .send({
          from: `${cfg?.restaurantName || env.RESTAURANT_NAME || "Restaurante Bot"} <onboarding@resend.dev>`,
          to: email,
          subject,
          text: bodyText,
        })
        .then((res) => {
          if (!res?.error) {
            sent.push("Email");
          } else {
            const msg = res.error.message || "Error Email";
            console.warn("[notifyOwner] email error:", msg);
            errors.push({ channel: "Email", error: msg });
          }
        })
        .catch((e) => {
          const msg = e instanceof Error ? e.message : String(e);
          console.warn("[notifyOwner] email error:", msg);
          errors.push({ channel: "Email", error: msg });
        }),
    );
  } else {
    skipped.push("Email");
  }

  await Promise.allSettled(tasks);
  return { sent, skipped, errors };
}
