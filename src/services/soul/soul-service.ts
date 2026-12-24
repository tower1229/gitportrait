/**
 * Single-Step DeepSeek-Flash (thinking disabled, role-card-v2.1) Soul Interpretation Service
 *
 * Validated in rolecard1 -> rolecard2 -> rolecard3 multi-account trials:
 * - Single call to deepseek-flash with thinking disabled + JSON mode + max_tokens: 1024
 * - Anchored strictly to public GitHub role-card evidence (no README snippets, no private stats)
 * - Supports SSE streaming for Cloudflare Workers and responsive ~3.5-4.4s delivery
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
const SOUL_LOCK_TTL_SECONDS = 75;
const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_TIMEOUT_MS = 45_000;
const DEFAULT_SOUL_MODEL = "deepseek-flash";
const SOUL_MAX_TOKENS = 1024;
const SOUL_TEMPERATURE = 0.45;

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

/**
 * Streams a single-step DeepSeek-Flash (thinking disabled, role-card-v2.1) call via SSE callback.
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
  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not configured");
  }

  const model = env.AI_MODEL_SOUL?.trim() || env.AI_MODEL_FLASH?.trim() || DEFAULT_SOUL_MODEL;
  const evidencePacket = buildProductionRoleCardEvidence(profile);
  const startTime = Date.now();

  onEvent({ type: "status", phase: "connecting", elapsedMs: 0 });

  if (evidencePacket.evidence.length === 0) {
    const fallback = buildFallbackSoulPortrait(profile.identity.login, model);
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

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(DEEPSEEK_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        stream: true,
        thinking: { type: "disabled" },
        response_format: { type: "json_object" },
        temperature: SOUL_TEMPERATURE,
        max_tokens: SOUL_MAX_TOKENS,
        messages: [
          { role: "system", content: SOUL_ROLE_CARD_SYSTEM_PROMPT },
          {
            role: "user",
            content: `请基于以下纯 GitHub 公开证据，按要求输出角色卡 JSON：\n\n${JSON.stringify(evidencePacket, null, 2)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const errText = (await response.text()).slice(0, 240);
      throw new Error(`DeepSeek API error ${response.status}: ${errText}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("DeepSeek stream body unavailable");
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let contentAcc = "";
    let lastHeartbeat = startTime;
    let currentPhase: "thinking" | "composing" = "thinking";

    const processSseLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") return;

      try {
        const chunk = JSON.parse(payload) as {
          choices?: Array<{
            delta?: { content?: string; reasoning_content?: string };
          }>;
        };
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
      } catch {
        // Ignore malformed SSE chunks
      }
    };

    onEvent({ type: "status", phase: "thinking", elapsedMs: Date.now() - startTime });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        processSseLine(line);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split("\n")) {
        processSseLine(line);
      }
    }

    const result = normalizeSoulResponse(
      contentAcc,
      profile.identity.login,
      locale,
      model,
      allowedRefs
    );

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
