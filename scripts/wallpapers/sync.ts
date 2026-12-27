import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fetchPublishBaseline, manifestCondition } from "./refill-manifest";
import { readLocal98 } from "./local98";
import { digest, imageFormat, MAX_IMAGE_BYTES, MAX_POOL_SIZE } from "./release";

type CompositionMethod = "original" | "split" | "shift-0.025" | "shift-0.045";

interface ManifestItem {
  path: string;
  move: boolean;
  method?: CompositionMethod;
}

interface ManifestPayload {
  version: 1;
  items: ManifestItem[];
}

interface StagedItem {
  path: string;
  file?: string;
  move: boolean;
  method?: CompositionMethod;
}

const CONTENT_PATH = /^\/static\/wall\/([a-f0-9]{64})\.(jpg|png|webp)$/;

function readEnvKey(file: string, key: string): string {
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8");
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)\\s*$`, "m");
  const match = text.match(re);
  if (!match) return "";
  return match[1].trim().replace(/^["']|["']$/g, "");
}

function loadConfig(cliUrl?: string) {
  const rawUrl =
    cliUrl ||
    process.env.WALLPAPERS_APP_URL ||
    process.env.APP_URL ||
    readEnvKey(".dev.vars", "WALLPAPERS_APP_URL") ||
    readEnvKey(".dev.vars", "APP_URL");
  const appUrl = rawUrl.trim().replace(/\/+$/, "");
  if (!appUrl) {
    throw new Error(
      "缺少 APP_URL（请通过 --app-url 参数、WALLPAPERS_APP_URL / APP_URL 环境变量或 .dev.vars 指定部署域名，例如 https://your-gitportrait.workers.dev）",
    );
  }
  if (!/^https?:\/\//i.test(appUrl)) {
    throw new Error(`无效的 APP_URL：${appUrl}（必须以 http:// 或 https:// 开头）`);
  }
  const token = process.env.REFRESH_CACHE_TOKEN || readEnvKey(".dev.vars", "REFRESH_CACHE_TOKEN");
  if (!token) {
    throw new Error("缺少 REFRESH_CACHE_TOKEN（请在环境变量或 .dev.vars 中配置）");
  }
  return { appUrl, token };
}

