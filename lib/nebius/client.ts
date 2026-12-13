// Server-only. Adapted from nerdconf/shipmas-starter nebius-open/ts/nebius.ts.
// Calls Nebius Token Factory (OpenAI-compatible) at https://api.tokenfactory.nebius.com/v1
// and returns live runtime telemetry for the NebiusModelBadge.
export const NEBIUS_DEFAULT_BASE_URL = "https://api.tokenfactory.nebius.com/v1";
const DEFAULT_TIMEOUT_MS = 9000;
const PLACEHOLDER_VALUES = new Set(["your-nebius-api-key", "your-active-nebius-model-id"]);

export interface NebiusConfig {
  apiKey: string;
  baseURL: string;
  model: string;
}

export interface NebiusTelemetry {
  provider: "nebius-token-factory";
  model: string;
  latencyMs: number;
  completionTokens: number | null;
  tokensPerSec: number | null;
}

export interface NebiusCompletionResult {
  text: string;
  telemetry: NebiusTelemetry;
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export interface NebiusChatOptions {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  json?: boolean;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

export function getNebiusConfig(env: Record<string, string | undefined> = process.env): NebiusConfig {
  const rawKey = (env.NEBIUS_API_KEY || "").trim();
  const apiKey = PLACEHOLDER_VALUES.has(rawKey) ? "" : rawKey;
  const baseURL = (env.NEBIUS_BASE_URL || NEBIUS_DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  const rawModel = (env.NEBIUS_MODEL_ID || env.NEBIUS_MODEL || "").trim();
  const model = PLACEHOLDER_VALUES.has(rawModel) ? "" : rawModel;
  if (!apiKey) throw new Error("Missing NEBIUS_API_KEY in environment.");
  if (!model)
    throw new Error(
      "Missing NEBIUS_MODEL_ID in environment. Pick an active model from the Nebius Token Factory catalog."
    );
  return { apiKey, baseURL, model };
}

export function isNebiusConfigured(env: Record<string, string | undefined> = process.env): boolean {
  try {
    getNebiusConfig(env);
    return true;
  } catch {
    return false;
  }
}

/** POST /chat/completions with a hard timeout; returns text + live telemetry. */
export async function chatWithNebius(
  messages: ChatMessage[],
  options: NebiusChatOptions = {}
): Promise<NebiusCompletionResult> {
  const cfg = getNebiusConfig(options.env);
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const started = performance.now();
  try {
    const body: Record<string, unknown> = {
      model: cfg.model,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? 400,
      messages,
    };
    if (options.json) body.response_format = { type: "json_object" };
    const response = await doFetch(`${cfg.baseURL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Nebius HTTP ${response.status}: ${text.slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      model?: string;
      usage?: { completion_tokens?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const completionTokens =
      typeof data.usage?.completion_tokens === "number" ? data.usage.completion_tokens : null;
    const tokensPerSec =
      completionTokens && completionTokens > 0
        ? Number(((completionTokens / latencyMs) * 1000).toFixed(1))
        : null;
    return {
      text: data.choices?.[0]?.message?.content?.trim() || "",
      telemetry: {
        provider: "nebius-token-factory",
        model: data.model || cfg.model,
        latencyMs,
        completionTokens,
        tokensPerSec,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
