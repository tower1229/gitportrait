import type { Bindings, KVNamespaceLike } from "@/shared/types/bindings";
import { logWarn } from "@/api/utils/logger";
import type { SoulPortraitResult } from "@/shared/types/profile";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const SOUL_PROVIDER_TIMEOUT_MS = 35_000;
const SOUL_TOTAL_DEADLINE_MS = 60_000;
const DEFAULT_OPENAI_SOUL_MODEL = "gpt-6.2-sol";
const DEFAULT_DEEPSEEK_SOUL_MODEL = "deepseek-flash";
const OPENAI_REASONING_EFFORT = "low";
// Leave room for the visual reference at the end of the same JSON response.
const OPENAI_MAX_COMPLETION_TOKENS = 2048;
const DEEPSEEK_MAX_TOKENS = 1536;
const DEEPSEEK_TEMPERATURE = 0.45;
const HARD_QUOTA_PATTERN = /insufficient_quota|billing|credit|account_deactivated/i;
const RATE_LIMIT_PATTERN = /rate_limit|limit_exceeded|quota|too_many_requests/i;
const HARD_QUOTA_COOLDOWN_SECONDS = 10 * 60; // 10 minutes
const RATE_LIMIT_COOLDOWN_SECONDS = 60; // 1 minute

type SoulProviderId = "openai" | "deepseek";

interface SoulProviderErrorOptions {
  provider: SoulProviderId;
  status?: number;
  code: string;
  fallbackEligible: boolean;
  cooldownSeconds?: number;
}

class SoulProviderError extends Error {
  readonly provider: SoulProviderId;
  readonly status?: number;
  readonly code: string;
  readonly fallbackEligible: boolean;
  readonly cooldownSeconds: number;

  constructor(message: string, opts: SoulProviderErrorOptions) {
    super(message);
    this.name = "SoulProviderError";
    this.provider = opts.provider;
    this.status = opts.status;
    this.code = opts.code;
    this.fallbackEligible = opts.fallbackEligible;
    this.cooldownSeconds = opts.cooldownSeconds ?? 0;
  }
}

interface SoulProviderSpec {
  id: SoulProviderId;
  label: "OpenAI" | "DeepSeek";
  url: string;
  apiKey: string;
  model: string;
  buildBody: (messages: Messages) => Record<string, unknown>;
}

export function getSoulProviderCooldownKey(provider: SoulProviderId): string {
  return `soul_provider_cooldown:${provider}`;
}

function resolveOpenAISoulModel(env: Partial<Bindings>): string {
  const configured = env.AI_MODEL_SOUL?.trim();
  if (configured && !/^deepseek/i.test(configured)) {
    return configured;
  }
  return DEFAULT_OPENAI_SOUL_MODEL;
}

function resolveDeepSeekSoulModel(env: Partial<Bindings>): string {
  const flash = env.AI_MODEL_FLASH?.trim();
  if (flash) return flash;
  const soul = env.AI_MODEL_SOUL?.trim();
  if (soul && /^deepseek/i.test(soul)) {
    return soul;
  }
  return DEFAULT_DEEPSEEK_SOUL_MODEL;
}

/**
 * Resolves configured soul text providers in priority order:
 * 1. OpenAI (primary, default gpt-6.2-sol)
 * 2. DeepSeek Flash (fallback, default deepseek-flash)
 */
export function resolveSoulProviders(env: Partial<Bindings>): SoulProviderSpec[] {
  const providers: SoulProviderSpec[] = [];
  const openaiApiKey = env.OPENAI_API_KEY?.trim();
  if (openaiApiKey) {
    const model = resolveOpenAISoulModel(env);
    providers.push({
      id: "openai",
      label: "OpenAI",
      url: OPENAI_API_URL,
      apiKey: openaiApiKey,
      model,
      buildBody: (messages) => ({
        model,
        stream: true,
        reasoning_effort: OPENAI_REASONING_EFFORT,
        response_format: { type: "json_object" },
        max_completion_tokens: OPENAI_MAX_COMPLETION_TOKENS,
        messages,
      }),
    });
  }

  const deepseekApiKey = env.DEEPSEEK_API_KEY?.trim();
  if (deepseekApiKey) {
    const model = resolveDeepSeekSoulModel(env);
    providers.push({
      id: "deepseek",
      label: "DeepSeek",
      url: DEEPSEEK_API_URL,
      apiKey: deepseekApiKey,
      model,
      buildBody: (messages) => ({
        model,
        stream: true,
        thinking: { type: "disabled" },
        response_format: { type: "json_object" },
        temperature: DEEPSEEK_TEMPERATURE,
        max_tokens: DEEPSEEK_MAX_TOKENS,
        messages,
      }),
    });
  }

  return providers;
}

