import { setTimeout as sleep } from "node:timers/promises";
import { createSources } from "./sources";
import type { Item, Provider, Search, Source, Sources } from "./types";
import {
  computeDHash,
  evaluateComposition,
  isNearDuplicate,
  optimizeImage,
  type EvaluatedComposition,
  type OptimizedImage,
} from "./process-image";
import { digest, MAX_IMAGE_BYTES } from "./release";
import { extToContentType } from "../../src/services/wallpapers/r2-wallpapers";

export interface AcceptedPhoto extends OptimizedImage {
  id: string;
  hash: string;
  provider: Provider;
  topic: string;
  path: string;
  composition: EvaluatedComposition;
  aiScore?: number;
}

const COMMONS_TOPICS: Array<[string, string[]]> = [
  ["mountain", ["mountain ranges", "mountain peaks", "mountain panorama"]],
  ["forest", ["forest mist", "forest trail", "forest sunlight"]],
  ["desert", ["desert sand dunes", "sandstone arches", "desert landscape"]],
  ["coast", ["coast cliffs", "beach aerial", "waves rocky shore"]],
  ["waterfall", ["waterfall landscape", "waterfall rocks", "waterfall gorge"]],
  ["glacier", ["glacier ice", "glacier mountains", "iceberg landscape"]],
  ["meadow", ["meadow flowers", "meadow landscape", "grassland hills"]],
  ["night", ["milky way landscape", "aurora borealis", "stars landscape"]],
  ["lake", ["lake reflections", "lake alpine", "lake sunrise"]],
  ["canyon", ["canyon landscape", "canyon light", "canyon river"]],
  ["island", ["island aerial", "island landscape", "island lagoon"]],
  ["river", ["river bends", "river landscape", "river delta"]],
  ["cloud", ["cloud mountain", "cloud inversion", "cloud seascape"]],
  ["volcano", ["volcano landscape", "volcano crater", "volcano sunset"]],
  ["field", ["field wheat", "field lavender", "field terraces"]],
  ["valley", ["valley fog", "valley hills", "valley autumn"]],
];

function isoWeekIndex(date = new Date()): number {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  return Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

function buildWeeklySearches(count = 4): Search[] {
  const week = isoWeekIndex();
  const variantIdx = week % 3;
  const start = (week * 3) % COMMONS_TOPICS.length;
  const out: Search[] = [];
  for (let i = 0; i < Math.min(count, COMMONS_TOPICS.length); i++) {
    const [topic, variants] = COMMONS_TOPICS[(start + i) % COMMONS_TOPICS.length];
    out.push({ topic, query: variants[variantIdx] });
  }
  return out;
}

async function discover(
  sources: Sources,
  providers: Provider[],
  maxAdd: number,
) {
  const errors: string[] = [];
  const seenIds = new Set<string>();

  async function search(provider: "bing" | "commons", queries: Search[]) {
    const source = sources[provider];
    const unique: Item[] = [];
    if (!source || !providers.includes(provider)) return unique;

    for (const [index, query] of queries.entries()) {
      const result = await source.search(query);
      if ("error" in result) {
        const label = provider === "bing" ? "bing" : `commons(${query.topic})`;
        errors.push(`${label}:${result.error}`);
        if (result.error === "http-429" || result.error === "busy") break;
      } else {
        for (const item of result.items) {
          const key = `${item.provider}:${item.id}`;
          if (seenIds.has(key)) continue;
          seenIds.add(key);
          unique.push(item);
        }
      }
      if (provider === "commons") await sleep(800);
      else if (index < queries.length - 1) await sleep(600);
    }
    return unique;
  }

  const bing = await search("bing", Array.from(
    { length: Math.min(8, maxAdd * 2) },
    () => ({ topic: "unknown", query: "bing" }),
  ));
  const commons = await search("commons", buildWeeklySearches());
  const candidates: Item[] = [];
  for (let i = 0; i < Math.max(bing.length, commons.length); i++) {
    if (bing[i]) candidates.push(bing[i]);
    if (commons[i]) candidates.push(commons[i]);
  }
  return { candidates, discovered: { bing: bing.length, commons: commons.length, errors } };
}

async function scoreWithGemini({ bytes, ext }: OptimizedImage, apiKey: string): Promise<number | null> {
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "You are a photography editor selecting calm, atmospheric, text-friendly landscape wallpapers for a minimalist Chinese poetry poster. Rate this photo 0-100 on aesthetic quality, cleanliness, composition, and space for headline text. Penalize watermarks, embedded text, clutter, faces/portraits, collages, or low quality. Return ONLY JSON: {\"score\": <integer 0-100>}.",
                },
                {
                  inline_data: {
                    mime_type: extToContentType(ext),
                    data: bytes.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            response_mime_type: "application/json",
            temperature: 0.1,
          },
        }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const parsed = JSON.parse(raw) as { score?: number };
    return typeof parsed.score === "number" && Number.isFinite(parsed.score)
      ? Math.round(parsed.score)
      : null;
  } catch {
    return null;
  }
}

