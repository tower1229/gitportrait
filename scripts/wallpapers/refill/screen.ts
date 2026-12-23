import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";
import { digest, imageFormat } from "../release";
import { batchId, lock, save } from "./store";
import { inputDigest, rank, type Tile } from "./rank";
import type { Render } from "./render";
import type { Batch, Photo } from "./types";

const label = (index: number) => String(index).padStart(2, "0");
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

function photoBytes(root: string, photo: Photo) {
  assert(/^raw\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(photo.file));
  const file = join(root, photo.file);
  assert.equal(realpathSync(file), file);
  const data = readFileSync(file);
  const format = imageFormat(data);
  assert(format && photo.file === "raw/" + photo.sha256 + "." + format);
  assert.equal(digest(data), photo.sha256, "冻结图片摘要不符");
  return { data, type: "image/" + (format === "jpg" ? "jpeg" : format) };
}

function validate({ move, plan, mode, after, fullAfter, drawMs }: Render): Render {
  assert([1, 2, 3].includes(mode) && Number.isFinite(drawMs) && drawMs >= 0);
  assert(move === (plan !== null));
  if (move) {
    assert(plan);
    assert.equal(Object.keys(plan).length, 6);
    assert([plan.w, plan.h, plan.left, plan.top, plan.gain, plan.score].every(Number.isFinite));
  }
  for (const pair of [after, fullAfter]) {
    assert(pair === null || (Array.isArray(pair) && pair.length === 2 &&
      pair.every(n => Number.isFinite(n) && n >= 1 && n <= 21)));
  }
  return { move, plan, mode, after, fullAfter, drawMs };
}

async function bundle() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./render.ts", import.meta.url))],
    bundle: true, minify: true, write: false, platform: "browser", target: "es2020",
  });
  return result.outputFiles[0].contents;
}

const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本地海报构图</title><output>准备中</output><script defer src="render.js"></script></html>';
async function capture(root: string, directory: string, batch: Batch, js: Uint8Array, todo: number[]) {
  const host = "127.0.0.1";
  const prefix = "/" + randomUUID() + "/";
  const pending = new Set(todo);
  let origin = "";
  await new Promise<void>((resolve, reject) => {
    const server = createServer(async (req, res) => {
      function send(code: number, body: string | Uint8Array = "", type = "text/plain") {
        res.writeHead(code, {
          "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          "content-security-policy": "default-src 'none'; script-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        });
        res.end(body);
      }
      if (req.socket.remoteAddress !== host || "http://" + req.headers.host !== origin ||
          !req.url?.startsWith(prefix)) return send(404);
      const key = req.url.slice(prefix.length);
      const get = req.method === "GET";
      if (get && key === "") return send(200, html, "text/html; charset=utf-8");
      if (get && key === "render.js") return send(200, js, "text/javascript");
      if (get && key === "queue") return send(200, JSON.stringify([...pending]), "application/json");
      const match = /^(photo|report)\/(\d{1,2})$/.exec(key);
      const index = Number(match?.[2]);
      if (!pending.has(index)) return send(404);
      const photo = batch.photos[index - 1];
      try {
        if (get && match?.[1] === "photo") {
          const { data, type } = photoBytes(root, photo);
          return send(200, data, type);
        }
        if (req.method !== "POST" || match?.[1] !== "report" || req.headers.origin !== origin ||
            req.headers["content-type"] !== "application/json") return send(403);
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 200_000) return send(413);
        }
        const body = JSON.parse(raw);
        const row = validate(body);
        const jpeg = Buffer.from(body.jpeg, "base64");
        const image = sharp(jpeg, { limitInputPixels: 223 * 286 });
        const meta = await image.metadata();
        assert(meta.width === 223 && meta.height === 286 && meta.format === "jpeg");
        await image.raw().toBuffer();
        if (!pending.has(index)) return send(409);
        const file = join(directory, label(index));
        save(file + ".jpg", jpeg);
        save(file + ".json", {
          index, ...row, sha256: photo.sha256, jpg: digest(jpeg),
          browser: req.headers["user-agent"]?.match(/(?:Chrome|Version|Firefox)\/\d+/)?.[0] ?? "other",
        });
        pending.delete(index);
        send(204);
        if (!pending.size) server.close(() => resolve());
      } catch (error) {
        console.error("构图失败", index, error);
        send(400);
      }
    });
    server.once("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      assert(address && typeof address === "object");
      origin = "http://" + host + ":" + address.port;
      console.log(origin + prefix);
    });
  });
}