function classifyProviderHttpError(
  provider: SoulProviderSpec,
  status: number,
  body: string
): SoulProviderError {
  const isHardQuota =
    status === 401 ||
    status === 402 ||
    status === 403 ||
    HARD_QUOTA_PATTERN.test(body);
  const isRateLimit = status === 429 || RATE_LIMIT_PATTERN.test(body);
  const isServerError = status >= 500;
  const fallbackEligible = isHardQuota || isRateLimit || isServerError;
  const cooldownSeconds = isHardQuota
    ? HARD_QUOTA_COOLDOWN_SECONDS
    : isRateLimit
      ? RATE_LIMIT_COOLDOWN_SECONDS
      : 0;
  const code = isHardQuota
    ? "quota_or_auth"
    : isRateLimit
      ? "rate_limited"
      : isServerError
        ? "upstream_5xx"
        : `http_${status}`;

  return new SoulProviderError(`${provider.label} API error ${status}`, {
    provider: provider.id,
    status,
    code,
    fallbackEligible,
    cooldownSeconds,
  });
}

function normalizeProviderRuntimeError(
  provider: SoulProviderSpec,
  err: unknown
): SoulProviderError | unknown {
  if (err instanceof SoulProviderError) return err;
  if (err instanceof TypeError) {
    return new SoulProviderError(`${provider.label} network error: ${err.message}`, {
      provider: provider.id,
      code: "network_error",
      fallbackEligible: true,
    });
  }
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return new SoulProviderError(`${provider.label} request timed out`, {
      provider: provider.id,
      code: "timeout",
      fallbackEligible: true,
    });
  }
  return err;
}

async function isProviderInCooldown(
  kv: KVNamespaceLike | undefined,
  provider: SoulProviderId
): Promise<boolean> {
  if (!kv || typeof kv.get !== "function") return false;
  try {
    return Boolean(await kv.get(getSoulProviderCooldownKey(provider)));
  } catch (error) {
    logWarn("soul.cooldown.read_failed", { provider, error });
    return false;
  }
}

async function markProviderCooldown(
  kv: KVNamespaceLike | undefined,
  provider: SoulProviderId,
  seconds: number,
  reason: string
): Promise<void> {
  if (!kv || typeof kv.put !== "function" || seconds <= 0) return;
  try {
    await kv.put(getSoulProviderCooldownKey(provider), reason, {
      expirationTtl: seconds,
    });
  } catch (error) {
    logWarn("soul.cooldown.write_failed", { provider, error });
  }
}

type Messages = Array<{ role: "system" | "user"; content: string }>;

export type SoulStreamEvent =
  | { type: "status"; phase: "connecting" | "thinking" | "composing"; elapsedMs: number }
  | { type: "done"; result: SoulPortraitResult }
  | { type: "error"; message: string; code: string };

