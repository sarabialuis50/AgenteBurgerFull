import { DurableObject } from "cloudflare:workers";
import { generateText, stepCountIs } from "ai";
import type { Env } from "./env";
import { loadRestaurantConfig, type MessageStyle } from "./config";
import { Db } from "./db/client";
import { ConversationsRepo } from "./db/conversations";
import { MessagesRepo } from "./db/messages";
import { ImprovementsRepo } from "./db/improvements";
import { logKeywordHit } from "./db/tickets";
import { createModel, fallbackModel } from "./llm/provider";
import { buildRestaurantSystemPrompt } from "./system-prompt";
import { buildRestaurantTools } from "./tools";
import { transcribeAudio, buildMultimodalUserMessage } from "./media/transcribe";
import {
  DAILY_CAP_SNOOZE_MS,
  SPAM_SNOOZE_MS,
  isOptOut,
  isOverDailyCap,
  isRepeatSpam,
  matchHandoffKeyword,
} from "./guardrails";
import type { ChannelId, ReplyMedia } from "./channels/types";
import { chunkReply, pickAdapter } from "./channels/router";
import { triggerHandoff } from "./tools/handoffHumano";

const FALLBACK_ERROR_REPLY =
  "Disculpa, tuve un inconveniente técnico en este momento. ¿Podrías repetir tu mensaje o escribirnos de nuevo en un minuto?";
const NEW_CONVERSATION_GAP_MS = 6 * 3600_000;

export interface AgentIngestPayload {
  channel: ChannelId;
  channelUserId: string;
  displayName?: string;
  text?: string;
  audioUrl?: string;
  imageUrl?: string;
  origin?: string;
}

interface PendingItem {
  text: string;
  imageUrl?: string;
  receivedAt: number;
}

interface StoredAgentState {
  conversationId: string;
  channel: ChannelId;
  channelUserId: string;
  origin?: string;
  pending: PendingItem[];
}

