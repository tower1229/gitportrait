// Local-only QA. --check verifies inputs and existing outputs without listening.
// Run without options, open the one-time loopback URL, then run --verify.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import console from "node:console";
import process from "node:process";
import { setTimeout } from "node:timers";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve, sep } from "node:path";
import sharp from "sharp";
import { bundle } from "./build.mjs";

const qa = resolve(import.meta.dirname, "../../../.wallpaper-refill/qa");
const focus = join(qa, "focus"), taste = join(qa, "taste");
const images = join(taste, "images"), receipts = join(taste, "receipts");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = path => {
  assert(path.startsWith(qa + sep) && realpathSync(path) === path);
  return readFileSync(path);
};
const json = path => JSON.parse(read(path));
const mode = process.argv[2];
assert([undefined, "--check", "--verify"].includes(mode) && process.argv.length <= 3);

const summary = read(join(focus, "summary.json"));
const rows = new Map(JSON.parse(summary).rows.map(row => [row.key, row]));
const manifest = read(join(taste, "private.json"));
const { version, items } = JSON.parse(manifest);
assert.equal(version, 1);
assert.equal(items.length, 60);
assert.equal(new Set(items.map(x => x.id)).size, 60);
const code = await bundle(join(import.meta.dirname, "render.ts"));
const hashes = {
  manifest: sha(manifest), summary: sha(summary), bundle: sha(code),
  // Frozen browser bundle used to generate the focus experiment's 288 records.
  strictBundle: "0244a04647f6f102fa97538b045384050aacce52257464486e83b7e17fb42afe",
};

function source(row) {
  const bytes = read(resolve(focus, row.raw));
  assert.equal(sha(bytes), row.sha256, "原图摘要不符 " + row.key);
  return bytes;
}

function binding({ id, key, variant }) {
  assert(/^p(0[1-9]|[1-5]\d|60)$/.test(id) && /^[ABC]-[1-6]-\d\d$/.test(key));
  assert(variant === "original" || variant === "strict");
  const row = rows.get(key);
  assert(row && row.m.key === key && row.m.sha256 === row.sha256);
  const { move, plan, mode, m, sha256 } = row;
  assert.equal(m.jsHash, hashes.strictBundle);
  assert.equal(m.mode, mode);
  const strict = variant === "strict";
  const thumb = strict ? join(focus, "strict", key + ".jpg") : resolve(focus, row.thumb);
  const historical = json(thumb.replace(/\.jpg$/, ".json"));
  assert.equal(historical.sha256, sha256);
  if (strict) {
    assert(m.eligible && m.conflict && m.alt && m.alt.risk <= m.risk * 0.5);
    assert.deepEqual(historical, m);
  } else {
    assert.equal(historical.move, move);
    assert.deepEqual(historical.plan, plan);
    assert.equal(historical.mode, mode);
  }
  const expected = strict ? m.alt : historical;
  const thumbnail = strict ? expected.hash : expected.jpg;
  assert.equal(sha(read(thumb)), thumbnail);
  const selected = {
    mode: expected.mode, method: strict ? expected.method : "original",
    risk: strict ? expected.risk : m.risk, after: expected.after, fullAfter: expected.fullAfter,
  };
  const original = { mode, move, plan, risk: m.risk, conflict: m.conflict };
  return { id, key, variant, sha256, original, selected, thumbnail, hashes };
}

async function validateImage(bytes, outputAfter) {
  assert(Array.isArray(outputAfter) && outputAfter.length === 2 && outputAfter.every(Number.isFinite));
  assert(outputAfter[0] >= 3 && outputAfter[1] >= 4.5);
  const image = sharp(bytes, { limitInputPixels: 800 * 1024 });
  const { format, width, height } = await image.metadata();
  assert(format === "jpeg" && width === 800 && height === 1024);
  await image.raw().toBuffer();
  return { format, width, height, sha256: sha(bytes), bytes: bytes.length, outputAfter };
}

function save(path, bytes) {
  if (existsSync(path)) assert.equal(sha(read(path)), sha(bytes), "已有文件内容不同");
  else writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
}

const pending = new Map();
for (const item of items) {
  const expected = binding(item), row = rows.get(item.key);
  source(row);
  const image = join(images, item.id + ".jpg"), receipt = join(receipts, item.id + ".json");
  if (existsSync(receipt) && existsSync(image)) {
    const saved = json(receipt);
    const output = await validateImage(read(image), saved.output.outputAfter);
    assert.deepEqual(saved, { ...expected, output });
  } else {
    pending.set(item.id, { expected, row, image, receipt });
  }
}
console.log(JSON.stringify({ verified: 60 - pending.size, pending: pending.size, hashes }));
if (mode === "--verify") assert.equal(pending.size, 0, "回执或图片不完整");
if (mode || !pending.size) process.exit(0);

for (const path of [images, receipts]) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  assert.equal(realpathSync(path), path);
}
const host = "127.0.0.1", prefix = "/" + randomUUID() + "/";
let origin;
const server = createServer(async (req, res) => {
  function send(status, body = "", type = "text/plain") {
    res.writeHead(status, {
      "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; script-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(body);
  }
  if (req.socket.remoteAddress !== host || "http://" + req.headers.host !== origin ||
      !req.url.startsWith(prefix)) return send(404);
  const path = req.url.slice(prefix.length);
  const get = req.method === "GET";
  if (get && path === "") return send(200,
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本地海报生成</title><output>准备中</output><script defer src="render.js"></script></html>',
    "text/html; charset=utf-8");
  if (get && path === "render.js") return send(200, code, "text/javascript");
  if (get && path === "queue") return send(200, JSON.stringify(
    [...pending.values()].map(({ expected: x }) => ({ id: x.id, move: x.original.move, method: x.selected.method })),
  ), "application/json");
  const match = /^(photo|report)\/(p\d\d)$/.exec(path);
  const id = match?.[2], job = pending.get(id);
  if (!job) return send(404);
  try {
    if (get && match[1] === "photo") return send(200, source(job.row), "image/jpeg");
    if (req.method !== "POST" || match[1] !== "report" || req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json") return send(403);
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4000000) return send(413);
    }
    const report = JSON.parse(body);
    const { expected } = job;
    assert.deepEqual(report.original, expected.original);
    assert.deepEqual(report.selected, expected.selected);
    assert.equal(sha(Buffer.from(report.thumbnail, "base64")), expected.thumbnail, "缩略图摘要不符");
    const image = Buffer.from(report.image, "base64");
    const output = await validateImage(image, report.outputAfter);
    if (!pending.has(id)) return send(409);
    save(job.image, image);
    save(job.receipt, Buffer.from(JSON.stringify({ ...expected, output }) + "\n"));
    pending.delete(id);
    send(204);
    if (!pending.size) server.close();
  } catch (error) {
    console.error(id, error.message);
    send(400);
  }
});
server.listen(0, host, () => {
  origin = "http://" + host + ":" + server.address().port;
  console.log(origin + prefix);
});
server.setTimeout(60000);
setTimeout(() => {
  if (pending.size) {
    console.error("临时服务已过期，待生成", pending.size);
    process.exitCode = 1;
    server.close();
  }
}, 300000).unref();
