/**
 * Single-Step Soul Interpretation Service (role-card-v2.1)
 *
 * - Primary: OpenAI gpt-6.2-sol (reasoning_effort: "low" + JSON mode + SSE streaming)
 * - Fallback: DeepSeek Flash (thinking disabled + JSON mode) when OpenAI key hits quota/rate limits or upstream errors
 * - Anchored strictly to public GitHub role-card evidence (no README snippets, no private stats)
 * - Global 7-day KV cache per username (soul_v8:zh:) so repeat visits cost $0
 */

import type { Bindings, KVNamespaceLike } from "@/shared/types/bindings";
import type {
  ProfileDataResponse,
  SoulPortraitResult,
  SoulTraitItem,
} from "@/shared/types/profile";
import {
  buildFallbackSoulPortrait,
  buildProductionRoleCardEvidence,
  normalizeRoleCardPalette,
  SOUL_LEAK_TEXT,
  SOUL_ROLE_CARD_SYSTEM_PROMPT,
  validateRoleCardFields,
} from "./role-card";

export const SOUL_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const SOUL_LOCK_TTL_SECONDS = 75;
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const SOUL_PROVIDER_TIMEOUT_MS = 35_000;
const SOUL_TOTAL_DEADLINE_MS = 60_000; // Strictly below SOUL_LOCK_TTL_SECONDS (75s)
const DEFAULT_OPENAI_SOUL_MODEL = "gpt-6.2-sol";
const DEFAULT_DEEPSEEK_SOUL_MODEL = "deepseek-flash";
const OPENAI_REASONING_EFFORT = "low";
const OPENAI_MAX_COMPLETION_TOKENS = 1536;
const DEEPSEEK_MAX_TOKENS = 1024;
const DEEPSEEK_TEMPERATURE = 0.45;
const HARD_QUOTA_PATTERN = /insufficient_quota|billing|credit|account_deactivated/i;
const RATE_LIMIT_PATTERN = /rate_limit|limit_exceeded|quota|too_many_requests/i;
const HARD_QUOTA_COOLDOWN_SECONDS = 10 * 60; // 10 minutes
const RATE_LIMIT_COOLDOWN_SECONDS = 60; // 1 minute

export type SoulProviderId = "openai" | "deepseek";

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

export interface SoulProviderSpec {
  id: SoulProviderId;
  label: "OpenAI" | "DeepSeek";
  url: string;
  apiKey: string;
  model: string;
  buildBody: (messages: Array<{ role: "system" | "user"; content: string }>) => Record<string, unknown>;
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

  return new SoulProviderError(`${provider.label} API error ${status}: ${body}`, {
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
  } catch {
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
  } catch {
    // Non-fatal
  }
}

export const SOUL_SYSTEM_PROMPT = SOUL_ROLE_CARD_SYSTEM_PROMPT;

// Skip v7/v6 narratives generated under legacy prompts.
export function getSoulCacheKey(username: string, _locale = "zh"): string {
  return `soul_v8:zh:${username.toLowerCase()}`;
}

export function getSoulLockKey(username: string, _locale = "zh"): string {
  return `soul_lock_v8:zh:${username.toLowerCase()}`;
}

export async function getCachedSoulPortrait(
  kv: KVNamespaceLike | undefined,
  username: string,
  locale = "zh"
): Promise<SoulPortraitResult | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(getSoulCacheKey(username, locale));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SoulPortraitResult;
    if (parsed.locale !== "zh") return null;
    return { ...parsed, cached: true };
  } catch {
    return null;
  }
}

export async function saveCachedSoulPortrait(
  kv: KVNamespaceLike | undefined,
  result: SoulPortraitResult
): Promise<void> {
  if (!kv || result.locale !== "zh") return;
  try {
    await kv.put(
      getSoulCacheKey(result.username, result.locale),
      JSON.stringify({ ...result, cached: false }),
      { expirationTtl: SOUL_CACHE_TTL_SECONDS }
    );
  } catch {
    // Non-fatal
  }
}

export function normalizeSoulResponse(
  rawText: string,
  username: string,
  _locale: string,
  model: string,
  allowedRefs?: Set<string>
): SoulPortraitResult {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } else {
      throw new Error("Soul model did not return valid JSON");
    }
  }

  const palette = normalizeRoleCardPalette(parsed.palette);

  const rawTraits = Array.isArray(parsed.traits) ? parsed.traits : [];
  const traits: SoulTraitItem[] = rawTraits
    .slice(0, 3)
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      return {
        label: String(obj.label || "").trim(),
        evidence: String(obj.evidence || "").trim(),
      };
    })
    .filter((t) => t.label && t.evidence && !SOUL_LEAK_TEXT.test(t.evidence));

  const rawTagline = String(parsed.tagline || "").trim();
  const movieWork = String(parsed.movieWork || "").trim();
  const movieRole = String(parsed.movieRole || "").trim();
  const gazeParagraph = String(parsed.gazeParagraph || "").trim();

  if (!rawTagline || !movieRole || !gazeParagraph) {
    throw new Error("Soul JSON missing required narrative fields");
  }

  validateRoleCardFields(parsed, allowedRefs);

  const tagline =
    movieWork === "—" || /[。！？]$/.test(rawTagline)
      ? rawTagline
      : rawTagline + "。";

  return {
    username,
    locale: "zh",
    movieWork: movieWork || "《代码纪事》",
    movieRole,
    roleReason: String(parsed.roleReason || "").trim(),
    archetypeTitle: String(parsed.archetypeTitle || "").trim() || "静默造物者",
    tagline,
    traits,
    gazeParagraph,
    palette,
    generatedAt: Date.now(),
    model,
    cached: false,
  };
}

