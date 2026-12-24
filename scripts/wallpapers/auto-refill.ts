import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { createSources } from "./sources";
import type { Item, Provider, Search } from "./types";
import {
  computeDHash,
  evaluateComposition,
  isNearDuplicate,
  optimizeImage,
  type EvaluatedComposition,
} from "./process-image";
import { digest, MAX_IMAGE_BYTES, MAX_POOL_SIZE } from "./release";
import type {
  WallpaperManifestItem as ManifestItem,
  WallpaperManifestPayload as ManifestPayload,
} from "../../src/shared/poster";

interface AcceptedPhoto {
  id: string;
  hash: string;
  provider: Provider;
  topic: string;
  path: string;
  bytes: Uint8Array;
  width: number;
  height: number;
  composition: EvaluatedComposition;
  aiScore?: number;
}

const CONTENT_PATH = /^\/static\/wall\/([a-f0-9]{64})\.(jpg|png|webp)$/;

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

function readEnvKey(file: string, key: string): string {
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8");
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)\\s*$`, "m");
  const match = text.match(re);
  if (!match) return "";
  return match[1].trim().replace(/^["']|["']$/g, "");
}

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

function hashOf(path: string): string {
  return CONTENT_PATH.exec(path)?.[1] ?? "";
}

function contentTypeFor(path: string): string {
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

async function fetchLiveManifest(appUrl: string): Promise<ManifestPayload> {
  const res = await fetch(`${appUrl}/wallpapers.json?t=${Date.now()}`, {
    headers: { "cache-control": "no-cache" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`读取线上 /wallpapers.json 失败：HTTP ${res.status}`);
  }
  if (res.headers.get("x-wallpaper-source") !== "r2") {
    return { version: 1, items: [] };
  }
  const data = (await res.json()) as ManifestPayload;
  if (data.version !== 1 || !Array.isArray(data.items)) {
    throw new Error("线上 manifest 格式无效");
  }
  return data;
}

async function scoreWithGemini(bytes: Buffer, apiKey: string): Promise<number | null> {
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
                    mime_type: "image/jpeg",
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

async function uploadAndPublish(
  appUrl: string,
  token: string,
  live: ManifestPayload,
  accepted: AcceptedPhoto[],
  cap: number,
) {
  for (const photo of accepted) {
    const filename = photo.path.slice("/static/wall/".length);
    const url = `${appUrl}/api/wallpapers/admin/files/${filename}`;
    const body = new Uint8Array(photo.bytes.byteLength);
    body.set(photo.bytes);
    const putRes = await fetch(url, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": contentTypeFor(photo.path),
      },
      body,
      signal: AbortSignal.timeout(30_000),
    });
    if (!putRes.ok) {
      throw new Error(`上传 ${filename} 失败：HTTP ${putRes.status}`);
    }
  }

  const next = live.items.map((item) => ({ ...item }));
  const byHash = new Map(next.map((item, idx) => [hashOf(item.path), idx]));
  for (const photo of accepted) {
    const entry: ManifestItem = {
      path: photo.path,
      move: photo.composition.move,
      ...(photo.composition.method !== "original" ? { method: photo.composition.method } : {}),
    };
    const existingIdx = byHash.get(photo.hash);
    if (existingIdx !== undefined) {
      next[existingIdx] = entry;
    } else {
      byHash.set(photo.hash, next.length);
      next.push(entry);
    }
  }

  let evicted = 0;
  while (next.length > cap) {
    next.shift();
    evicted++;
  }

  const manifestRes = await fetch(`${appUrl}/api/wallpapers/admin/manifest`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ version: 1, items: next }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await manifestRes.text();
  if (!manifestRes.ok) {
    throw new Error(`发布 manifest 失败：HTTP ${manifestRes.status} ${text.slice(0, 200)}`);
  }
  const published = JSON.parse(text) as { count: number; releaseKey: string; etag: string };
  return { published, evicted };
}

function writeStepSummary(summary: Record<string, unknown>) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const accepted = (summary.accepted as Array<Record<string, unknown>>) ?? [];
  const lines = [
    "## GitPortrait 自动图库更新报告",
    "",
    `- 模式：\`${summary.dryRun ? "dry-run" : "publish"}\``,
    `- 线上基线：\`${summary.liveCount}\` 张 → 更新后：\`${summary.totalAfter}\` 张（淘汰出活跃池 \`${summary.evicted}\` 张，R2 文件永久保留）`,
    `- 新增：\`${accepted.length}\` 张 / 跳过重复：\`${summary.skippedDuplicate}\` / 质检过滤：\`${summary.rejectedQuality}\` / 下载失败：\`${summary.failedDownload}\``,
  ];
  if (summary.releaseKey) lines.push(`- 快照：\`${summary.releaseKey}\``);
  if (accepted.length > 0) {
    lines.push("", "| ID | 来源 | 题材 | 构图 | 体积 | AI 评分 |", "|---|---|---|---|---|---|");
    for (const row of accepted) {
      lines.push(
        `| \`${row.id}\` | ${row.provider} | ${row.topic} | \`move=${row.move}, ${row.method}\` | ${row.kb} KB | ${row.aiScore ?? "-"} |`,
      );
    }
  }
  appendFileSync(file, lines.join("\n") + "\n");
}