async function board(tiles: Tile[], columns: number) {
  const layers = tiles.flatMap(({ index, jpeg }, i) => {
    const left = 5 + (i % columns) * 233;
    const top = Math.floor(i / columns) * 316;
    const svg = '<svg width="223" height="25"><text x="111" y="18" text-anchor="middle" font-size="16">' +
      label(index) + "</text></svg>";
    return [{ input: Buffer.from(svg), left, top }, { input: jpeg, left, top: top + 25 }];
  });
  return sharp({ create: {
    width: columns * 233, height: Math.ceil(tiles.length / columns) * 316,
    channels: 3, background: "#edeae0",
  } }).composite(layers).jpeg({ quality: 93 }).toBuffer();
}

async function prepare(root: string, batch: Batch, allowCapture: boolean) {
  root = realpathSync(root);
  assert(batch.photos.length === 32 && new Set(batch.photos.map(p => p.sha256)).size === 32);
  assert.equal(batch.id, batchId(batch.photos));
  const directory = join(root, "screen", batch.id);
  const unlock = lock(directory);
  try {
    const js = await bundle();
    const plan = {
      batch: batch.id, sources: digest(Buffer.from(JSON.stringify(batch.photos))),
      bundle: digest(js), widths: [540, 1800], thumbnail: [223, 286],
    };
    const file = join(directory, "plan.json");
    const input = join(directory, "input.json");
    const todo: number[] = [];
    for (const [i, photo] of batch.photos.entries()) {
      photoBytes(root, photo);
      if (!existsSync(join(directory, label(i + 1) + ".json"))) todo.push(i + 1);
    }
    if (todo.length && existsSync(input)) throw Error("已冻结构图记录缺失，请核对原始证据");
    if (!existsSync(file) && allowCapture && todo.length === 32) save(file, plan);
    assert.deepEqual(read(file), plan, "构图版本变化，不能混用旧样图");
    if (todo.length) {
      assert(allowCapture, "请先完成所有样图");
      await capture(root, directory, batch, js, todo);
    }
    const tiles = batch.photos.map((photo, i) => {
      const index = i + 1;
      const base = join(directory, label(index));
      const row = read(base + ".json");
      const jpeg = readFileSync(base + ".jpg");
      assert(row.index === index && row.sha256 === photo.sha256 && row.jpg === digest(jpeg));
      return { index, photo, jpeg, ...validate(row) };
    });
    const inputHash = inputDigest(tiles.map(t => t.jpeg));
    const blind = join(directory, "blind.jpg");
    if (!existsSync(input) && allowCapture) save(blind, await board(tiles, 8));
    const evidence = {
      ...plan, hash: inputHash, sheet: digest(readFileSync(blind)),
      rows: tiles.map(t => digest(readFileSync(join(directory, label(t.index) + ".json")))),
    };
    if (!existsSync(input) && allowCapture) save(input, evidence);
    assert.deepEqual(read(input), evidence, "样图或渲染记录已变化");
    return { directory, inputHash, tiles };
  } finally {
    unlock();
  }
}

export async function startScreen(root: string, batch: Batch) {
  const { directory, inputHash } = await prepare(root, batch, true);
  return { directory, inputHash };
}

export async function rankBatch(root: string, batch: Batch, decisionFile?: string) {
  const { directory, inputHash, tiles } = await prepare(root, batch, false);
  const result = await rank(tiles, inputHash, decisionFile === undefined ? undefined : readFileSync(decisionFile));
  const selected = result.top4.map(({ index }) => tiles[index - 1]);
  const sheet = await board(selected, 4);
  const filename = decisionFile ? "selected-decision.jpg" : "selected.jpg";
  const report = { batch: batch.id, inputHash, ...result, filename, sheet: digest(sheet) };
  preserve(join(directory, filename), sheet);
  preserve(join(directory, result.method + ".json"), report);
  return { directory, ...report };
}

// First complete result wins. Later runs may only reuse identical evidence.
export function preserve(path: string, value: Buffer | object) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value) + "\n");
  const unlock = lock(dirname(path));
  try {
    if (existsSync(path)) {
      assert.equal(digest(readFileSync(path)), digest(bytes), "拒绝覆盖既有验收证据");
    } else {
      save(path, bytes);
      chmodSync(path, 0o400);
    }
  } finally {
    unlock();
  }
}
