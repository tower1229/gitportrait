import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { WallpaperManifestPayload } from "../../src/shared/poster";
import type { Provider } from "./types";
import { MAX_POOL_SIZE } from "./release";
import { selectCandidates } from "./refill-candidates";
import { fetchPreviewManifest, fetchPublishBaseline, hashOf, planRefill, uploadAndPublish } from "./refill-manifest";

function readEnvKey(file: string, key: string): string {
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8");
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)\\s*$`, "m");
  const match = text.match(re);
  if (!match) return "";
  return match[1].trim().replace(/^["']|["']$/g, "");
}

function writeStepSummary(summary: Awaited<ReturnType<typeof runRefill>>) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const { accepted } = summary;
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
  --ai-min-score N      配置 GEMINI_API_KEY 时的最低审美分（默认 72，范围 0..100）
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

function parseOptions(args: string[]) {
  const { values } = parseArgs({
    args,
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
  const threshold = values["ai-min-score"]?.trim() ?? "72";
  const aiMinScore = Number(threshold);
  const dryRun = Boolean(values["dry-run"]);

  if (!Number.isInteger(maxAdd) || maxAdd < 1 || maxAdd > 16) {
    throw new Error("--max-add 必须为 1 到 16 的整数");
  }
  if (!Number.isInteger(cap) || cap < 1 || cap > MAX_POOL_SIZE) {
    throw new Error(`--cap 必须为 1 到 ${MAX_POOL_SIZE} 的整数`);
  }
  if (!threshold || !Number.isFinite(aiMinScore) || aiMinScore < 0 || aiMinScore > 100) {
    throw new Error("--ai-min-score 必须为 0 到 100 的数字");
  }

  const enabledProviders = (values.sources ?? "bing,commons")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider => s === "bing" || s === "commons");
  if (enabledProviders.length === 0) {
    throw new Error("--sources 至少包含 bing 或 commons");
  }

  const appUrl = resolveAppUrl(values["app-url"]);
  const token = dryRun
    ? ""
    : process.env.REFRESH_CACHE_TOKEN || readEnvKey(".dev.vars", "REFRESH_CACHE_TOKEN");
  const geminiKey = process.env.GEMINI_API_KEY || readEnvKey(".dev.vars", "GEMINI_API_KEY");
  if (!dryRun && !appUrl) {
    throw new Error(
      "非 dry-run 模式需要配置 APP_URL（请通过 --app-url 参数、WALLPAPERS_APP_URL / APP_URL 环境变量或 .dev.vars 指定，例如 https://your-gitportrait.workers.dev）",
    );
  }
  if (!dryRun && !token) {
    throw new Error("非 dry-run 模式需要配置 REFRESH_CACHE_TOKEN（环境变量或 .dev.vars）");
  }
  return { maxAdd, cap, aiMinScore, dryRun, enabledProviders, appUrl, token, geminiKey };
}

async function runRefill(options: NonNullable<ReturnType<typeof parseOptions>>) {
  const { appUrl, dryRun, token, cap, ...selection } = options;
  let live: WallpaperManifestPayload;
  let etag: string | null = null;
  if (!dryRun) {
    ({ live, etag } = await fetchPublishBaseline(appUrl, token));
  } else if (appUrl) {
    live = await fetchPreviewManifest(appUrl);
  } else {
    console.warn("[wallpapers:auto] 未配置 APP_URL，dry-run 将跳过线上 /wallpapers.json 去重基线");
    live = { version: 1, items: [] };
  }
  const hashes = live.items.map(item => hashOf(item.path));
  const { discovered, accepted, ...counts } = await selectCandidates(hashes, selection);
  const { manifest, evicted } = planRefill(live, accepted, cap);
  const releaseKey = !dryRun && accepted.length > 0
    ? await uploadAndPublish(appUrl, token, manifest, accepted, etag)
    : null;

  return {
    ok: true,
    dryRun,
    aiFilter: Boolean(selection.geminiKey),
    liveCount: live.items.length,
    discovered,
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
    ...counts,
    evicted,
    totalAfter: manifest.items.length,
    releaseKey,
  };
}

export async function main(args = process.argv.slice(2)) {
  const options = parseOptions(args);
  if (!options) return;
  const summary = await runRefill(options);
  writeStepSummary(summary);
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("[wallpapers:auto]", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
