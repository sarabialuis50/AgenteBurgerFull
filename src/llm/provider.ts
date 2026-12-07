import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { Env } from "../env";

export type LlmProvider = "openai" | "anthropic" | "google";

export const CURATED_MODELS: { id: string; label: string; provider: LlmProvider }[] = [
  { id: "gpt-4o-mini", label: "GPT-4o mini (rápido y económico)", provider: "openai" },
  { id: "gpt-4o", label: "GPT-4o (equilibrado)", provider: "openai" },
  { id: "gpt-4.1-mini", label: "GPT-4.1 mini", provider: "openai" },
  { id: "gpt-4.1", label: "GPT-4.1", provider: "openai" },
  { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5", provider: "anthropic" },
  { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5", provider: "anthropic" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "google" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", provider: "google" },
];

const DEFAULT_MODEL_BY_PROVIDER: Record<LlmProvider, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-haiku-4-5-20251001",
  google: "gemini-2.5-flash",
};

export interface LlmOverrides {
  provider?: string;
  model?: string;
  apiKey?: string;
}

export interface ResolvedModel {
  provider: LlmProvider;
  modelId: string;
  model: any;
}

function keyForProvider(env: Env, provider: LlmProvider): string | undefined {
  if (provider === "anthropic") return env.ANTHROPIC_API_KEY;
  if (provider === "google") return env.GOOGLE_API_KEY;
  return env.OPENAI_API_KEY;
}

export function resolveProvider(env: Env, override?: string): LlmProvider {
  const raw = (override || env.LLM_PROVIDER || "").trim().toLowerCase();
  if (raw === "openai" || raw === "anthropic" || raw === "google") {
    return raw;
  }
  if (env.OPENAI_API_KEY) return "openai";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  if (env.GOOGLE_API_KEY) return "google";
  return "openai";
}

function inferProviderFromModel(modelId: string): LlmProvider | null {
  if (/^claude/i.test(modelId)) return "anthropic";
  if (/^gemini/i.test(modelId)) return "google";
  if (/^(gpt|o\d)/i.test(modelId)) return "openai";
  return null;
}

export function createModel(env: Env, overrides?: LlmOverrides): ResolvedModel {
  const ovModel = (overrides?.model ?? "").trim();
  const ovKey = (overrides?.apiKey ?? "").trim();

  let provider = resolveProvider(env, overrides?.provider);
  if (!overrides?.provider && ovModel) {
    provider = inferProviderFromModel(ovModel) ?? provider;
  }

  let apiKey = ovKey || keyForProvider(env, provider);
  let chosenModel = ovModel;

  if (!apiKey) {
    const order: LlmProvider[] = ["openai", "anthropic", "google"];
    for (const candidate of order) {
      const candidateKey = keyForProvider(env, candidate);
      if (candidateKey) {
        provider = candidate;
        apiKey = candidateKey;
        chosenModel = "";
        break;
      }
    }
  }

  const modelId =
    chosenModel ||
    (provider === "openai" ? env.OPENAI_MODEL : provider === "anthropic" ? env.ANTHROPIC_MODEL : env.GOOGLE_MODEL)?.trim() ||
    DEFAULT_MODEL_BY_PROVIDER[provider];

  if (provider === "anthropic") {
    const anthropic = createAnthropic({ apiKey: apiKey ?? "" });
    return { provider, modelId, model: anthropic(modelId) };
  }

  if (provider === "google") {
    const google = createGoogleGenerativeAI({ apiKey: apiKey ?? "" });
    return { provider, modelId, model: google(modelId) };
  }

  // IMPORTANTE: usar siempre .chat(modelId) (Chat Completions), NO openai(modelId) (Responses API).
  const openai = createOpenAI({ apiKey: apiKey ?? "" });
  return { provider: "openai", modelId, model: openai.chat(modelId) };
}

export function fallbackModel(env: Env, failedProvider: LlmProvider): ResolvedModel | null {
  const order: LlmProvider[] = ["openai", "anthropic", "google"];
  for (const candidate of order) {
    if (candidate === failedProvider) continue;
    const key = keyForProvider(env, candidate);
    if (key) {
      return createModel(env, { provider: candidate, apiKey: key });
    }
  }
  return null;
}
