import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { CompositionMethod } from "../../src/shared/poster";
import { evaluateComposition, optimizeImage } from "./process-image";
import { digest } from "./release";

interface StagedImportItem {
  id: string;
  path: string;
  file: string;
  bytes: number;
  width: number;
  height: number;
  move: boolean;
  method: CompositionMethod;
  mode: number;
  blur: number;
  originalName: string;
  warning?: string;
}

const SUPPORTED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);

function readEnvKey(file: string, key: string): string {
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8");
  const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)\\s*$`, "m");
  const match = text.match(re);
  if (!match) return "";
  return match[1].trim().replace(/^["']|["']$/g, "");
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

async function fetchLiveHashes(appUrl: string): Promise<Set<string>> {
  if (!appUrl) {
    console.warn("未配置 APP_URL（可通过 --app-url、环境变量或 .dev.vars 指定），仅执行本地批次去重");
    return new Set();
  }
  try {
    const res = await fetch(`${appUrl}/wallpapers.json?t=${Date.now()}`, {
      signal: AbortSignal.timeout(8000),
      headers: { "cache-control": "no-cache" },
    });
    if (!res.ok) return new Set();
    const data = (await res.json()) as { items?: Array<{ path?: string }> };
    const hashes = new Set<string>();
    for (const item of data.items ?? []) {
      const m = typeof item?.path === "string" ? /^\/static\/wall\/([a-f0-9]{64})\./.exec(item.path) : null;
      if (m) hashes.add(m[1]);
    }
    return hashes;
  } catch {
    console.warn("无法读取线上 /wallpapers.json，仅执行本地批次去重");
    return new Set();
  }
}

function buildPreviewHtml(stagedPath: string, items: StagedImportItem[]): string {
  const cards = items
    .map(
      (item, i) => `
      <label class="card">
        <input type="checkbox" checked data-id="${item.id}" />
        <img src="./${item.file}" alt="${item.originalName.replace(/"/g, "&quot;")}" loading="lazy" />
        <div class="meta">
          <b>#${i + 1} · ${item.id}</b>
          <span>${Math.round(item.bytes / 1024)} KB · ${item.width}×${item.height}</span>
          <span>move=${item.move} · ${item.method} · mode=${item.mode}</span>
          ${item.warning ? `<em class="warn">${item.warning}</em>` : ""}
        </div>
      </label>`,
    )
    .join("\n");

  const relStaged = stagedPath.replace(/\\/g, "/");
  return `<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8" />
<title>GitPortrait 壁纸导入预览</title>
<style>
  body { background: #101319; color: #f4eee1; font-family: system-ui, sans-serif; margin: 24px; }
  header { position: sticky; top: 0; background: #101319ee; padding: 12px 0; border-bottom: 1px solid #2a3140; margin-bottom: 18px; }
  code { display: block; margin-top: 8px; padding: 10px; background: #1b2230; border-radius: 8px; word-break: break-all; user-select: all; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
  .card { border: 1px solid #2a3140; border-radius: 12px; overflow: hidden; background: #171c26; cursor: pointer; display: block; }
  .card img { width: 100%; aspect-ratio: 4/3; object-fit: cover; display: block; }
  .card input { margin: 8px; }
  .meta { padding: 8px 12px 12px; font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
  .warn { color: #f7c266; font-style: normal; }
</style>
</head>
<body>
  <header>
    <div><strong>已导入 ${items.length} 张候选图</strong> — 取消勾选不满意的图，复制下方命令发布到线上 R2：</div>
    <code id="cmd">npm run wallpapers:sync -- push "${relStaged}"</code>
  </header>
  <div class="grid">${cards}</div>
  <script>
    const base = ${JSON.stringify(`npm run wallpapers:sync -- push "${relStaged}"`)};
    const boxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    const cmd = document.getElementById('cmd');
    function update() {
      const excluded = boxes.filter(b => !b.checked).map(b => b.dataset.id);
      cmd.textContent = excluded.length ? base + ' --exclude ' + excluded.join(',') : base;
    }
    boxes.forEach(b => b.addEventListener('change', update));
  </script>
</body>
</html>\n`;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "app-url": { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(
      `npm run wallpapers:import -- [dir] [--app-url URL]\n` +
        `  dir           待导入图片目录（默认 .wallpaper-refill/inbox）\n` +
        `  --app-url URL 可选线上站点地址，用于拉取 /wallpapers.json 去重（也可通过 APP_URL 配置）`,
    );
    return;
  }

  const inputDir = resolve(positionals[0] || ".wallpaper-refill/inbox");
  if (!existsSync(inputDir) || !statSync(inputDir).isDirectory()) {
    throw new Error(`未找到输入目录：${inputDir}\n请先创建目录并放入下载好的 .jpg/.png/.webp 图片，或指定路径：npm run wallpapers:import -- <dir>`);
  }

  const files = readdirSync(inputDir)
    .filter((name) => !name.startsWith(".") && SUPPORTED_EXT.has(extname(name).toLowerCase()))
    .map((name) => join(inputDir, name))
    .filter((file) => statSync(file).isFile())
    .sort();

  if (files.length === 0) {
    throw new Error(`目录 ${inputDir} 中没有找到 .jpg/.jpeg/.png/.webp 图片`);
  }

  const appUrl = resolveAppUrl(values["app-url"]);
  const liveHashes = await fetchLiveHashes(appUrl);
  const seen = new Set<string>(liveHashes);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const outDir = resolve(".wallpaper-refill/imports", stamp);
  const filesDir = join(outDir, "files");
  mkdirSync(filesDir, { recursive: true });

  const items: StagedImportItem[] = [];
  let duplicates = 0;

  for (const file of files) {
    const { bytes, ext, width, height } = await optimizeImage(file);
    const hash = digest(bytes);
    if (seen.has(hash)) {
      duplicates++;
      console.log(`跳过重复：${basename(file)} (${hash.slice(0, 10)})`);
      continue;
    }
    seen.add(hash);
    const filename = `${hash}.${ext}`;
    const relFile = `files/${filename}`;
    writeFileSync(join(outDir, relFile), bytes);
    const comp = await evaluateComposition(bytes, width, height);
    items.push({
      id: hash.slice(0, 10),
      path: `/static/wall/${filename}`,
      file: relFile,
      bytes: bytes.byteLength,
      width,
      height,
      move: comp.move,
      method: comp.method,
      mode: comp.mode,
      blur: comp.blur,
      originalName: basename(file),
      ...(comp.warning ? { warning: comp.warning } : {}),
    });
    console.log(`处理完成：${basename(file)} -> ${hash.slice(0, 10)} (${Math.round(bytes.byteLength / 1024)} KB, move=${comp.move}, method=${comp.method})`);
  }

  if (items.length === 0) {
    console.log(`所有 ${duplicates} 张图片均已在线上或本次批次中存在，无需导入。`);
    return;
  }

  const stagedFile = join(outDir, "staged.json");
  writeFileSync(
    stagedFile,
    JSON.stringify({ version: 1, createdAt: new Date().toISOString(), items }, null, 2) + "\n",
  );
  const relStaged = `.wallpaper-refill/imports/${stamp}/staged.json`;
  const previewFile = join(outDir, "preview.html");
  writeFileSync(previewFile, buildPreviewHtml(relStaged, items));

  console.log(`\n导入完成：新增 ${items.length} 张，跳过重复 ${duplicates} 张`);
  console.log(`可视化预览：${previewFile}`);
  console.log(`发布命令：npm run wallpapers:sync -- push "${relStaged}"`);
}

main().catch((error) => {
  console.error("[wallpapers:import]", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
