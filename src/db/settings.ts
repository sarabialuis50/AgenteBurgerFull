import { Db } from "./client";

export interface ScheduleDay {
  open: string;
  close: string;
  closed?: boolean;
}

export type WeeklySchedule = Record<string, ScheduleDay>;

export interface BranchInfo {
  name: string;
  address: string;
  phone: string;
  notes?: string;
}

export const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = {
  lunes: { open: "12:00", close: "22:00" },
  martes: { open: "12:00", close: "22:00" },
  miercoles: { open: "12:00", close: "22:00" },
  jueves: { open: "12:00", close: "22:30" },
  viernes: { open: "12:00", close: "23:30" },
  sabado: { open: "12:00", close: "23:30" },
  domingo: { open: "12:00", close: "21:30" },
};

export const SETTING_KEYS = {
  RESTAURANT_NAME: "restaurant_name",
  BOT_NAME: "bot_name",
  TONE: "bot_tone",
  TONE_PRESET: "agent_tone_preset",
  MESSAGE_STYLE: "agent_message_style",
  BOT_ACTIVE: "bot_active",
  BUSINESS_INFO: "business_info",
  HANDOFF_KEYWORDS: "handoff_keywords",
  POWER_ORDERS: "power_orders",
  POWER_RESERVATIONS: "power_reservations",
  POWER_PAYMENTS: "power_payments",
  POWER_MEDIA: "power_media",
  POWER_HANDOFF: "power_handoff",
  POWER_REVIEWS: "power_reviews",
  TIMEZONE: "timezone",
  CURRENCY: "currency",
  PHONE: "restaurant_phone",
  ADDRESS: "restaurant_address",
  PRIVACY_EMAIL: "privacy_email",
  BRANCHES_JSON: "branches_json",
  SCHEDULE_JSON: "schedule_json",
  MAX_PARTY_PER_SLOT: "max_party_per_slot",
  DELIVERY_NOTES: "delivery_notes",
  DELIVERY_FEE: "delivery_fee",
  DIGITAL_MENU_URL: "digital_menu_url",
  DIGITAL_MENU_LABEL: "digital_menu_label",
  DIGITAL_MENU_OFFER: "digital_menu_offer",
  LLM_PROVIDER: "llm_provider",
  LLM_MODEL: "llm_model",
  LLM_API_KEY: "llm_api_key",
  DEEPSEEK_MODEL: "deepseek_model",
  DEEPSEEK_API_KEY: "deepseek_api_key",
  BUFFER_SECONDS: "buffer_seconds",
  INSTANT_FIRST_REPLY: "instant_first_reply",
  DAILY_TURN_CAP: "daily_turn_cap",
  TAKEOVER_MINUTES: "takeover_minutes",
  OPT_OUT_MESSAGE: "opt_out_message",
  REVIEW_URL: "review_url",
  FOLLOWUP_ENABLED: "followup_enabled",
  SURVEY_ENABLED: "survey_enabled",
  EXTRA_INSTRUCTIONS: "extra_instructions",
  WA_FREE_MONTHLY_LIMIT: "wa_free_monthly_limit",
  WA_MSG_COST_USD: "wa_msg_cost_usd",
  IMPROVEMENTS_MODE: "improvements_mode",
  KITCHEN_OCULTA_PIN: "kitchen_oculta_pin",
  KITCHEN_LOCAL_PIN: "kitchen_local_pin",
  OWNER_WA_NUMBER: "owner_wa_number",
  OWNER_TELEGRAM_CHAT_ID: "owner_telegram_chat_id",
  OWNER_EMAIL: "owner_email",
  ALERT_HANDOFF_WHATSAPP: "alert_handoff_whatsapp",
  ALERT_HANDOFF_TELEGRAM: "alert_handoff_telegram",
  ALERT_HANDOFF_EMAIL: "alert_handoff_email",
} as const;

export class SettingsRepo {
  constructor(private readonly db: Db) {}

  async get(key: string): Promise<string | null> {
    const row = await this.db.first<{ value: string }>(
      "SELECT value FROM settings WHERE key = ?",
      [key],
    );
    return row?.value ?? null;
  }

  async getAll(): Promise<Record<string, string>> {
    const rows = await this.db.all<{ key: string; value: string }>(
      "SELECT key, value FROM settings",
    );
    const out: Record<string, string> = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  async set(key: string, value: string): Promise<void> {
    await this.db.run(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  }

  async setMany(entries: Record<string, string>): Promise<void> {
    const statements = Object.entries(entries).map(([key, value]) => ({
      sql: `INSERT INTO settings (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [key, value],
    }));
    await this.db.batch(statements);
  }
}
