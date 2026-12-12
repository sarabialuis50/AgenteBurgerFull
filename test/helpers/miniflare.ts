import { Miniflare } from "miniflare";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");

const INLINE_WORKER = `
export default {
  async fetch() {
    return new Response("ok", { status: 200 });
  }
};
`;

export async function createTestEnv() {
  const mf = new Miniflare({
    enableDevRegistry: false,
    workers: [
      {
        dev: {
          unsafeRegisterWorker: false,
        },
        config: {
          name: "agente-test",
          compatibilityDate: "2026-05-01",
          compatibilityFlags: ["nodejs_compat"],
          manifest: {
            mainModule: "index.js",
            modules: {
              "index.js": { type: "esm", contents: INLINE_WORKER },
            },
          },
          env: {
            DB: { type: "d1", id: "restaurante-test-db" },
          },
        },
      },
    ],
  });

  const db = await mf.getD1Database("DB", "agente-test");
  const schemaSql = fs.readFileSync(path.join(ROOT, "src", "db", "schema.sql"), "utf-8");

  const statements = schemaSql
    .split(";")
    .map((chunk) =>
      chunk
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await db.exec(stmt);
  }

  const agentCalls: { doName: string; payload: unknown }[] = [];
  const agentNs = {
    idFromName(name: string) {
      return { toString: () => name, name } as unknown as DurableObjectId;
    },
    get(id: DurableObjectId) {
      const doName = (id as unknown as { name?: string }).name ?? id.toString();
      return {
        async fetch(_input: RequestInfo | URL, init?: RequestInit) {
          let payload: unknown = null;
          if (typeof init?.body === "string") {
            try {
              payload = JSON.parse(init.body);
            } catch {
              payload = init.body;
            }
          }
          agentCalls.push({ doName, payload });
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      };
    },
  } as unknown as DurableObjectNamespace;

  const env = {
    DB: db as unknown as D1Database,
    AGENT: agentNs,
    RESTAURANT_NAME: "Burger Full",
    BOT_NAME: "Asistente Burger Full",
    TIMEZONE: "America/Bogota",
    CURRENCY: "COP",
    PLAN: "plus",
    BUFFER_SECONDS: "12",
    LLM_PROVIDER: "openai",
    OPENAI_MODEL: "gpt-4o-mini",
    APP_SECRET: "test_app_secret_123",
    WHATSAPP_VERIFY_TOKEN: "wa_verify_123",
    WHATSAPP_ACCESS_TOKEN: "wa_token_test",
    WHATSAPP_PHONE_NUMBER_ID: "123456789",
    META_VERIFY_TOKEN: "meta_verify_123",
    PAGE_ACCESS_TOKEN: "page_token_test",
    TELEGRAM_BOT_TOKEN: "tg_token_test",
    TELEGRAM_WEBHOOK_SECRET: "tg_secret_123",
    DASHBOARD_PASSWORD: "super_secret_password",
    OPENAI_API_KEY: "sk-test-key",
  };

  return { mf, db: env.DB, env, agentCalls };
}
