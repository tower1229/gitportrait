import assert from "node:assert/strict";
import { existsSync, linkSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";
import { digest } from "../release";
import { decisionScores, inputDigest, rank, type Tile } from "./rank";
import { rankBatch, startScreen } from "./screen";
import { review } from "./review";
import { batchId, save } from "./store";

const images = Array.from({ length: 32 }, (_, i) => Buffer.from([i]));
const hash = inputDigest(images);
const receipt = {
  hash, model: "gemini-decision-2", status: 200, answers: 192,
  values: images.map((_, i) => [i / 31, 0.1, 0.2, 0.3, 0, 0]),
};

test("Decision receipt binds all six scores to the exact ordered input", () => {
  assert.equal(hash, "bfd6196f3b4546ca93fe945bc6088129a709979c2c77967fb3e056686758c912");
  const scores = decisionScores(receipt, hash);
  assert.equal(scores[0], 10.5);
  assert.equal(scores[31], 35.5);
  assert.throws(() => decisionScores(receipt, inputDigest([...images].reverse())));
  for (const patch of [
    { model: "other" }, { answers: 191 }, { status: 429 }, { error: "quota" },
    { values: receipt.values.slice(1) },
    ...[[], [1, 1, 1, 1, 1, NaN], [0, 0, 0, 0, 0, 1.1]].map(row =>
      ({ values: [row, ...receipt.values.slice(1)] })),
  ]) assert.throws(() => decisionScores({ ...receipt, ...patch }, hash));
});

test("offline ranking keeps flags, source and external order separate from recommendations", async () => {
  const jpeg = await sharp({ create: { width: 223, height: 286, channels: 3, background: "#886655" } })
    .jpeg().toBuffer();
  const tiles: Tile[] = images.map((bytes, i) => ({
    index: i + 1, mode: 1, after: [4, 6], fullAfter: i === 31 ? null : [4, 6],
    drawMs: 100, plan: null, move: false, jpeg,
    photo: {
      id: String(i), topic: i === 1 ? "lake" : "mountain", provider: "commons",
      visual: digest(i === 30 ? images[0] : bytes).slice(0, 16), sha256: digest(bytes),
      width: 960, height: 640, file: "unused", query: "test", page: "https://example.org/",
    },
  }));
  const local = await rank(tiles, hash);
  assert.equal(local.status, "pending-review");
  assert.equal(local.method, "local");
  assert.equal(local.decision, undefined);
  assert.deepEqual(local.top4.map(row => row.index), [1, 2, 3, 4]);
  assert.equal(local.ranking[0].photo.provider, "commons");
  const external = await rank(tiles, hash, Buffer.from(JSON.stringify(receipt)));
  assert.equal(external.method, "decision");
  assert.deepEqual(external.top4.map(row => row.index), [32, 31, 30, 29]);
  assert(external.top4[0].flags.includes("low-contrast"));
  assert(external.top4[1].sameScene.includes(1));
  assert(external.top4[2].flags.includes("repeated-topic"));
});

test("screen and rank reject incomplete input before opening any server", async () => {
  const batch = { id: "invalid", photos: [] };
  await assert.rejects(startScreen(".", batch));
  await assert.rejects(rankBatch(".", batch));
});

test("resume after the last capture, bind sources, and reject altered review evidence", async t => {
  // Synthetic checkpoint only. No browser, network, live inventory or model.
  const root = mkdtempSync(join(tmpdir(), "wallpaper-screen-"));
  const photos = await Promise.all(images.map(async (_, i) => {
    const bytes = await sharp({ create: {
      width: 223, height: 286, channels: 3, background: { r: i * 7, g: 60, b: 80 },
    } }).jpeg({ quality: 95 }).toBuffer();
    const sha256 = digest(bytes);
    const file = "raw/" + sha256 + ".jpg";
    save(join(root, file), bytes);
    return {
      provider: "commons" as const, query: "test", page: "https://example.org/", file, sha256,
      id: String(i), topic: String(i), width: 223, height: 286, visual: sha256.slice(0, 16),
    };
  }));
  const batch = { id: batchId(photos), photos };
  const dir = join(root, "screen", batch.id);
  t.after(() => {
    assert(!existsSync(join(dir, ".lock")));
    rmSync(root, { recursive: true });
  });
  const js = await build({
    entryPoints: [fileURLToPath(new URL("./render.ts", import.meta.url))],
    bundle: true, minify: true, write: false, platform: "browser", target: "es2020",
  });
  save(join(dir, "plan.json"), {
    batch: batch.id, sources: digest(Buffer.from(JSON.stringify(photos))),
    bundle: digest(js.outputFiles[0].contents), widths: [540, 1800], thumbnail: [223, 286],
  });
  for (const [i, { sha256, file }] of photos.entries()) {
    const base = join(dir, String(i + 1).padStart(2, "0"));
    linkSync(join(root, file), base + ".jpg");
    save(base + ".json", {
      sha256, jpg: sha256, index: i + 1, drawMs: 1, mode: 1,
      move: false, plan: null, after: [3, 4.5], fullAfter: [3, 4.5],
    });
  }
  const { inputHash } = await startScreen(root, batch);
  assert(existsSync(join(dir, "blind.jpg")) && !existsSync(join(dir, "local.json")));
  const votes = join(root, "votes.json");
  const ballot = { batch: batch.id, reviewer: "test", items: photos.map(p => ({ grade: "A", topic: p.topic })) };
  save(votes, { ...ballot, hash: "wrong" });
  await assert.rejects(review(root, batch, votes), /盲审输入摘要不符/);
  assert(!existsSync(join(dir, "review.json")));
  assert(!existsSync(join(dir, "ballot.json")));
  save(votes, { ...ballot, hash: inputHash });
  const first = await review(root, batch, votes);
  assert.deepEqual(readFileSync(join(dir, "ballot.json")), readFileSync(votes));
  assert.equal(first.published, false);
  assert.deepEqual(first, await review(root, batch, votes));
  photos[0].topic = "changed";
  await assert.rejects(rankBatch(root, batch), /构图版本变化/);
  photos[0].topic = "0";
  save(join(dir, "01.jpg"), Buffer.from("corrupt"));
  await assert.rejects(rankBatch(root, batch));
});