interface SelectionOptions {
  enabledProviders: Provider[];
  maxAdd: number;
  geminiKey: string;
  aiMinScore: number;
}

async function evaluateCandidate(
  item: Item,
  source: Source,
  { geminiKey, aiMinScore }: SelectionOptions,
  seenHashes: ReadonlySet<string>,
  seenDHashes: readonly string[],
) {
  const dl = await source.download(item);
  if ("error" in dl) return "failedDownload";

  let optimized;
  try {
    optimized = await optimizeImage(dl.bytes, `${item.provider}:${item.id}`);
  } catch {
    return "rejectedQuality";
  }
  const { bytes, width, height, ext } = optimized;
  const aspect = width / height;
  if (bytes.byteLength > MAX_IMAGE_BYTES || width < 960 || height < 640 || aspect < 0.5 || aspect > 2) {
    return "rejectedQuality";
  }

  const hash = digest(bytes);
  if (seenHashes.has(hash)) return "skippedDuplicate";
  const dHash = await computeDHash(bytes);
  if (seenDHashes.some(prev => isNearDuplicate(prev, dHash, 5))) return "skippedDuplicate";

  const composition = await evaluateComposition(bytes, width, height);
  if (composition.mode === 3 && composition.blur > 0.72) return "rejectedQuality";

  const aiScore = geminiKey ? await scoreWithGemini(optimized, geminiKey) : null;
  if (aiScore !== null && aiScore < aiMinScore) return "rejectedQuality";

  const photo: AcceptedPhoto = {
    id: hash.slice(0, 10),
    hash,
    provider: item.provider,
    topic: item.topic,
    path: `/static/wall/${hash}.${ext}`,
    ...optimized,
    composition,
    ...(aiScore !== null ? { aiScore } : {}),
  };
  return { photo, dHash };
}

export async function selectCandidates(existingHashes: string[], options: SelectionOptions) {
  const { enabledProviders, maxAdd } = options;
  const sources = createSources({});
  const { candidates, discovered } = await discover(sources, enabledProviders, maxAdd);
  const seenHashes = new Set(existingHashes);
  const seenDHashes: string[] = [];
  const accepted: AcceptedPhoto[] = [];
  const counts = { skippedDuplicate: 0, rejectedQuality: 0, failedDownload: 0 };
  const providerCap = Math.ceil(maxAdd * 0.6);
  const acceptedByProvider: Partial<Record<Provider, number>> = {};

  const maxAttempts = Math.min(candidates.length, maxAdd * 6);
  for (let i = 0; i < maxAttempts && accepted.length < maxAdd; i++) {
    const item = candidates[i];
    if (
      enabledProviders.length > 1 &&
      (acceptedByProvider[item.provider] ?? 0) >= providerCap &&
      candidates.slice(i + 1).some((c) => c.provider !== item.provider)
    ) {
      continue;
    }

    const source = sources[item.provider];
    if (!source) continue;
    const result = await evaluateCandidate(item, source, options, seenHashes, seenDHashes);
    if (typeof result === "string") {
      counts[result]++;
      continue;
    }

    seenHashes.add(result.photo.hash);
    seenDHashes.push(result.dHash);
    acceptedByProvider[item.provider] = (acceptedByProvider[item.provider] ?? 0) + 1;
    accepted.push(result.photo);
    if (accepted.length < maxAdd) await sleep(500);
  }

  return { discovered, accepted, ...counts };
}
