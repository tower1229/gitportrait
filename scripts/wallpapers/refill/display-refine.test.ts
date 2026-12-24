import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import sharp from "sharp";
import { assessDisplay, refineDisplay } from "./display-refine";
import { selectSubjectReserve } from "./subject-reserve";

const hash = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

async function fixtures(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "selector-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const thumb = async (name: string, pixel: (x: number) => number[]) => {
    const data = Buffer.alloc(223 * 286 * 3);
    for (let i = 0; i < data.length / 3; i++) data.set(pixel(i % 223), 3 * i);
    const path = join(root, name + ".png");
    await sharp(data, { raw: { width: 223, height: 286, channels: 3 } }).png().toFile(path);
    return path;
  };
  const vivid = (x: number) => x % 32 < 16 ? [30, 40, 130] : [240, 210, 120];
  return {
    root,
    good: await thumb("good", vivid),
    flat: await thumb("flat", () => [75, 75, 75]),
    gray: await thumb("gray", x => Array(3).fill(x % 32 < 16 ? 50 : 200)),
    glare: await thumb("glare", x => Array(3).fill(x % 32 < 16 ? 10 : 240)),
    border: await thumb("border", x => x < 3 ? [0, 0, 0] : vivid(x + 16)),
  };
}

function row(index: number, thumb: string, score = 90, topic = "山岳") {
  const sha256 = hash(String(index));
  const neutral = { score, topic, confidence: 0.95 };
  return { batch: 1, index, sha256, visual: sha256.slice(0, 16), readable: true, neutral, landscape: neutral, thumb };
}

test("low colour alone is safe, weak contours, extreme light and narrow side strips are distinct risks", async t => {
  const f = await fixtures(t);
  for (const [thumb, reasons] of [
    [f.gray, []], [f.good, []], [f.flat, ["muted-weak-contours"]],
    [f.glare, ["muted-deep-shadows-and-glare"]], [f.border, ["side-border"]],
  ] as const) {
    const m = await assessDisplay(row(1, thumb));
    assert.deepEqual(m.reasons, reasons);
    assert.equal(m.stereo, null);
  }
});

test("detect repeated stereo halves but ignore a shared flat horizon and reject a stale original", async t => {
  const { root, good } = await fixtures(t);
  const raw = join(root, "raw.png");
  for (const repeat of [true, false]) {
    const data = Buffer.alloc(128 * 64 * 3);
    for (let i = 0; i < 128 * 64; i++) {
      const value = repeat ? (i % 64) * 17 % 255 : i < 128 * 32 ? 20 : 200;
      data.fill(value, i * 3, i * 3 + 3);
    }
    const bytes = await sharp(data, { raw: { width: 128, height: 64, channels: 3 } }).png().toBuffer();
    await writeFile(raw, bytes);
    const m = await assessDisplay({ ...row(1, good), raw, sha256: hash(bytes) });
    assert.deepEqual(m.reasons, repeat ? ["stereo-pair"] : []);
    await assert.rejects(assessDisplay({ ...row(1, good), raw }), /原图摘要不符/);
  }
  await assert.rejects(assessDisplay(row(1, raw)), /223×286/);
});

test("a swap preserves the complete pool, subject-only slots, near-duplicate exclusions and input order", async t => {
  const { flat, good } = await fixtures(t);
  const risk = row(1, flat);
  const same = row(2, good, 83);
  const rescued = row(3, good, 60, "建筑");
  const near = { ...row(4, good, 86), visual: risk.visual };
  const input = Object.freeze([near, risk, rescued, same].map(r => Object.freeze(r)));
  const base = selectSubjectReserve(input);
  const result = await refineDisplay(input);
  assert.deepEqual(result.originalActive, base.active);
  assert.deepEqual(result.active, [same]);
  assert.deepEqual(result.backup, [risk, rescued]);
  assert.deepEqual(result.rescued, [rescued]);
  assert.deepEqual(result.indexOnly, [near]);
  assert.deepEqual(result.swaps, [{ out: risk, in: same, reasons: ["muted-weak-contours"] }]);
  assert.deepEqual(result, await refineDisplay([...input].reverse()));
});

test("never reduce topic coverage or promote a weak, risky or review-only candidate", async t => {
  const { flat, good, border } = await fixtures(t);
  const input = [row(1, flat), row(2, good, 91, "湖泊"), row(3, good, 84, "湖泊"),
    row(4, good, 79), row(5, border, 83), row(6, good, 70, "花卉"), row(7, good, 84, "其他")];
  const result = await refineDisplay(input);
  assert.deepEqual(result.swaps, []);
  assert.equal(result.topicsBefore, 2);
  assert.equal(result.topicsAfter, 2);
  assert.deepEqual(result.active, result.originalActive);
  assert.deepEqual((await refineDisplay([])).active, []);
});

test("prioritize a hard defect, cap exchanges at two, and prefer a new subject when it fits", async t => {
  const { flat, good, border } = await fixtures(t);
  const input = [row(1, flat), row(2, flat), row(3, border, 94),
    row(4, good, 84), row(5, good, 83), row(6, good, 82), row(7, good, 81, "湖泊")];
  // A new subject is already promoted by the base pass unless it has ten subjects.
  for (let i = 8; i < 17; i++) input.push(row(i, good, 90, "题材" + i));
  const result = await refineDisplay(input);
  assert.deepEqual(result.swaps.map(s => [s.out.index, s.in.index]), [[3, 7], [1, 4]]);
  assert.equal(result.topicsBefore, 10);
  assert.equal(result.topicsAfter, 11);
  assert.equal(result.active.length, result.originalActive.length);
});
