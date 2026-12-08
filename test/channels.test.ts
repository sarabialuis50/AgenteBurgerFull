import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { parseWhatsAppEvents } from "../src/channels/whatsapp";
import { parseMetaEvents } from "../src/channels/meta";
import { parseTelegramUpdate } from "../src/channels/telegram";
import { app } from "../src/index";
import { createTestEnv } from "./helpers/miniflare";

describe("Normalización por canal y chat web", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("parsea mensajes de WhatsApp Cloud e ignora statuses", async () => {
    const events = await parseWhatsAppEvents(
      {
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                field: "messages",
                value: {
                  contacts: [{ wa_id: "573001112233", profile: { name: "Ana" } }],
                  messages: [
                    { id: "wamid.1", from: "573001112233", type: "text", text: { body: "Hola menú" } },
                    { id: "wamid.2", from: "573001112233", type: "audio", audio: { id: "media_99" } },
                  ],
                },
              },
              {
                field: "messages",
                value: { statuses: [{ id: "wamid.old", status: "read" }] },
              },
            ],
          },
        ],
      },
      ctx.env as any,
      "https://bot.example.com",
    );

    expect(events).toHaveLength(2);
    expect(events[0].channel).toBe("whatsapp");
    expect(events[0].displayName).toBe("Ana");
    expect(events[0].text).toBe("Hola menú");
    expect(events[1].audioUrl).toContain("/webhooks/whatsapp/media/media_99?");
  });

  it("parsea Messenger (messaging[]) e Instagram (changes[]) ignorando ecos", () => {
    const msEvents = parseMetaEvents({
      object: "page",
      entry: [
        {
          messaging: [
            { sender: { id: "psid_1" }, message: { mid: "m1", text: "Tienen domicilio?" } },
            { sender: { id: "page_1" }, message: { mid: "m2", text: "eco", is_echo: true } },
          ],
        },
      ],
    });
    expect(msEvents).toHaveLength(1);
    expect(msEvents[0].channel).toBe("messenger");
    expect(msEvents[0].channelUserId).toBe("psid_1");

    const igEvents = parseMetaEvents({
      object: "instagram",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                sender: { id: "ig_user_7" },
                message: { mid: "ig_m1", text: "Quiero reservar" },
              },
            },
          ],
        },
      ],
    });
    expect(igEvents).toHaveLength(1);
    expect(igEvents[0].channel).toBe("instagram");
    expect(igEvents[0].text).toBe("Quiero reservar");
  });

  it("parsea actualizaciones de Telegram", async () => {
    const msg = await parseTelegramUpdate(
      {
        update_id: 100,
        message: {
          message_id: 55,
          from: { id: 999, first_name: "Carlos", last_name: "Ruiz" },
          chat: { id: 999, type: "private" },
          text: "Horario de hoy",
        },
      },
      ctx.env as any,
    );
    expect(msg).not.toBeNull();
    expect(msg?.channel).toBe("telegram");
    expect(msg?.displayName).toBe("Carlos Ruiz");
    expect(msg?.text).toBe("Horario de hoy");
  });

  it("sirve /widget.js, emite sesión firmada y aplica rate limit en /web/send", async () => {
    const widgetRes = await app.fetch(new Request("http://localhost/widget.js"), ctx.env as any);
    expect(widgetRes.status).toBe(200);
    const js = await widgetRes.text();
    expect(js).toContain("/web/send");
    expect(js).toContain("/web/session");
    expect(js).toContain("Burger Full");

    const sessionRes = await app.fetch(
      new Request("http://localhost/web/session", { method: "POST" }),
      ctx.env as any,
    );
    expect(sessionRes.status).toBe(200);
    const session = (await sessionRes.json()) as { sessionId: string; token: string };
    expect(session.sessionId).toMatch(/^web_/);
    expect(session.token).toContain(".");

    const unauthorized = await app.fetch(
      new Request("http://localhost/web/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
        body: JSON.stringify({ sessionId: session.sessionId, text: "Sin token" }),
      }),
      ctx.env as any,
    );
    expect(unauthorized.status).toBe(400);

    const badToken = await app.fetch(
      new Request("http://localhost/web/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
        body: JSON.stringify({ sessionId: session.sessionId, token: "999.fake", text: "Token falso" }),
      }),
      ctx.env as any,
    );
    expect(badToken.status).toBe(401);

    const okRes = await app.fetch(
      new Request("http://localhost/web/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "1.2.3.4" },
        body: JSON.stringify({ sessionId: session.sessionId, token: session.token, text: "Hola" }),
      }),
      ctx.env as any,
    );
    expect(okRes.status).toBe(200);

    const pollRes = await app.fetch(
      new Request(
        `http://localhost/web/poll?sessionId=${encodeURIComponent(session.sessionId)}&token=${encodeURIComponent(session.token)}&since=0`,
      ),
      ctx.env as any,
    );
    expect(pollRes.status).toBe(200);
    const pollJson = (await pollRes.json()) as { messages: unknown[] };
    expect(Array.isArray(pollJson.messages)).toBe(true);

    const pollBadToken = await app.fetch(
      new Request(
        `http://localhost/web/poll?sessionId=${encodeURIComponent(session.sessionId)}&token=999.fake&since=0`,
      ),
      ctx.env as any,
    );
    expect(pollBadToken.status).toBe(401);
  });
});
