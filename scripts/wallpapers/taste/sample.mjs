import assert from "node:assert/strict";
import console from "node:console";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { decisionPoolPolicy } from "../refill/decision-pool.ts";

const qa = resolve(import.meta.dirname, "../../../.wallpaper-refill/qa");
const focus = resolve(qa, "focus");
const output = resolve(qa, "taste");
const seed = 20261223;
const openingKey = "A-2-10";
const quotas = {
  "cross-round": 7,
  "low-score-aa": 6,
  "within-round": 5,
  "any-c": 7,
  "double-a": 9,
  "double-b": 8,
};

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const grades = (vote) => [vote.r1.grade, vote.r2.grade].sort().join("");
const counts = (rows, select) => Object.fromEntries(
  Array.from(Map.groupBy(rows, select), ([key, values]) => [key, values.length]),
);

function randomSource(initial) {
  let state = initial;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function shuffle(input, random) {
  const result = [...input];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function stratum(row, historical) {
  const prior = grades(row.prev);
  const current = grades(row.old);
  if (row.m.alt) return "layout-pair";
  if (prior.includes("C") || current.includes("C")) return "any-c";
  if (row.eligible && [prior, current].sort().join("/") === "AA/BB") return "cross-round";
  if (current === "AB") return "within-round";
  if (current === "AA" && prior === "AA" && !historical.has(row.key)
      && Math.max(row.neutral.score, row.landscape.score) < 75) return "low-score-aa";
  return current === "AA" ? "double-a" : "double-b";
}

function distance(a, b) {
  let bits = a ^ b;
  let count = 0;
  while (bits) {
    bits &= bits - 1n;
    count++;
  }
  return count;
}

function repeats(row, selected) {
  return selected.some((other) => row.sha256 === other.sha256
    || (row.seriesFamily && row.seriesFamily === other.seriesFamily)
    || distance(row.visualBits, other.visualBits) <= decisionPoolPolicy.distanceMax);
}

function chooseOriginals(pool, pairs, opening, random) {
  const columns = [
    ["group", 5], ["groupBatch", 4], ["topic", 2], ["provider", 2], ["mode", 2],
  ];
  const picked = [opening];
  const context = [...pairs, opening];
  for (const [layer, quota] of Object.entries(quotas)) {
    let remaining = quota - Number(layer === opening.stratum);
    const candidates = shuffle(pool.filter((row) => row.stratum === layer && row.key !== opening.key), random);
    while (remaining > 0) {
      const filled = columns.map(([field]) => counts(context, (row) => row[field]));
      const groupCounts = counts(picked, (row) => row.group);
      const valid = candidates.filter((row) => (groupCounts[row.group] ?? 0) < 14 && !repeats(row, context));
      const balance = (row) => columns.reduce((score, [field, weight], index) => (
        score + weight * (filled[index][row[field]] ?? 0)
      ), 0);
      valid.sort((a, b) => balance(a) - balance(b));
      if (!valid.length) return null;
      picked.push(valid[0]);
      context.push(valid[0]);
      remaining--;
    }
  }
  return picked;
}

function orderItems(originals, pairs, random) {
  const original = (row) => ({ row, variant: "original" });
  const strict = (row) => ({ row, variant: "strict" });
  const deliberatelyReversed = new Set(shuffle(pairs, random).slice(0, 4));
  const first = pairs.map((row) => deliberatelyReversed.has(row) ? strict(row) : original(row));
  const last = pairs.map((row) => deliberatelyReversed.has(row) ? original(row) : strict(row));
  const opening = original(originals[0]);
  for (let attempt = 0; attempt < 4096; attempt++) {
    const filler = shuffle(originals.slice(1), random).map(original);
    const ordered = [opening, ...shuffle([...first, ...filler.slice(0, 20)], random),
      ...shuffle([...last, ...filler.slice(20)], random)];
    const separated = pairs.every((row) => ordered.findLastIndex((entry) => entry.row === row)
      - ordered.findIndex((entry) => entry.row === row) >= 19);
    const mixed = ordered.every(({ row }, index) => index < 3
      || ordered.slice(index - 3, index).some((entry) => entry.row.group !== row.group));
    if (separated && mixed) return ordered;
  }
  throw Error("未找到满足配对间距和批组混排约束的盲评顺序");
}

function writeOrCheck(name, value) {
  const path = resolve(output, name);
  const contents = `${JSON.stringify(value, null, 2)}\n`;
  try {
    writeFileSync(path, contents, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    assert.ok(readFileSync(path, "utf8") === contents, `已有 ${name} 与复算结果不同，已保留原文件`);
  }
  return digest(contents);
}

const summary = readFileSync(resolve(focus, "summary.json"));
const frozen = readFileSync(resolve(focus, "frozen.json"));
const { rows: summaryRows } = JSON.parse(summary);
const { groups, rows: frozenRows } = JSON.parse(frozen);
const frozenByKey = new Map(frozenRows.map((row) => [row.key, row]));
assert.equal(frozenByKey.size, 288);
assert.equal(new Set(summaryRows.map((row) => row.key)).size, 288);
assert.equal(summaryRows.length, 288);
const historical = new Set(Object.values(groups).flatMap(({ active, backup }) => [...active, ...backup]));
const rescued = new Set(Object.values(groups).flatMap((group) => group.rescued));
const rows = summaryRows.map((row) => {
  const original = frozenByKey.get(row.key);
  assert.ok(original, `冻结清单缺少 ${row.key}`);
  assert.deepEqual(Object.fromEntries(Object.keys(original).map((key) => [key, row[key]])), original);
  assert.equal(row.m.key, row.key);
  assert.equal(row.m.sha256, row.sha256);
  assert.match(row.visual, /^[0-9a-f]{16}$/i);
  return {
    ...row,
    stratum: stratum(row, historical),
    topic: row.old.r1.topic,
    groupBatch: `${row.group}-${row.batch}`,
    visualBits: BigInt(`0x${row.visual}`),
    seriesFamily: row.series?.trim().replace(/\s+(?:picture\s*|gn|p)?\d{2,}$|\s+picture\d+$/iu, ""),
  };
});
const pairs = rows.filter((row) => row.m.alt);
assert.equal(pairs.length, 9);
const isRenderable = (row) => row.readable
  && existsSync(resolve(focus, row.raw)) && statSync(resolve(focus, row.raw)).size === row.bytes
  && existsSync(resolve(focus, row.thumb));
const pool = rows.filter((row) => !row.m.alt && isRenderable(row));
assert.equal(pool.length, 279);
const opening = pool.find((row) => row.key === openingKey);
assert.equal(opening?.stratum, "double-a");
assert.ok(!repeats(opening, pairs));

const random = randomSource(seed);
let originals;
for (let attempt = 0; !originals && attempt < 256; attempt++) {
  originals = chooseOriginals(pool, pairs, opening, random);
}
assert.equal(originals?.length, 42, "无法满足原版分层配额");
assert.deepEqual(counts(originals, (row) => row.stratum), quotas);
assert.deepEqual(counts(originals, (row) => row.group), { A: 14, B: 14, C: 14 });

const distinct = [...pairs, ...originals];
for (const [index, row] of distinct.entries()) {
  assert.ok(isRenderable(row), `${row.key} 无可用的缓存原图及海报`);
  assert.ok(!repeats(row, distinct.slice(0, index)), `${row.key} 与另一底图重复`);
  assert.equal(digest(readFileSync(resolve(focus, row.raw))), row.sha256, `${row.key} 原图内容变化`);
  if (row.m.alt) {
    assert.equal(digest(readFileSync(resolve(focus, "strict", `${row.key}.jpg`))), row.m.alt.hash,
      `${row.key} 严格版内容变化`);
  }
}

const ordered = orderItems(originals, pairs, random);
const items = ordered.map(({ row, variant }, index) => ({
  id: `p${String(index + 1).padStart(2, "0")}`,
  key: row.key,
  variant,
  stratum: row.stratum,
}));
assert.equal(items.length, 60);
assert.equal(new Set(items.map((item) => item.key)).size, 51);
assert.equal(new Set(items.map((item) => `${item.key}/${item.variant}`)).size, 60);

mkdirSync(output, { recursive: true, mode: 0o700 });
const privateHash = writeOrCheck("private.json", { version: 1, items });
const modes = ({ row, variant }) => variant === "strict" ? row.m.alt.mode : row.mode;
const describe = (entries) => ({
  group: counts(entries, ({ row }) => row.group),
  batch: counts(entries, ({ row }) => row.groupBatch),
  provider: counts(entries, ({ row }) => row.provider),
  topic: counts(entries, ({ row }) => row.topic),
  mode: counts(entries, modes),
  stratum: counts(entries, ({ row }) => row.stratum),
  // The source-image ballots describe the strata. Strict versions share their original's ballots here.
  currentGrades: counts(entries, ({ row }) => grades(row.old)),
  priorGrades: counts(entries, ({ row }) => grades(row.prev)),
});
const receipt = {
  version: 1,
  seed,
  sha256: { summary: digest(summary), frozen: digest(frozen), private: privateHash },
  opening: { key: openingKey, reason: "暖橙山体、蓝色天空、深色林木和湖面倒影构成清晰色层，标题和主体之间有留白。" },
  basis: {
    "layout-pair": "纳入所有有严格重排版的底图，每对分别展示原版和严格版。",
    "cross-round": "同一原版的新旧双评由 AA 变为 BB 或反向变化，仅从有真正新一轮复评的展示图抽取。",
    "low-score-aa": "基础展示与候补均未收录，两套 Decision 分数均低于 75，视觉评审双 A。",
    "within-round": "原版当前一轮的评审分别给 A、B。非展示图沿用其历史双评。",
    "any-c": "原版任一轮至少一位评审给 C。",
    "double-a": "原版当前双评均为 A，且未分入优先的其他层。",
    "double-b": "原版当前双评均为 B，且未分入优先的其他层。",
    balancing: "非配对原版每组 14 张。固定种子在层内打散，优先扩展批次、临近稀缺题材、图源与构图模式覆盖。",
    duplicates: "按原图 SHA-256、系列名及至少 12 位 dHash 距离避免明显重复。每个配对仅计一张底图。",
    topics: "统计使用原版当前一轮第一位评审的题材标签，保留原标签。",
  },
  available: counts(pool, (row) => row.stratum),
  originals: describe(originals.map((row) => ({ row, variant: "original" }))),
  distinctImages: describe(distinct.map((row) => ({ row, variant: "original" }))),
  shown: describe(ordered),
  lowScoreAA: originals.filter((row) => row.stratum === "low-score-aa").map((row) => ({
    key: row.key, score: Math.max(row.neutral.score, row.landscape.score), topic: row.topic,
    inAdaptiveReserve: rescued.has(row.key),
  })),
  pairs: pairs.map(({ key }) => {
    const [first, second] = items.filter((item) => item.key === key);
    return { key, first: first.id, second: second.id, gap: Number(second.id.slice(1)) - Number(first.id.slice(1)) };
  }),
};
writeOrCheck("sampling-receipt.json", receipt);
console.log(`已核对 ${items.length} 格、${distinct.length} 张底图、${pairs.length} 对。清单 SHA-256 ${privateHash}`);