function contentTypeFor(path: string): string {
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function shortIdOf(path: string): string {
  return CONTENT_PATH.exec(path)?.[1].slice(0, 10) ?? path;
}

function hashOf(path: string): string {
  return CONTENT_PATH.exec(path)?.[1] ?? "";
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3,
): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        if (i < attempts - 1) {
          await new Promise((r) => setTimeout(r, 600 * (i + 1)));
          continue;
        }
      }
      return res;
    } catch (error) {
      lastError = error;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function uploadMissingFiles(
  appUrl: string,
  token: string,
  entries: Array<{ path: string; load: () => Uint8Array }>,
  dryRun: boolean,
): Promise<{ uploaded: number; skipped: number }> {
  let uploaded = 0;
  let skipped = 0;
  let cursor = 0;
  const concurrency = 6;

  async function worker() {
    for (;;) {
      const index = cursor++;
      if (index >= entries.length) return;
      const entry = entries[index];
      const filename = entry.path.slice("/static/wall/".length);
      const url = `${appUrl}/api/wallpapers/admin/files/${filename}`;

      const head = await fetchWithRetry(url, {
        method: "HEAD",
        headers: { authorization: `Bearer ${token}` },
      });
      if (head.status === 200) {
        skipped++;
        continue;
      }
      if (head.status !== 404) {
        throw new Error(`检查 ${filename} 失败：HTTP ${head.status}`);
      }

      if (dryRun) {
        uploaded++;
        console.log(`[dry-run] 待上传 ${shortIdOf(entry.path)} (${filename})`);
        continue;
      }

      const bytes = entry.load();
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new Error(`${filename} 超过 512 KiB (${bytes.byteLength})`);
      }
      const fmt = imageFormat(Buffer.from(bytes));
      if (!fmt || !filename.endsWith(`.${fmt}`) || digest(bytes) !== filename.slice(0, 64)) {
        throw new Error(`${filename} 格式或 SHA-256 校验失败`);
      }

      const body = new Uint8Array(bytes.byteLength);
      body.set(bytes);
      const putRes = await fetchWithRetry(url, {
        method: "PUT",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": contentTypeFor(entry.path),
        },
        body,
      });
      if (!putRes.ok) {
        const text = await putRes.text();
        throw new Error(`上传 ${filename} 失败：HTTP ${putRes.status} ${text.slice(0, 200)}`);
      }
      uploaded++;
      if (uploaded % 10 === 0 || index === entries.length - 1) {
        console.log(`上传进度：已传 ${uploaded}，跳过 ${skipped}，共 ${entries.length}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, entries.length)) }, () => worker()));
  return { uploaded, skipped };
}

async function publishManifest(
  appUrl: string,
  token: string,
  payload: ManifestPayload,
  dryRun: boolean,
  etag: string | null,
) {
  if (dryRun) {
    console.log(`[dry-run] 将发布 manifest：共 ${payload.items.length} 条`);
    return null;
  }
  const res = await fetch(`${appUrl}/api/wallpapers/admin/manifest`, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...manifestCondition(etag),
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`发布 manifest 失败：HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  return JSON.parse(text) as { count: number; releaseKey: string; etag: string };
}

function mergeManifest(
  live: ManifestItem[],
  incoming: ManifestItem[],
  cap: number,
  replace: boolean,
): { items: ManifestItem[]; evicted: number; added: number; updated: number } {
  if (replace) {
    const trimmed = incoming.slice(-cap);
    return {
      items: trimmed,
      evicted: Math.max(0, incoming.length - trimmed.length),
      added: trimmed.length,
      updated: 0,
    };
  }
  const next = live.map((item) => ({ ...item }));
  const byHash = new Map(next.map((item, i) => [hashOf(item.path), i]));
  let added = 0;
  let updated = 0;
  for (const item of incoming) {
    const hash = hashOf(item.path);
    const existingIndex = byHash.get(hash);
    if (existingIndex !== undefined) {
      next[existingIndex] = { ...item };
      updated++;
    } else {
      byHash.set(hash, next.length);
      next.push({ ...item });
      added++;
    }
  }
  let evicted = 0;
  while (next.length > cap) {
    next.shift();
    evicted++;
  }
  return { items: next, evicted, added, updated };
}

function usage(): string {
  return `npm run wallpapers:sync -- <command> [--app-url URL]
  status                                    查看线上 R2 图库状态与快照
  seed-local98 [--dry-run] [--replace]      将本机已验收 98 张图同步到线上 R2
  push <staged.json> [--cap N] [--exclude id1,id2] [--dry-run]
                                            增量上传新图并合并到线上清单
  remove <idOrPrefix...> [--dry-run]        从活跃清单移出指定图片（保留 R2 文件）
  rollback [releaseKey]                     回滚到上一版或指定快照

通用选项：
  --app-url URL                             目标站点地址（也可通过 WALLPAPERS_APP_URL / APP_URL 环境变量或 .dev.vars 配置）`;
}

export async function main(args = process.argv.slice(2)) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      "app-url": { type: "string" },
      "dry-run": { type: "boolean" },
      replace: { type: "boolean" },
      cap: { type: "string" },
      exclude: { type: "string" },
      help: { type: "boolean" },
    },
  });
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    console.log(usage());
    return;
  }

  const { appUrl, token } = loadConfig(values["app-url"]);
  const dryRun = Boolean(values["dry-run"]);
  const cap = Number(values.cap ?? MAX_POOL_SIZE);
  if (!Number.isInteger(cap) || cap < 1 || cap > MAX_POOL_SIZE) {
    throw new Error(`--cap 必须为 1 到 ${MAX_POOL_SIZE} 的整数`);
  }

  if (command === "status") {
    const res = await fetchWithRetry(`${appUrl}/api/wallpapers/admin/status`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`查询状态失败：HTTP ${res.status} ${text.slice(0, 200)}`);
    }
    console.log(text);
    return;
  }

  if (command === "seed-local98") {
    const pool = await readLocal98(process.cwd(), { readOnly: true });
    const parsed = JSON.parse(pool.manifest) as ManifestPayload;
    const { live, etag } = await fetchPublishBaseline(appUrl, token);
    console.log(`准备同步本机 98 张冻结图：local=${parsed.items.length}, live=${live.items.length}, dryRun=${dryRun}`);
    const uploadStats = await uploadMissingFiles(
      appUrl,
      token,
      parsed.items.map((item) => ({
        path: item.path,
        load: () => {
          const data = pool.load(item.path);
          if (!data) throw new Error(`无法读取本地图片 ${item.path}`);
          return data;
        },
      })),
      dryRun,
    );
    const merged = mergeManifest(live.items, parsed.items, cap, Boolean(values.replace));
    const published = await publishManifest(
      appUrl,
      token,
      { version: 1, items: merged.items },
      dryRun, etag,
    );
    console.log(JSON.stringify({ ok: true, dryRun, uploadStats, merge: { added: merged.added, updated: merged.updated, evicted: merged.evicted, total: merged.items.length }, published }, null, 2));
    return;
  }

  if (command === "push") {
    const stagedPath = rest[0];
    if (!stagedPath || !existsSync(stagedPath)) {
      throw new Error("请指定有效的 staged.json 文件路径");
    }
    const baseDir = dirname(resolve(stagedPath));
    const staged = JSON.parse(readFileSync(stagedPath, "utf8")) as { version: number; items: StagedItem[] };
    if (staged.version !== 1 || !Array.isArray(staged.items)) {
      throw new Error("staged.json 格式无效（需要 version: 1 与 items 数组）");
    }
    const excludeSet = new Set(
      (values.exclude ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
    const selected = staged.items.filter((item) => {
      const hash = hashOf(item.path);
      const id = hash.slice(0, 10);
      return !excludeSet.has(id) && !excludeSet.has(hash);
    });
    if (selected.length === 0) {
      throw new Error("过滤后没有可发布的图片");
    }

    const { live, etag } = await fetchPublishBaseline(appUrl, token);
    const uploadStats = await uploadMissingFiles(
      appUrl,
      token,
      selected.map((item) => ({
        path: item.path,
        load: () => {
          const filename = item.path.slice("/static/wall/".length);
          const localPath = item.file ? resolve(baseDir, item.file) : join(baseDir, "files", filename);
          if (!existsSync(localPath)) {
            throw new Error(`未找到本地图片文件：${localPath}`);
          }
          return readFileSync(localPath);
        },
      })),
      dryRun,
    );

    const incoming: ManifestItem[] = selected.map(({ path, move, method }) => ({
      path,
      move,
      ...(method && method !== "original" ? { method } : {}),
    }));
    const merged = mergeManifest(live.items, incoming, cap, false);
    const published = await publishManifest(
      appUrl,
      token,
      { version: 1, items: merged.items },
      dryRun, etag,
    );
    console.log(JSON.stringify({ ok: true, dryRun, selected: selected.length, excluded: staged.items.length - selected.length, uploadStats, merge: { added: merged.added, updated: merged.updated, evicted: merged.evicted, total: merged.items.length }, published }, null, 2));
    return;
  }

  if (command === "remove") {
    if (rest.length === 0) throw new Error("请至少提供一个 10 位短 ID 或 SHA-256 前缀");
    const prefixes = rest.map((s) => s.trim().toLowerCase()).filter(Boolean);
    const { live, etag } = await fetchPublishBaseline(appUrl, token);
    const removed: string[] = [];
    const kept = live.items.filter((item) => {
      const hash = hashOf(item.path);
      const hit = prefixes.some((prefix) => hash.startsWith(prefix));
      if (hit) removed.push(hash.slice(0, 10));
      return !hit;
    });
    if (removed.length === 0) {
      throw new Error("未在当前线上清单中找到匹配的 ID");
    }
    const published = await publishManifest(appUrl, token, { version: 1, items: kept }, dryRun, etag);
    console.log(JSON.stringify({ ok: true, dryRun, removed, remaining: kept.length, published }, null, 2));
    return;
  }

  if (command === "rollback") {
    const releaseKey = rest[0];
    if (dryRun) {
      console.log("[dry-run] 跳过回滚", releaseKey ?? "上一版本");
      return;
    }
    // A retry after a lost response could undo a successful rollback.
    const res = await fetch(`${appUrl}/api/wallpapers/admin/rollback`, {
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(releaseKey ? { releaseKey } : {}),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`回滚失败：HTTP ${res.status} ${text.slice(0, 300)}`);
    }
    console.log(text);
    return;
  }

  throw new Error(usage());
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("[wallpapers:sync]", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