async function streamSoulCompletion(
  provider: SoulProviderSpec,
  messages: Messages,
  startTime: number,
  timeoutMs: number,
  onEvent: (event: SoulStreamEvent) => void
): Promise<string> {
  const response = await fetch(provider.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(provider.buildBody(messages)),
  });

  if (!response.ok) {
    const errText = (await response.text()).slice(0, 240);
    throw classifyProviderHttpError(provider, response.status, errText);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new SoulProviderError(`${provider.label} stream body unavailable`, {
      provider: provider.id,
      code: "stream_unavailable",
      fallbackEligible: true,
    });
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let contentAcc = "";
  let lastHeartbeat = startTime;
  let currentPhase: "thinking" | "composing" = "thinking";
  let streamError: SoulProviderError | null = null;

  const processSseLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;

    let chunk: {
      error?: { message?: string; code?: string; type?: string };
      choices?: Array<{
        delta?: { content?: string; reasoning_content?: string };
      }>;
    };
    try {
      chunk = JSON.parse(payload);
    } catch {
      // Ignore malformed SSE chunks
      return;
    }

    if (chunk.error) {
      const errMsg = `${chunk.error.code || chunk.error.type || "stream_error"}: ${chunk.error.message || ""}`.slice(
        0,
        240
      );
      const isHardQuota = HARD_QUOTA_PATTERN.test(errMsg);
      const isRateLimit = RATE_LIMIT_PATTERN.test(errMsg);
      streamError = new SoulProviderError(`${provider.label} stream error`, {
        provider: provider.id,
        code: isHardQuota ? "quota_or_auth" : isRateLimit ? "rate_limited" : "stream_error",
        fallbackEligible: true,
        cooldownSeconds: isHardQuota
          ? HARD_QUOTA_COOLDOWN_SECONDS
          : isRateLimit
            ? RATE_LIMIT_COOLDOWN_SECONDS
            : 0,
      });
      return;
    }

    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;

    if (delta.content) {
      contentAcc += delta.content;
      if (currentPhase !== "composing") {
        currentPhase = "composing";
        onEvent({
          type: "status",
          phase: "composing",
          elapsedMs: Date.now() - startTime,
        });
        lastHeartbeat = Date.now();
      }
    }

    const now = Date.now();
    if (now - lastHeartbeat >= 2000) {
      onEvent({
        type: "status",
        phase: currentPhase,
        elapsedMs: now - startTime,
      });
      lastHeartbeat = now;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        processSseLine(line);
        if (streamError) throw streamError;
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => { /* A failed stream may already be closed. */ });
    if (err instanceof SoulProviderError) throw err;
    throw new SoulProviderError(
      `${provider.label} stream read failed: ${err instanceof Error ? err.message : String(err)}`,
      {
        provider: provider.id,
        code: "stream_read_error",
        fallbackEligible: true,
      }
    );
  } finally {
    reader.releaseLock();
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const line of buffer.split("\n")) {
      processSseLine(line);
      if (streamError) throw streamError;
    }
  }

  return contentAcc;
}

export async function completeSoulReading(
  kv: KVNamespaceLike | undefined,
  providers: SoulProviderSpec[],
  messages: Messages,
  startTime: number,
  onEvent: (event: SoulStreamEvent) => void,
  deadline = Infinity,
) {
  const end = Math.min(startTime + SOUL_TOTAL_DEADLINE_MS, deadline);
  let lastError: unknown = null;

  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    const hasFallback = i < providers.length - 1;

    if (hasFallback && (await isProviderInCooldown(kv, provider.id))) {
      logWarn("soul.provider.cooldown", { provider: provider.id });
      continue;
    }

    const remainingMs = end - Date.now();
    if (remainingMs <= 1000) {
      throw lastError ?? new Error("Soul generation deadline exceeded");
    }
    const timeoutMs = Math.min(SOUL_PROVIDER_TIMEOUT_MS, remainingMs);

    try {
      const rawContent = await streamSoulCompletion(
        provider,
        messages,
        startTime,
        timeoutMs,
        onEvent
      );
      return { rawContent, model: provider.model };
    } catch (rawErr) {
      const err = normalizeProviderRuntimeError(provider, rawErr);
      lastError = err;

      if (hasFallback && err instanceof SoulProviderError && err.cooldownSeconds > 0) {
        await markProviderCooldown(kv, provider.id, err.cooldownSeconds, err.code);
      }

      const canFallback =
        hasFallback && err instanceof SoulProviderError && err.fallbackEligible;
      if (canFallback) {
        logWarn("soul.provider.fallback", { provider: provider.id, code: err.code });
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error("Soul generation failed across all providers");
}