function usage(): string {
  return `npm run wallpapers:auto -- [options]
  --app-url URL         目标站点地址（也可通过 WALLPAPERS_APP_URL / APP_URL 环境变量或 .dev.vars 配置）
  --max-add N           每次最多新增张数（默认 4，范围 1..16）
  --cap N               活跃随机池上限（默认 360，范围 1..512，超限 FIFO 滚出清单但保留 R2 文件）
  --sources list        逗号分隔图源（默认 bing,commons）
  --ai-min-score N      配置 GEMINI_API_KEY 时的最低审美分（默认 72）
  --dry-run             仅演练拉取/压缩/去重/质检，不写入 R2`;
}

function resolveAppUrl(cliUrl?: string): string {
  const raw =
    cliUrl ||
    process.env.WALLPAPERS_APP_URL ||
    process.env.APP_URL ||
    readEnvKey(".dev.vars", "WALLPAPERS_APP_URL") ||
    readEnvKey(".dev.vars", "APP_URL");
  const normalized = raw.trim().replace(/\/+$/, "");
  if (normalized && !/^https?:\/\//i.test(normalized)) {
    throw new Error(`无效的 APP_URL：${normalized}（必须以 http:// 或 https:// 开头）`);
  }
  return normalized;
}

async function main() {
  const { values } = parseArgs({
    options: {
      "app-url": { type: "string" },
      "max-add": { type: "string" },
      cap: { type: "string" },
      sources: { type: "string" },
      "ai-min-score": { type: "string" },
      "dry-run": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(usage());
    return;
  }

  const maxAdd = Number(values["max-add"] ?? 4);
  const cap = Number(values.cap ?? 360);
  const aiMinScore = Number(values["ai-min-score"] ?? 72);
  const dryRun = Boolean(values["dry-run"]);

  if (!Number.isInteger(maxAdd) || maxAdd < 1 || maxAdd > 16) {
    throw new Error("--max-add 必须为 1 到 16 的整数");
  }
  if (!Number.isInteger(cap) || cap < 1 || cap > MAX_POOL_SIZE) {
    throw new Error(`--cap 必须为 1 到 ${MAX_POOL_SIZE} 的整数`);
  }

  const enabledProviders = (values.sources ?? "bing,commons")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider => s === "bing" || s === "commons");
  if (enabledProviders.length === 0) {
    throw new Error("--sources 至少包含 bing 或 commons");
  }

  const appUrl = resolveAppUrl(values["app-url"]);
  const token = process.env.REFRESH_CACHE_TOKEN || readEnvKey(".dev.vars", "REFRESH_CACHE_TOKEN");
  const geminiKey = process.env.GEMINI_API_KEY || readEnvKey(".dev.vars", "GEMINI_API_KEY");
  if (!dryRun && !appUrl) {
    throw new Error(
      "非 dry-run 模式需要配置 APP_URL（请通过 --app-url 参数、WALLPAPERS_APP_URL / APP_URL 环境变量或 .dev.vars 指定，例如 https://your-gitportrait.workers.dev）",
    );
  }
  if (!dryRun && !token) {
    throw new Error("非 dry-run 模式需要配置 REFRESH_CACHE_TOKEN（环境变量或 .dev.vars）");
  }

  let live: ManifestPayload;
  if (appUrl) {
    live = await fetchLiveManifest(appUrl);
  } else {
    console.warn("[wallpapers:auto] 未配置 APP_URL，dry-run 将跳过线上 /wallpapers.json 去重基线");
    live = { version: 1, items: [] };
  }
  const seenHashes = new Set(live.items.map((item) => hashOf(item.path)).filter(Boolean));
  const seenDHashes: string[] = [];
  const sources = createSources({});

  // Discover candidates from enabled sources
  const bingCandidates: Item[] = [];
  const commonsCandidates: Item[] = [];
  const seenSourceIds = new Set<string>();
  const discoverErrors: string[] = [];

  if (enabledProviders.includes("bing") && sources.bing) {
    const bingTarget = Math.min(8, maxAdd * 2);
    for (let i = 0; i < bingTarget; i++) {
      const res = await sources.bing.search({ topic: "unknown", query: "bing" });
      if ("error" in res) {
        discoverErrors.push(`bing:${res.error}`);
        if (res.error === "http-429" || res.error === "busy") break;
      } else {
        for (const item of res.items) {
          const key = `${item.provider}:${item.id}`;
          if (!seenSourceIds.has(key)) {
            seenSourceIds.add(key);
            bingCandidates.push(item);
          }
        }
      }
      if (i < bingTarget - 1) await sleep(600);
    }
  }

  if (enabledProviders.includes("commons") && sources.commons) {
    const searches = buildWeeklySearches(4);
    for (const q of searches) {
      const res = await sources.commons.search(q);
      if ("error" in res) {
        discoverErrors.push(`commons(${q.topic}):${res.error}`);
        if (res.error === "http-429" || res.error === "busy") break;
      } else {
        for (const item of res.items) {
          const key = `${item.provider}:${item.id}`;
          if (!seenSourceIds.has(key)) {
            seenSourceIds.add(key);
            commonsCandidates.push(item);
          }
        }
      }
      await sleep(800);
    }
  }

  // Interleave Bing + Commons for balanced diversity
  const candidates: Item[] = [];
  const maxLen = Math.max(bingCandidates.length, commonsCandidates.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < bingCandidates.length) candidates.push(bingCandidates[i]);
    if (i < commonsCandidates.length) candidates.push(commonsCandidates[i]);
  }

  const accepted: AcceptedPhoto[] = [];
  let skippedDuplicate = 0;
  let rejectedQuality = 0;
  let failedDownload = 0;
  const providerCap = Math.max(1, Math.ceil(maxAdd * 0.6));
  const acceptedByProvider: Record<string, number> = {};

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
    const dl = await source.download(item);
    if ("error" in dl) {
      failedDownload++;
      continue;
    }

    let optimized;
    try {
      optimized = await optimizeImage(dl.bytes, `${item.provider}:${item.id}`);
    } catch {
      rejectedQuality++;
      continue;
    }
    if (optimized.bytes.byteLength > MAX_IMAGE_BYTES) {
      rejectedQuality++;
      continue;
    }
    const aspect = optimized.width / optimized.height;
    if (optimized.width < 960 || optimized.height < 640 || aspect < 0.5 || aspect > 2.0) {
      rejectedQuality++;
      continue;
    }

    const hash = digest(optimized.bytes);
    if (seenHashes.has(hash)) {
      skippedDuplicate++;
      continue;
    }
    const dHash = await computeDHash(optimized.bytes);
    if (seenDHashes.some((prev) => isNearDuplicate(prev, dHash, 5))) {
      skippedDuplicate++;
      continue;
    }

    const composition = await evaluateComposition(
      optimized.bytes,
      optimized.width,
      optimized.height,
    );
    if (composition.mode === 3 && composition.blur > 0.72) {
      rejectedQuality++;
      continue;
    }

    let aiScore: number | undefined;
    if (geminiKey) {
      const score = await scoreWithGemini(optimized.bytes, geminiKey);
      if (score !== null) {
        aiScore = score;
        if (score < aiMinScore) {
          rejectedQuality++;
          continue;
        }
      }
    }

    seenHashes.add(hash);
    seenDHashes.push(dHash);
    acceptedByProvider[item.provider] = (acceptedByProvider[item.provider] ?? 0) + 1;
    accepted.push({
      id: hash.slice(0, 10),
      hash,
      provider: item.provider,
      topic: item.topic,
      path: `/static/wall/${hash}.${optimized.ext}`,
      bytes: optimized.bytes,
      width: optimized.width,
      height: optimized.height,
      composition,
      ...(aiScore !== undefined ? { aiScore } : {}),
    });

    if (accepted.length < maxAdd) await sleep(500);
  }

  let evicted = 0;
  let totalAfter = live.items.length;
  let releaseKey: string | null = null;
  if (!dryRun && accepted.length > 0) {
    const result = await uploadAndPublish(appUrl, token, live, accepted, cap);
    evicted = result.evicted;
    totalAfter = result.published.count;
    releaseKey = result.published.releaseKey;
  } else if (dryRun) {
    totalAfter = Math.min(cap, live.items.length + accepted.length);
    evicted = Math.max(0, live.items.length + accepted.length - cap);
  }

  const summary = {
    ok: true,
    dryRun,
    aiFilter: Boolean(geminiKey),
    liveCount: live.items.length,
    discovered: {
      bing: bingCandidates.length,
      commons: commonsCandidates.length,
      errors: discoverErrors,
    },
    accepted: accepted.map((p) => ({
      id: p.id,
      provider: p.provider,
      topic: p.topic,
      path: p.path,
      move: p.composition.move,
      method: p.composition.method,
      mode: p.composition.mode,
      blur: p.composition.blur,
      kb: Math.round(p.bytes.byteLength / 1024),
      size: `${p.width}x${p.height}`,
      ...(p.aiScore !== undefined ? { aiScore: p.aiScore } : {}),
    })),
    skippedDuplicate,
    rejectedQuality,
    failedDownload,
    evicted,
    totalAfter,
    releaseKey,
  };
  writeStepSummary(summary);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error("[wallpapers:auto]", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