export class SupportAgent extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/ingest") {
      const payload = (await request.json()) as AgentIngestPayload;
      await this.ingest(payload);
      return Response.json({ ok: true });
    }
    return new Response("Not found", { status: 404 });
  }

  async ingest(payload: AgentIngestPayload): Promise<void> {
    const db = new Db(this.env.DB);
    const convs = new ConversationsRepo(db);
    const conv = await convs.getOrCreate(
      payload.channel,
      payload.channelUserId,
      payload.displayName,
    );
    const cfg = await loadRestaurantConfig(this.env);

    if (!cfg.botActive || (await convs.isPaused(conv.id))) {
      if (payload.text) {
        await new MessagesRepo(db).append({
          conversationId: conv.id,
          role: "user",
          content: payload.text,
        });
        await convs.touchLastMessage(conv.id);
      }
      return;
    }

    let text = (payload.text ?? "").trim();
    if (payload.audioUrl && cfg.superpowers.media) {
      try {
        const tx = await transcribeAudio(payload.audioUrl, this.env);
        if (tx.text) {
          text = text ? `${text}\n[Nota de voz]: ${tx.text}` : `[Nota de voz]: ${tx.text}`;
        }
      } catch (e) {
        console.warn("[SupportAgent] audio transcription failed:", e instanceof Error ? e.message : String(e));
        if (!text) {
          text = "[El cliente envió una nota de voz que no se pudo transcribir]";
        }
      }
    }

    const imageUrl = cfg.superpowers.media ? payload.imageUrl : undefined;
    if (!text && !imageUrl) return;

    const current = (await this.ctx.storage.get<StoredAgentState>("state")) ?? {
      conversationId: conv.id,
      channel: payload.channel,
      channelUserId: payload.channelUserId,
      pending: [],
    };

    current.conversationId = conv.id;
    current.channel = payload.channel;
    current.channelUserId = payload.channelUserId;
    if (payload.origin) current.origin = payload.origin;
    current.pending.push({
      text: text || "[Imagen]",
      imageUrl,
      receivedAt: Date.now(),
    });

    await this.ctx.storage.put("state", current);

    // Primera pregunta del cliente (sin respuesta previa o tras > 6h): 1s si instantFirstReply está activo.
    // En mensajes siguientes o ráfagas seguidas: espera cfg.bufferSeconds para agrupar todo y ahorrar tokens.
    const lastReply = await new MessagesRepo(db).lastReplyAt(conv.id);
    const isFirstTurn = lastReply === null || Date.now() - lastReply > NEW_CONVERSATION_GAP_MS;
    const useInstant = cfg.instantFirstReply && isFirstTurn && current.pending.length === 1;
    const bufferSec = useInstant ? 1 : cfg.bufferSeconds;
    await this.ctx.storage.setAlarm(Date.now() + bufferSec * 1000);
  }

  async alarm(): Promise<void> {
    const state = await this.ctx.storage.get<StoredAgentState>("state");
    if (!state || state.pending.length === 0) return;

    const pending = [...state.pending];
    state.pending = [];
    await this.ctx.storage.put("state", state);

    const combinedText = pending.map((p) => p.text).join("\n").trim();
    const lastImageUrl = [...pending].reverse().find((p) => p.imageUrl)?.imageUrl;

    const db = new Db(this.env.DB);
    const convs = new ConversationsRepo(db);
    const msgs = new MessagesRepo(db);
    const cfg = await loadRestaurantConfig(this.env);

    // Verifica de nuevo si el bot global está en pausa o la conversación fue pausada mientras corría el buffer
    if (!cfg.botActive || (await convs.isPaused(state.conversationId))) {
      await msgs.append({
        conversationId: state.conversationId,
        role: "user",
        content: combinedText,
      });
      await convs.touchLastMessage(state.conversationId);
      return;
    }

    // 1. Anti-spam (3 idénticos en últimos 5 antes de guardar el nuevo mensaje)
    if (await isRepeatSpam(db, state.conversationId, combinedText)) {
      await convs.pause(state.conversationId, Math.round(SPAM_SNOOZE_MS / 60_000));
      console.warn("[SupportAgent] anti-spam cooldown", JSON.stringify({ convId: state.conversationId }));
      return;
    }

    // 2. Tope diario de turnos (50 turnos / 24h)
    if (await isOverDailyCap(db, state.conversationId, cfg.dailyTurnCap)) {
      await msgs.append({
        conversationId: state.conversationId,
        role: "user",
        content: combinedText,
      });
      const capMsg =
        "Hemos alcanzado el límite de mensajes automáticos por hoy. Si necesitas ayuda urgente, por favor comunícate por teléfono o vuelve mañana.";
      await msgs.append({
        conversationId: state.conversationId,
        role: "assistant",
        content: capMsg,
      });
      await convs.pause(state.conversationId, Math.round(DAILY_CAP_SNOOZE_MS / 60_000));
      await this.sendToChannel(state.channel, state.channelUserId, capMsg);
      return;
    }

    // Persistimos mensaje del cliente
    await msgs.append({
      conversationId: state.conversationId,
      role: "user",
      content: combinedText,
    });
    await convs.touchLastMessage(state.conversationId);

    // 3. Opt-out ("No, gracias", "ya no"): despedida + no_followup=1, SIN pausar
    if (isOptOut(combinedText)) {
      await convs.markNoFollowup(state.conversationId);
      await msgs.append({
        conversationId: state.conversationId,
        role: "assistant",
        content: cfg.optOutMessage,
      });
      await this.sendToChannel(state.channel, state.channelUserId, cfg.optOutMessage);
      return;
    }

    // 4. Keyword de handoff directo ("hablar con alguien", "queja", "gerente", o personalizadas)
    const handoffKw = cfg.superpowers.handoff
      ? matchHandoffKeyword(combinedText, cfg.handoffKeywordsList)
      : null;
    if (handoffKw) {
      await logKeywordHit(db, state.conversationId, handoffKw);
      await triggerHandoff(
        this.env,
        state.conversationId,
        `Palabra clave: ${handoffKw}`,
        combinedText.slice(0, 300),
      );
      const reply =
        "Claro, ya notifiqué a una persona del equipo para que te atienda personalmente. En breve se comunicarán contigo por este medio.";
      await msgs.append({
        conversationId: state.conversationId,
        role: "assistant",
        content: reply,
      });
      await this.sendToChannel(state.channel, state.channelUserId, reply);
      return;
    }

    // Registrar intención básica para métricas
    const intentKeywords = ["menu", "menú", "precio", "reserva", "mesa", "pedido", "domicilio", "horario", "ubicacion", "ubicación", "alergeno", "alérgeno"];
    const lower = combinedText.toLowerCase();
    for (const kw of intentKeywords) {
      if (lower.includes(kw)) {
        await logKeywordHit(db, state.conversationId, kw.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
        break;
      }
    }

    // 5. Cargar últimos 20 mensajes como historial
    const history = await msgs.lastN(state.conversationId, 20);
    const aiMessages: any[] = history.slice(0, -1).map((m) => ({
      role: (m.role === "owner" ? "assistant" : m.role === "tool" ? "user" : m.role) as
        | "user"
        | "assistant",
      content: m.content,
    }));

    if (lastImageUrl) {
      aiMessages.push(buildMultimodalUserMessage(combinedText, lastImageUrl));
    } else {
      aiMessages.push({ role: "user", content: combinedText });
    }

    const pendingMedia: ReplyMedia[] = [];
    const baseUrl = (this.env.DASHBOARD_BASE_URL?.trim() || state.origin || "").replace(/\/$/, "");
    const tools = buildRestaurantTools(this.env, () => state.conversationId, {
      baseUrl,
      superpowers: cfg.superpowers,
      onAttachMedia: (m) => {
        if (!pendingMedia.some((existing) => existing.url === m.url)) {
          pendingMedia.push(m);
        }
      },
    });
    const activeLessons = await new ImprovementsRepo(db)
      .listActiveLessons(15)
      .then((rows) => rows.map((r) => r.content))
      .catch(() => []);
    const systemPrompt = buildRestaurantSystemPrompt(cfg, state.channel, activeLessons);

    const primary = createModel(this.env, {
      provider: cfg.llmProvider,
      model: cfg.llmModel,
      apiKey: cfg.llmApiKey,
    });

    let assistantText = "";
    let usedModelId = primary.modelId;
    let inputTokens = 0;
    let outputTokens = 0;
    let toolCallsMade: { toolName: string; input: unknown }[] = [];

    const runLlm = async (resolved: ReturnType<typeof createModel>) => {
      usedModelId = resolved.modelId;
      const result = await generateText({
        model: resolved.model,
        system: systemPrompt,
        messages: aiMessages,
        tools,
        stopWhen: stepCountIs(6),
      });
      assistantText = (result.text ?? "").trim();
      inputTokens = result.totalUsage?.inputTokens ?? result.usage?.inputTokens ?? 0;
      outputTokens = result.totalUsage?.outputTokens ?? result.usage?.outputTokens ?? 0;
      toolCallsMade = (result.steps ?? []).flatMap((s) =>
        (s.toolCalls ?? []).map((tc) => ({
          toolName: tc.toolName,
          input: "input" in tc ? tc.input : undefined,
        })),
      );
    };

    try {
      await runLlm(primary);
    } catch (primaryErr) {
      console.error(
        "[SupportAgent] primary LLM failed:",
        primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
      );
      const backup = fallbackModel(this.env, primary.provider);
      if (backup) {
        try {
          await runLlm(backup);
        } catch (backupErr) {
          console.error(
            "[SupportAgent] fallback LLM failed:",
            backupErr instanceof Error ? backupErr.message : String(backupErr),
          );
        }
      }
    }

    // Garantizar que nunca respondemos vacío
    if (!assistantText) {
      assistantText = FALLBACK_ERROR_REPLY;
    }

    await msgs.append({
      conversationId: state.conversationId,
      role: "assistant",
      content: assistantText,
      toolCalls: toolCallsMade.length > 0 ? toolCallsMade : undefined,
      modelUsed: usedModelId,
      inputTokens,
      outputTokens,
    });

    await this.sendToChannel(
      state.channel,
      state.channelUserId,
      assistantText,
      pendingMedia,
      cfg.messageStyle,
    );
  }

  private async sendToChannel(
    channel: ChannelId,
    channelUserId: string,
    text: string,
    media?: ReplyMedia[],
    messageStyle: MessageStyle = "unico",
  ): Promise<void> {
    const chunks = chunkReply(text, 1400, messageStyle);
    if (chunks.length === 0 && (!media || media.length === 0)) return;
    const adapter = pickAdapter(channel);
    const res = await adapter.sendReply(
      { channel, channelUserId, chunks, ...(media && media.length > 0 ? { media } : {}) },
      this.env,
    );
    if (!res.ok) {
      console.warn(
        "[SupportAgent] channel send failed",
        JSON.stringify({ channel, windowExpired: Boolean(res.windowExpired), error: res.error }),
      );
    }
  }
}
