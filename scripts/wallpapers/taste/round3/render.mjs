// Run sample.mjs once, then render.mjs. --verify needs no browser or network.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import console from "node:console";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import sharp from "sharp";
import { bundle } from "../build.mjs";
import { output as dir, read, sample, sha } from "./sample.mjs";

const mode = process.argv[2];
assert([undefined, "--check", "--verify"].includes(mode) && process.argv.length <= 3);
const { items, rows, receipt: { manifest, evidence } } = sample();
const images = join(dir, "images"), receipts = join(dir, "receipts");
const code = await bundle(join(import.meta.dirname, "../render.ts"));
const hashes = { manifest, evidence, bundle: sha(code) };

function source(row) {
  const bytes = read(row.raw);
  assert.equal(sha(bytes), row.sha256, "原图摘要不符 " + row.key);
  return bytes;
}

function binding(item, row) {
  const { sha256, move, mode, layout, thumbnail } = row;
  const { risk, conflict, method, after, fullAfter, changed, browserVersion } = layout;
  const screen = JSON.parse(read(row.thumb.replace(/\.jpg$/, ".json")));
  assert.equal(screen.sha256, sha256);
  assert.equal(screen.move, move);
  assert.equal(screen.mode, mode);
  assert.equal(screen.jpg, layout.thumbHash);
  assert.equal(sha(read(row.thumb)), layout.thumbHash);
  const original = { mode, move, plan: screen.plan, risk, conflict };
  const selected = { mode: layout.mode, method, risk: layout.finalRisk, after, fullAfter };
  return { ...item, sha256, changed, original, selected, thumbnail, browserVersion, hashes };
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
const outputs = new Set();
for (const item of items) {
  const row = rows.get(item.key), expected = binding(item, row);
  source(row);
  const image = join(images, item.id + ".jpg"), receipt = join(receipts, item.id + ".json");
  if (existsSync(receipt) && existsSync(image)) {
    const saved = JSON.parse(read(receipt));
    const output = await validateImage(read(image), saved.output.outputAfter);
    assert.deepEqual(saved, { ...expected, output });
    outputs.add(output.sha256);
  } else {
    pending.set(item.id, { expected, row, image, receipt });
  }
}
assert.equal(outputs.size, items.length - pending.size, "海报重复");
console.log(JSON.stringify({ verified: outputs.size, pending: pending.size, hashes }));
if (mode === "--verify") assert.equal(pending.size, 0, "回执或图片不完整");
if (mode || !pending.size) process.exit(0);

for (const path of [images, receipts]) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  assert.equal(realpathSync(path), path);
}

async function accept(job, report) {
  const { expected } = job;
  assert.deepEqual(report.original, expected.original);
  assert.deepEqual(report.selected, expected.selected);
  assert.equal(sha(Buffer.from(report.thumbnail, "base64")), expected.thumbnail, "缩略图摘要不符");
  const image = Buffer.from(report.image, "base64");
  const output = await validateImage(image, report.outputAfter);
  assert(!outputs.has(output.sha256), "海报重复");
  save(job.image, image);
  save(job.receipt, Buffer.from(JSON.stringify({ ...expected, output }) + "\n"));
  outputs.add(output.sha256);
  pending.delete(expected.id);
}

// Serve the existing browser renderer entirely in memory, with no local listener.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.LAYOUT_PLAYWRIGHT ?? join(homedir(),
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core"));
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--disable-background-networking"] });
try {
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  const origin = "https://round3.invalid/";
  const queue = [...pending.values()].map(({ expected: x }) => {
    assert.equal(browser.version(), x.browserVersion);
    return { id: x.id, move: x.original.move, method: x.selected.method };
  });
  let failure;
  await page.route("**/*", async route => {
    const request = route.request();
    if (!request.url().startsWith(origin)) return route.abort();
    const path = request.url().slice(origin.length);
    if (!path) return route.fulfill({ contentType: "text/html",
      body: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><output></output></html>' });
    if (path === "queue") return route.fulfill({ json: queue });
    const match = /^(photo|report)\/(t\d\d)$/.exec(path);
    const job = pending.get(match?.[2]);
    if (!job) return route.abort();
    try {
      if (match[1] === "photo") return route.fulfill({ contentType: "image/jpeg", body: source(job.row) });
      await accept(job, request.postDataJSON());
      return route.fulfill({ status: 204 });
    } catch (error) {
      failure = error;
      return route.fulfill({ status: 400 });
    }
  });
  await page.goto(origin);
  await page.addScriptTag({ content: Buffer.from(code).toString("utf8") });
  await page.waitForFunction(() => /未完成|已核验/.test(globalThis.document.querySelector("output").textContent),
    undefined, { timeout: 180000 });
  if (failure) throw failure;
  assert.equal(pending.size, 0, await page.locator("output").textContent());
  console.log(JSON.stringify({ verified: outputs.size, pending: pending.size, hashes }));
} finally {
  await browser.close();
}