export type SoulStreamEvent =
  | { type: "status"; phase: "connecting" | "thinking" | "composing"; elapsedMs: number }
  | { type: "done"; result: SoulPortraitResult }
  | { type: "error"; message: string; code: string };

async function streamSoulCompletion(
  provider: SoulProviderSpec,
  messages: Array<{ role: "system" | "user"; content: string }>,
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
      streamError = new SoulProviderError(`${provider.label} stream error: ${errMsg}`, {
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
    if (err instanceof SoulProviderError) throw err;
    throw new SoulProviderError(
      `${provider.label} stream read failed: ${err instanceof Error ? err.message : String(err)}`,
      {
        provider: provider.id,
        code: "stream_read_error",
        fallbackEligible: true,
      }
    );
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

/**
 * Streams a single-step Soul Role-Card call via SSE callback.
 * Executes providers in priority order (OpenAI gpt-6.2-sol -> DeepSeek Flash)
 * with KV-backed quota cooldown and shared deadline budgeting.
 */
export async function generateSoulPortraitStream(
  env: Partial<Bindings>,
  profile: ProfileDataResponse,
  locale: string,
  onEvent: (event: SoulStreamEvent) => void
): Promise<SoulPortraitResult> {
  if (profile.meta?.includesPrivate !== false) {
    throw new Error("Soul generation requires a public profile");
  }

  const providers = resolveSoulProviders(env);
  if (providers.length === 0) {
    throw new Error("OPENAI_API_KEY or DEEPSEEK_API_KEY is not configured");
  }

  const evidencePacket = buildProductionRoleCardEvidence(profile);
  const startTime = Date.now();

  onEvent({ type: "status", phase: "connecting", elapsedMs: 0 });

  if (evidencePacket.evidence.length === 0) {
    const fallback = buildFallbackSoulPortrait(profile.identity.login, providers[0].model);
    onEvent({ type: "status", phase: "composing", elapsedMs: Date.now() - startTime });
    await saveCachedSoulPortrait(env.KV, fallback);
    onEvent({ type: "done", result: fallback });
    return fallback;
  }

  const allowedRefs = new Set(evidencePacket.evidence.map((item) => item.ref));
  const lockKey = getSoulLockKey(profile.identity.login, locale);
  if (env.KV) {
    try {
      await env.KV.put(lockKey, "1", { expirationTtl: SOUL_LOCK_TTL_SECONDS });
    } catch {
      // Non-fatal
    }
  }

  const messages: Array<{ role: "system" | "user"; content: string }> = [
    { role: "system", content: SOUL_ROLE_CARD_SYSTEM_PROMPT },
    {
      role: "user",
      content: `请基于以下纯 GitHub 公开证据，按要求输出角色卡 JSON：\n\n${JSON.stringify(evidencePacket, null, 2)}`,
    },
  ];

  try {
    onEvent({ type: "status", phase: "thinking", elapsedMs: Date.now() - startTime });

    let result: SoulPortraitResult | null = null;
    let lastError: unknown = null;

    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];
      const hasFallback = i < providers.length - 1;

      if (hasFallback && (await isProviderInCooldown(env.KV, provider.id))) {
        console.warn(
          `[Soul] Skipping ${provider.label} (${provider.model}) during cooldown; trying ${providers[i + 1].label} (${providers[i + 1].model})`
        );
        continue;
      }

      const remainingMs = SOUL_TOTAL_DEADLINE_MS - (Date.now() - startTime);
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
        result = normalizeSoulResponse(
          rawContent,
          profile.identity.login,
          locale,
          provider.model,
          allowedRefs
        );
        break;
      } catch (rawErr) {
        const err = normalizeProviderRuntimeError(provider, rawErr);
        lastError = err;

        if (hasFallback && err instanceof SoulProviderError && err.cooldownSeconds > 0) {
          await markProviderCooldown(env.KV, provider.id, err.cooldownSeconds, err.code);
        }

        const canFallback =
          hasFallback && err instanceof SoulProviderError && err.fallbackEligible;
        if (canFallback) {
          console.warn(
            `[Soul] ${provider.label} (${provider.model}) failed [${err.code}], falling back to ${providers[i + 1].label} (${providers[i + 1].model}):`,
            err.message
          );
          continue;
        }
        throw err;
      }
    }

    if (!result) {
      throw lastError ?? new Error("Soul generation failed across all providers");
    }

    await saveCachedSoulPortrait(env.KV, result);
    onEvent({ type: "done", result });
    return result;
  } finally {
    if (env.KV) {
      try {
        await env.KV.delete(lockKey);
      } catch {
        // Non-fatal
      }
    }
  }
}
