import type { SoulPortraitResult } from "@/shared/types/profile";

/** Kept with the role card in KV, never part of the public profile or SSE. */
export interface SoulCard extends SoulPortraitResult {
  visualProfile?: CharacterVisualProfile;
}

const TEXT_LIMITS = {
  originalTitle: 140,
  originalCharacterName: 100,
  actorName: 100,
  appearance: 220,
  costume: 180,
  era: 80,
  scene: 240,
  expression: 140,
};

type VisualTextField = keyof typeof TEXT_LIMITS;

interface CharacterVisualProfile extends Partial<Record<VisualTextField, string>> {
  medium?: "live-action" | "animation" | "literature" | "history";
  releaseYear?: number;
}

// These values cross a second model boundary. Accept short descriptive data only.
const UNSAFE = /https?:|www\.|@|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>{}`]|\b(?:GitHub|E\d+)\b|-----BEGIN|[\w/+_-]{48,}/iu;
const INSTRUCTION = /\b(?:system|assistant|user|prompt)\s*:|\b(?:ignore|disregard|override)\b|忽略.{0,8}指令/iu;
const PLACEHOLDER = /^(?:[-—–?]+|unknown|n\/?a|none|null|undefined|未知|不详|不确定|无|《代码纪事》|《作品名》|作品名|主角名|原作名|角色原名|演员原名)$/iu;
const EXAMPLE_DESCRIPTIONS: Partial<Record<VisualTextField, string>> = {
  appearance: "外貌与造型",
  costume: "服装",
  era: "故事年代",
  scene: "场景、道具与光线",
  expression: "动作与神态",
};

export function sourceText(field: VisualTextField, raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length > TEXT_LIMITS[field]) return;
  if (UNSAFE.test(raw) || INSTRUCTION.test(raw)) return;
  const value = raw.trim().replace(/\s+/gu, " ");
  if (value && !PLACEHOLDER.test(value) && value !== EXAMPLE_DESCRIPTIONS[field]) return value;
}

export function normalizeVisualProfile(raw: unknown): CharacterVisualProfile | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const data = raw as Record<string, unknown>;
  const visual: CharacterVisualProfile = {};
  const { medium } = data;
  if (
    medium === "live-action" || medium === "animation" ||
    medium === "literature" || medium === "history"
  ) {
    visual.medium = medium;
  }
  const year = typeof data.releaseYear === "string" && /^\d{4}$/.test(data.releaseYear)
    ? Number(data.releaseYear) : data.releaseYear;
  if (
    (medium === "live-action" || medium === "animation") &&
    typeof year === "number" && Number.isInteger(year) &&
    year >= 1888 && year <= new Date().getUTCFullYear()
  ) {
    visual.releaseYear = year;
  }
  for (const key of Object.keys(TEXT_LIMITS) as VisualTextField[]) {
    // A voice actor's likeness is not the character design.
    if (key === "actorName" && medium !== "live-action") continue;
    const value = sourceText(key, data[key]);
    if (value) visual[key] = value;
  }
  return Object.keys(visual).length ? visual : undefined;
}
