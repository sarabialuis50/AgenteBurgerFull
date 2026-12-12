export interface Env {
  // Bindings de Cloudflare
  DB: D1Database;
  KB?: VectorizeIndex;
  AI?: Ai;
  AGENT: DurableObjectNamespace;

  // Variables de configuración (wrangler.toml [vars])
  RESTAURANT_NAME?: string;
  BOT_NAME?: string;
  TIMEZONE?: string;
  CURRENCY?: string;
  /** Plan comercial: basico | pro | plus. Lo controla el proveedor. */
  PLAN?: string;
  BUFFER_SECONDS?: string;
  LLM_PROVIDER?: string;
  OPENAI_MODEL?: string;
  DEEPSEEK_MODEL?: string;
  ANTHROPIC_MODEL?: string;
  GOOGLE_MODEL?: string;
  WEB_ALLOWED_ORIGINS?: string;
  DASHBOARD_BASE_URL?: string;

  // Secretos (wrangler secret put)
  APP_SECRET?: string;
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  META_VERIFY_TOKEN?: string;
  PAGE_ACCESS_TOKEN?: string;
  PAGE_ID?: string;
  INSTAGRAM_ACCESS_TOKEN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  OPENAI_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  DASHBOARD_PASSWORD?: string;
  KITCHEN_OCULTA_PIN?: string;
  KITCHEN_LOCAL_PIN?: string;
  OWNER_TELEGRAM_CHAT_ID?: string;
  OWNER_WA_NUMBER?: string;
  OWNER_EMAIL?: string;
  RESEND_API_KEY?: string;
}
