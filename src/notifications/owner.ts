import { Resend } from "resend";
import type { Env } from "../env";
import { whatsappAdapter } from "../channels/whatsapp";

export async function notifyOwner(
  env: Env,
  subject: string,
  bodyText: string,
): Promise<void> {
  const tasks: Promise<unknown>[] = [];

  if (env.TELEGRAM_BOT_TOKEN && env.OWNER_TELEGRAM_CHAT_ID) {
    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    tasks.push(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.OWNER_TELEGRAM_CHAT_ID,
          text: `${subject}\n\n${bodyText}`.slice(0, 4000),
        }),
      }).catch((e) => console.warn("[notifyOwner] telegram error:", e instanceof Error ? e.message : String(e))),
    );
  }

  if (env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.OWNER_WA_NUMBER) {
    tasks.push(
      whatsappAdapter
        .sendReply(
          {
            channel: "whatsapp",
            channelUserId: env.OWNER_WA_NUMBER,
            chunks: [`${subject}\n\n${bodyText}`.slice(0, 3500)],
          },
          env,
        )
        .catch((e) => console.warn("[notifyOwner] whatsapp error:", e instanceof Error ? e.message : String(e))),
    );
  }

  if (env.RESEND_API_KEY && env.OWNER_EMAIL) {
    const resend = new Resend(env.RESEND_API_KEY);
    tasks.push(
      resend.emails
        .send({
          from: `${env.RESTAURANT_NAME || "Restaurante Bot"} <onboarding@resend.dev>`,
          to: env.OWNER_EMAIL,
          subject,
          text: bodyText,
        })
        .catch((e) => console.warn("[notifyOwner] email error:", e instanceof Error ? e.message : String(e))),
    );
  }

  await Promise.allSettled(tasks);
}
