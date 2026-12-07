import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { SupportAgent } from "../src/agent";
import { Db } from "../src/db/client";
import { ConversationsRepo } from "../src/db/conversations";
import { MessagesRepo } from "../src/db/messages";
import { TicketsRepo } from "../src/db/tickets";
import { createTestEnv } from "./helpers/miniflare";

function createMockDoState() {
  const store = new Map<string, unknown>();
  let alarmAt: number | null = null;

  return {
    storage: {
      async get<T>(key: string): Promise<T | undefined> {
        return store.get(key) as T | undefined;
      },
      async put(key: string, val: unknown): Promise<void> {
        store.set(key, val);
      },
      async setAlarm(ts: number): Promise<void> {
        alarmAt = ts;
      },
      getAlarmAt() {
        return alarmAt;
      },
    },
  };
}

describe("SupportAgent (Durable Object) flujo real ingest + alarm", () => {
  let ctx: Awaited<ReturnType<typeof createTestEnv>>;

  beforeEach(async () => {
    ctx = await createTestEnv();
  });

  afterEach(async () => {
    await ctx.mf.dispose();
  });

  it("maneja opt-out ('No, gracias'): guarda despedida, marca no_followup=1 y NO pausa", async () => {
    const doState = createMockDoState();
    const agent = new SupportAgent(doState as any, ctx.env as any);

    await agent.ingest({
      channel: "web",
      channelUserId: "sess_optout",
      displayName: "Ana",
      text: "No, gracias",
    });
    expect(doState.storage.getAlarmAt()).not.toBeNull();

    await agent.alarm();

    const db = new Db(ctx.db);
    const conv = await new ConversationsRepo(db).getByChannelUser("web", "sess_optout");
    expect(conv).not.toBeNull();
    expect(conv?.no_followup).toBe(1);
    expect(conv?.paused_until).toBeNull();

    const history = await new MessagesRepo(db).lastN(conv!.id, 10);
    expect(history).toHaveLength(2);
    expect(history[0].role).toBe("user");
    expect(history[1].role).toBe("assistant");
  });

  it("maneja keyword de handoff ('Quiero hablar con el gerente'): crea ticket, pausa y responde", async () => {
    const doState = createMockDoState();
    const agent = new SupportAgent(doState as any, ctx.env as any);

    await agent.ingest({
      channel: "web",
      channelUserId: "sess_handoff",
      text: "Quiero hablar con el gerente por un pedido",
    });
    await agent.alarm();

    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const conv = await convs.getByChannelUser("web", "sess_handoff");
    expect(conv).not.toBeNull();
    expect(await convs.isPaused(conv!.id)).toBe(true);
    expect(conv?.open_ticket_id).toBeTruthy();

    const openTickets = await new TicketsRepo(db).listOpen(10);
    expect(openTickets.some((t) => t.id === conv?.open_ticket_id)).toBe(true);
  });

  it("maneja anti-spam (3 mensajes idénticos seguidos): pausa 1 hora", async () => {
    const doState = createMockDoState();
    const agent = new SupportAgent(doState as any, ctx.env as any);
    const db = new Db(ctx.db);
    const convs = new ConversationsRepo(db);
    const conv = await convs.getOrCreate("web", "sess_spam");
    const msgs = new MessagesRepo(db);

    await msgs.append({ conversationId: conv.id, role: "user", content: "hola promo" });
    await msgs.append({ conversationId: conv.id, role: "user", content: "hola promo" });

    await agent.ingest({
      channel: "web",
      channelUserId: "sess_spam",
      text: "HOLA PROMO",
    });
    await agent.alarm();

    expect(await convs.isPaused(conv.id)).toBe(true);
  });
});
