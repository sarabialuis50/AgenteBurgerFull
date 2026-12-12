import type { Env } from "./env";
import { normalizeTimezone } from "./timezone";
import { maskLockedWording, normalizePlan, planAllowsSection, type PlanId } from "./plans";
import { Db } from "./db/client";
import {
  DEFAULT_WEEKLY_SCHEDULE,
  SETTING_KEYS,
  SettingsRepo,
  type BranchInfo,
  type WeeklySchedule,
} from "./db/settings";

export type TonePreset = "calido" | "formal" | "divertido";
export type MessageStyle = "unico" | "equilibrado" | "burbujas";

export interface AgentSuperpowers {
  orders: boolean;
  reservations: boolean;
  payments: boolean;
  media: boolean;
  handoff: boolean;
  reviews: boolean;
}

export const TONE_DESCRIPTIONS: Record<TonePreset, string> = {
  calido: "cálido, amable, cercano y natural, como un amigo atento; responde en español claro y conciso",
  formal: "formal, serio, profesional y respetuoso; trata siempre de usted en español claro",
  divertido: "relajado, cercano, ameno y con buen humor sin perder claridad ni precisión",
};

export interface RestaurantConfig {
  restaurantName: string;
  botName: string;
  /** Plan comercial contratado. Techo de funciones que controla el proveedor. */
  plan: PlanId;
  tone: string;
  tonePreset: TonePreset;
  messageStyle: MessageStyle;
  botActive: boolean;
  businessInfo: string;
  handoffKeywords: string;
  handoffKeywordsList: string[];
  superpowers: AgentSuperpowers;
  timezone: string;
  currency: string;
  phone: string;
  address: string;
  privacyEmail: string;
  branches: BranchInfo[];
  schedule: WeeklySchedule;
  maxPartyPerSlot: number;
  deliveryNotes: string;
  /** Costo de domicilio en la moneda del restaurante (0 = sin costo). */
  deliveryFee: number;
  /** Enlace del menú digital / app de pedidos externa (vacío = no configurado). */
  digitalMenuUrl: string;
  digitalMenuLabel: string;
  /** Ofrecer el menú digital al iniciar una conversación nueva. */
  offerDigitalMenu: boolean;
  llmProvider: string;
  llmModel: string;
  llmApiKey: string;
  deepseekModel: string;
  deepseekApiKey: string;
  bufferSeconds: number;
  instantFirstReply: boolean;
  dailyTurnCap: number;
  takeoverMinutes: number;
  optOutMessage: string;
  reviewUrl: string;
  followupEnabled: boolean;
  surveyEnabled: boolean;
  extraInstructions: string;
  waFreeMonthlyLimit: number;
  waMsgCostUsd: number;
  improvementsMode: "manual" | "copilot";
  kitchenOcultaPin: string;
  kitchenLocalPin: string;
  ownerWaNumber: string;
  ownerTelegramChatId: string;
  ownerEmail: string;
  alertHandoffWhatsapp: boolean;
  alertHandoffTelegram: boolean;
  alertHandoffEmail: boolean;
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function clampFloat(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseFloat(raw ?? "");
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export async function loadRestaurantConfig(env: Env): Promise<RestaurantConfig> {
  const raw = await new SettingsRepo(new Db(env.DB)).getAll();
  const plan = normalizePlan(env.PLAN);
  const restaurantName = raw[SETTING_KEYS.RESTAURANT_NAME]?.trim() || env.RESTAURANT_NAME || "Nuestro Restaurante";
  const botName = raw[SETTING_KEYS.BOT_NAME]?.trim() || env.BOT_NAME || `Asistente de ${restaurantName}`;
  const address = raw[SETTING_KEYS.ADDRESS]?.trim() || "Calle Principal #10-20";
  const phone = raw[SETTING_KEYS.PHONE]?.trim() || "+57 300 000 0000";

  const defaultBranches: BranchInfo[] = [
    { name: "Sede Principal", address, phone },
  ];

  const rawTonePreset = raw[SETTING_KEYS.TONE_PRESET]?.trim();
  const tonePreset: TonePreset =
    rawTonePreset === "formal" || rawTonePreset === "divertido" ? rawTonePreset : "calido";

  const rawMessageStyle = raw[SETTING_KEYS.MESSAGE_STYLE]?.trim();
  const messageStyle: MessageStyle =
    rawMessageStyle === "unico" || rawMessageStyle === "burbujas" ? rawMessageStyle : "equilibrado";

  const handoffKeywords = raw[SETTING_KEYS.HANDOFF_KEYWORDS]?.trim() || "";
  const handoffKeywordsList = handoffKeywords
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  return {
    restaurantName,
    botName,
    plan,
    tone: raw[SETTING_KEYS.TONE]?.trim() || TONE_DESCRIPTIONS[tonePreset],
    tonePreset,
    messageStyle,
    botActive: raw[SETTING_KEYS.BOT_ACTIVE] !== "0",
    businessInfo: raw[SETTING_KEYS.BUSINESS_INFO]?.trim() || "",
    handoffKeywords,
    handoffKeywordsList,
    superpowers: {
      orders: raw[SETTING_KEYS.POWER_ORDERS] !== "0",
      // El plan manda sobre el interruptor del panel: sin Plan PRO no hay reservas.
      reservations:
        planAllowsSection(plan, "reservations") && raw[SETTING_KEYS.POWER_RESERVATIONS] !== "0",
      payments: raw[SETTING_KEYS.POWER_PAYMENTS] !== "0",
      media: raw[SETTING_KEYS.POWER_MEDIA] !== "0",
      handoff: raw[SETTING_KEYS.POWER_HANDOFF] !== "0",
      reviews: raw[SETTING_KEYS.POWER_REVIEWS] === "1",
    },
    timezone: normalizeTimezone(raw[SETTING_KEYS.TIMEZONE]?.trim() || env.TIMEZONE),
    currency: raw[SETTING_KEYS.CURRENCY]?.trim() || env.CURRENCY || "COP",
    phone,
    address,
    privacyEmail: raw[SETTING_KEYS.PRIVACY_EMAIL]?.trim() || env.OWNER_EMAIL || "privacidad@restaurante.local",
    branches: parseJsonSafe<BranchInfo[]>(raw[SETTING_KEYS.BRANCHES_JSON], defaultBranches),
    schedule: parseJsonSafe<WeeklySchedule>(raw[SETTING_KEYS.SCHEDULE_JSON], DEFAULT_WEEKLY_SCHEDULE),
    maxPartyPerSlot: clampInt(raw[SETTING_KEYS.MAX_PARTY_PER_SLOT], 25, 1, 500),
    deliveryNotes:
      raw[SETTING_KEYS.DELIVERY_NOTES]?.trim() ||
      "Cobertura urbana estándar; tiempo estimado 35-50 min.",
    deliveryFee: clampInt(raw[SETTING_KEYS.DELIVERY_FEE], 0, 0, 1000000),
    digitalMenuUrl: raw[SETTING_KEYS.DIGITAL_MENU_URL]?.trim() || "",
    digitalMenuLabel: raw[SETTING_KEYS.DIGITAL_MENU_LABEL]?.trim() || "Menú digital",
    offerDigitalMenu: raw[SETTING_KEYS.DIGITAL_MENU_OFFER] !== "0",
    llmProvider: raw[SETTING_KEYS.LLM_PROVIDER]?.trim() || env.LLM_PROVIDER || "openai",
    llmModel: raw[SETTING_KEYS.LLM_MODEL]?.trim() || env.OPENAI_MODEL || "",
    llmApiKey: raw[SETTING_KEYS.LLM_API_KEY]?.trim() || "",
    deepseekModel: raw[SETTING_KEYS.DEEPSEEK_MODEL]?.trim() || env.DEEPSEEK_MODEL?.trim() || "deepseek-chat",
    deepseekApiKey: raw[SETTING_KEYS.DEEPSEEK_API_KEY]?.trim() || "",
    bufferSeconds: clampInt(raw[SETTING_KEYS.BUFFER_SECONDS] ?? env.BUFFER_SECONDS, 5, 2, 60),
    instantFirstReply: raw[SETTING_KEYS.INSTANT_FIRST_REPLY] !== "0",
    dailyTurnCap: clampInt(raw[SETTING_KEYS.DAILY_TURN_CAP], 50, 5, 500),
    takeoverMinutes: clampInt(raw[SETTING_KEYS.TAKEOVER_MINUTES], 60, 5, 1440),
    optOutMessage: maskLockedWording(
      raw[SETTING_KEYS.OPT_OUT_MESSAGE]?.trim() ||
        "Entendido, no te enviaremos más mensajes automáticos. Cuando quieras volver a pedir, escríbenos por aquí. ¡Que tengas un excelente día!",
      plan,
    ),
    reviewUrl: raw[SETTING_KEYS.REVIEW_URL]?.trim() || "",
    followupEnabled: raw[SETTING_KEYS.FOLLOWUP_ENABLED] === "1",
    surveyEnabled: raw[SETTING_KEYS.SURVEY_ENABLED] === "1",
    extraInstructions: raw[SETTING_KEYS.EXTRA_INSTRUCTIONS]?.trim() || "",
    waFreeMonthlyLimit: clampInt(raw[SETTING_KEYS.WA_FREE_MONTHLY_LIMIT], 1000, 0, 100000),
    waMsgCostUsd: clampFloat(raw[SETTING_KEYS.WA_MSG_COST_USD], 0.0125, 0, 1),
    improvementsMode: raw[SETTING_KEYS.IMPROVEMENTS_MODE] === "copilot" ? "copilot" : "manual",
    kitchenOcultaPin: raw[SETTING_KEYS.KITCHEN_OCULTA_PIN]?.trim() || env.KITCHEN_OCULTA_PIN?.trim() || "1111",
    kitchenLocalPin: raw[SETTING_KEYS.KITCHEN_LOCAL_PIN]?.trim() || env.KITCHEN_LOCAL_PIN?.trim() || "2222",
    ownerWaNumber: raw[SETTING_KEYS.OWNER_WA_NUMBER]?.trim() || env.OWNER_WA_NUMBER?.trim() || "",
    ownerTelegramChatId: raw[SETTING_KEYS.OWNER_TELEGRAM_CHAT_ID]?.trim() || env.OWNER_TELEGRAM_CHAT_ID?.trim() || "",
    ownerEmail: raw[SETTING_KEYS.OWNER_EMAIL]?.trim() || env.OWNER_EMAIL?.trim() || "",
    alertHandoffWhatsapp: raw[SETTING_KEYS.ALERT_HANDOFF_WHATSAPP] !== "0",
    alertHandoffTelegram: raw[SETTING_KEYS.ALERT_HANDOFF_TELEGRAM] !== "0",
    alertHandoffEmail: raw[SETTING_KEYS.ALERT_HANDOFF_EMAIL] !== "0",
  };
}

/** Tarifas aproximadas en USD por 1M de tokens (input / output). */
const MODEL_PRICING: Record<string, { inPer1M: number; outPer1M: number }> = {
  "gpt-4o-mini": { inPer1M: 0.15, outPer1M: 0.6 },
  "gpt-4o": { inPer1M: 2.5, outPer1M: 10.0 },
  "gpt-4.1-mini": { inPer1M: 0.4, outPer1M: 1.6 },
  "gpt-4.1": { inPer1M: 2.0, outPer1M: 8.0 },
  "claude-haiku-4-5-20251001": { inPer1M: 0.8, outPer1M: 4.0 },
  "claude-sonnet-4-5-20250929": { inPer1M: 3.0, outPer1M: 15.0 },
  "gemini-2.5-flash": { inPer1M: 0.15, outPer1M: 0.6 },
  "gemini-2.5-pro": { inPer1M: 1.25, outPer1M: 5.0 },
  "deepseek-chat": { inPer1M: 0.27, outPer1M: 1.1 },
  "deepseek-reasoner": { inPer1M: 0.55, outPer1M: 2.19 },
};

export function costOfUsage(
  modelId: string | null | undefined,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = (modelId && MODEL_PRICING[modelId]) || { inPer1M: 0.15, outPer1M: 0.6 };
  return (inputTokens / 1_000_000) * pricing.inPer1M + (outputTokens / 1_000_000) * pricing.outPer1M;
}
