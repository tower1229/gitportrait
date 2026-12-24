import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import sharp from "sharp";
import { analyze, H, W } from "../../src/client/lib/poster/analyze";
import { chooseFrame, geometry, reframedPlan, visualMap, type CompositionMethod } from "../../src/client/lib/poster/compose";
import { digest, imageFormat, MAX_IMAGE_BYTES } from "./release";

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
const DEFAULT_APP_URL = "https://gitportrait.refined-x.workers.dev";

async function optimizeImage(filePath: string): Promise<{ bytes: Buffer; ext: "jpg" | "png" | "webp"; width: number; height: number }> {
  const raw = readFileSync(filePath);
  const meta = await sharp(raw).metadata();
  const format = imageFormat(raw);
  const needsRotate = meta.orientation !== undefined && meta.orientation !== 1;
  const maxEdge = Math.max(meta.width ?? 0, meta.height ?? 0);

  if (!needsRotate && format && raw.byteLength <= MAX_IMAGE_BYTES && maxEdge <= 2400 && meta.width && meta.height) {
    return { bytes: raw, ext: format, width: meta.width, height: meta.height };
  }

  for (const edge of [1920, 1600, 1280]) {
    const qualities = edge === 1920 ? [84, 78, 72, 66, 60] : [76, 68, 60, 52];
    for (const quality of qualities) {
      const out = await sharp(raw)
        .rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (out.data.byteLength <= MAX_IMAGE_BYTES) {
        return { bytes: out.data, ext: "jpg", width: out.info.width, height: out.info.height };
      }
    }
  }
  throw new Error(`无法将图片压缩到 512 KiB 以内：${basename(filePath)}`);
}

async function samplePosterPixels(
  bytes: Buffer,
  width: number,
  height: number,
  plan: ReturnType<typeof geometry> | null,
  split: boolean,
): Promise<Uint8ClampedArray> {
  const crop = plan ?? geometry(width / height, split);
  // Map visible portion inside [0, 1] x [0, 1] into source pixel coordinates
  const sx0 = Math.max(0, Math.round((-crop.left * width) / crop.w));
  const sx1 = Math.min(width, Math.round(((1 - crop.left) * width) / crop.w));
  const sy0 = Math.max(0, Math.round((-crop.top * height) / crop.h));
  const sy1 = Math.min(height, Math.round(((1 - crop.top) * height) / crop.h));
  const sw = Math.max(1, sx1 - sx0);
  const sh = Math.max(1, sy1 - sy0);

  const dstTop = Math.max(0, Math.round(crop.top * H));
  const dstEnd = Math.min(H, Math.round((crop.top + crop.h) * H));
  const dstH = Math.max(1, dstEnd - dstTop);

  const strip = await sharp(bytes)
    .extract({ left: sx0, top: sy0, width: sw, height: sh })
    .resize(W, dstH, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const srcY = y < dstTop ? 0 : y >= dstEnd ? dstH - 1 : y - dstTop;
    out.set(strip.subarray(srcY * W * 4, (srcY + 1) * W * 4), y * W * 4);
  }
  return out;
}

async function evaluateComposition(bytes: Buffer, width: number, height: number) {
  const aspect = width / height;
  const thumbW = 112;
  const thumbH = Math.min(400, Math.max(24, Math.round(thumbW / aspect)));
  const thumb = await sharp(bytes)
    .resize(thumbW, thumbH, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const map = visualMap(new Uint8ClampedArray(thumb.buffer, thumb.byteOffset, thumb.byteLength), thumbW, thumbH);

  const basePixels = await samplePosterPixels(bytes, width, height, null, false);
  const base = analyze(basePixels);

  const movedPlan = chooseFrame(map, thumbW, thumbH, aspect);
  let move = false;
  let chosen = base;
  let chosenPlan: ReturnType<typeof geometry> | null = null;
  if (movedPlan) {
    const moved = analyze(await samplePosterPixels(bytes, width, height, movedPlan, false));
    if (moved.mode <= base.mode && moved.blur <= base.blur + 0.15) {
      move = true;
      chosen = moved;
      chosenPlan = movedPlan;
    }
  }

  let method: CompositionMethod = "original";
  if (chosen.mode === 3) {
    const splitPlan = reframedPlan(aspect, chosenPlan, "split");
    const splitEval = analyze(await samplePosterPixels(bytes, width, height, splitPlan, true));
    if (splitPlan || splitEval.blur <= chosen.blur) {
      method = "split";
      chosen = { ...splitEval, mode: 3 };
    }
  } else if (chosen.blur > 0.65) {
    const shiftPlan = reframedPlan(aspect, chosenPlan, "shift-0.025");
    const shiftEval = analyze(await samplePosterPixels(bytes, width, height, shiftPlan, false));
    if (shiftEval.mode <= chosen.mode && shiftEval.blur + 0.08 < chosen.blur) {
      method = "shift-0.025";
      chosen = shiftEval;
    }
  }

  const warning = chosen.mode === 3 && chosen.blur > 0.85 ? "画面纹理偏密，建议人工复核标题可读性" : undefined;
  return { move, method, mode: chosen.mode, blur: Number(chosen.blur.toFixed(3)), warning };
}

async function fetchLiveHashes(): Promise<Set<string>> {
  const appUrl = (process.env.WALLPAPERS_APP_URL || process.env.APP_URL || DEFAULT_APP_URL).replace(/\/+$/, "");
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
  const inputDir = resolve(process.argv[2] || ".wallpaper-refill/inbox");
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

  const liveHashes = await fetchLiveHashes();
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
