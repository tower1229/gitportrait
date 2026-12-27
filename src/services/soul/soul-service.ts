import type { Bindings } from "@/shared/types/bindings";
import { normalizeVisualProfile, type SoulCard } from "./character-visual";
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
import { getCachedSoulPortrait, markCompleted, publicReading, recentlyCompleted, saveCachedSoulPortrait } from "./soul-cache";
import { completeSoulReading, resolveSoulProviders, type SoulStreamEvent } from "./soul-provider";
import { acquireGenerationLock } from "../anti-abuse/generation-lock";
import { reserveDailyCap } from "../anti-abuse/daily-cap";
import { fetchGitHubProfileV4 } from "../github/graphql-profile-fetcher";

const SOUL_LOCK_TTL_MS = 120_000;
const CACHE_WRITE_MARGIN_MS = 5_000;

export function normalizeSoulResponse(
  rawText: string,
  username: string,
  _locale: string,
  model: string,
  allowedRefs?: Set<string>
): SoulCard {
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
  const visualProfile = normalizeVisualProfile(parsed.visualProfile);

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
  const movieWork = typeof parsed.movieWork === "string" ? parsed.movieWork.trim() : "";
  const movieRole = typeof parsed.movieRole === "string" ? parsed.movieRole.trim() : "";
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
    ...(visualProfile && { visualProfile }),
    generatedAt: Date.now(),
    model,
    cached: false,
  };
}

export async function generateSoulPortraitStream(
  env: Partial<Bindings>,
  profile: ProfileDataResponse,
  locale: string,
  onEvent: (event: SoulStreamEvent) => void,
  deadline?: number,
  persist: (card: SoulCard) => Promise<void> = card => saveCachedSoulPortrait(env.KV, card),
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
    await persist(fallback);
    onEvent({ type: "done", result: fallback });
    return fallback;
  }

  const allowedRefs = new Set(evidencePacket.evidence.map((item) => item.ref));
  const messages: Array<{ role: "system" | "user"; content: string }> = [
    { role: "system", content: SOUL_ROLE_CARD_SYSTEM_PROMPT },
    {
      role: "user",
      content: `请基于以下纯 GitHub 公开证据，按要求输出角色卡 JSON：\n\n${JSON.stringify(evidencePacket, null, 2)}`,
    },
  ];

  onEvent({ type: "status", phase: "thinking", elapsedMs: Date.now() - startTime });
  const { rawContent, model } = await completeSoulReading(
    env.KV, providers, messages, startTime, onEvent, deadline,
  );
  const result = normalizeSoulResponse(rawContent, profile.identity.login, locale, model, allowedRefs);
  await persist(result);
  const reading = publicReading(result);
  onEvent({ type: "done", result: reading });
  return reading;
}

// Prepare before starting SSE so the caller can still return a 404, 409 or 429.
// Only this layer owns the lease, including the public GitHub fetch.
export async function prepareSoulGeneration(env: Bindings, username: string) {
  const lock = await acquireGenerationLock(env.DB, `soul:${username.toLowerCase()}`, SOUL_LOCK_TTL_MS);
  if (!lock) return { kind: "busy" } as const;

  let streaming = false;
  try {
    const cached = await getCachedSoulPortrait(env.KV, username);
    if (cached) return { kind: "cached", result: cached } as const;
    if (await recentlyCompleted(env.DB, username)) return { kind: "busy" } as const;

    const profile = await fetchGitHubProfileV4({
      username,
      githubTokens: env.GITHUB_TOKENS,
      kv: env.KV,
    });
    const reservation = await reserveDailyCap(env, "soul");
    if (!reservation) return { kind: "exhausted" } as const;

    streaming = true;
    return {
      kind: "ready",
      async run(send: (event: SoulStreamEvent) => void) {
        try {
          await generateSoulPortraitStream(env, profile, "zh", send, lock.expiresAt - CACHE_WRITE_MARGIN_MS, async card => {
            await markCompleted(env.DB, username, lock);
            await saveCachedSoulPortrait(env.KV, card);
          });
        } catch (error) {
          await reservation.refund();
          throw error;
        } finally {
          await lock.release();
        }
      },
    } as const;
  } finally {
    if (!streaming) await lock.release();
  }
}
