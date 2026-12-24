import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { readRound3Results } from "./results.mjs";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const idAt = (prefix, index) => prefix + String(index + 1).padStart(2, "0");
const fakeJpeg = label => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(label)]);

// A temporary repository with synthetic evidence and image bytes for all three rounds.
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "taste-round3-results-"));
  t.after(() => rmSync(root, { recursive: true }));
  const qa = join(root, ".wallpaper-refill", "qa");
  const put = (path, value) => {
    const file = join(qa, path);
    mkdirSync(dirname(file), { recursive: true });
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value) + "\n");
    writeFileSync(file, bytes);
    return sha(bytes);
  };
  const load = path => JSON.parse(readFileSync(join(qa, path), "utf8"));
  const stateFor = (version, dataset, ids, ratings) => ({
    version, dataset, ids, ratings, revision: Math.max(1, Object.keys(ratings).length),
    cursor: ids.at(-1), updatedAt: "2026-01-01T00:00:00.000Z",
  });
  const folder = "taste/round3";
  const ratingsPath = folder + "/ratings.json";
  const receiptPath = id => folder + "/receipts/" + id + ".json";
  const audiences = Object.fromEntries(
    [..."ABCDEF"].map((group, groupIndex) => [group,
      Array.from({ length: [16, 16, 19, 15, 15, 17][groupIndex] }, (_, index) => {
        const key = group + "-1-" + idAt("", index);
        const changed = index === 0 && group !== "C";
        const protectedLayout = index === 0 && group === "C";
        const variant = changed ? "strict" : "original";
        const layout = {
          key, changed, method: changed ? "shift" : "original", mode: 1,
          sha256: sha("source/" + key), thumbHash: sha("thumb/" + key),
          ...(changed && { hash: sha("strict/" + key) }),
          ...(protectedLayout && { strict: { hash: sha("protected/" + key) } }),
        };
        const known = group === "A" || (group === "B" && index < 14) || (group === "C" && index < 18);
        return { key, variant, group, known, layout };
      })]),
  );
  const all = Object.values(audiences).flat();
  const known = all.filter(row => row.known);
  const history = new Map();
  function historicalItems(rows, extras, count, prefix) {
    const mappings = [...rows, ...extras];
    while (mappings.length < count) {
      mappings.push({ key: "C-" + (prefix === "p" ? 4 : 5) + "-" + idAt("", mappings.length),
        variant: "original" });
    }
    return mappings.map(({ key, variant }, index) => ({ id: idAt(prefix, index), key, variant }));
  }
  const pairKeys = Array.from({ length: 9 }, (_, index) => "A-3-" + idAt("", index));
  const priorItems = historicalItems(known.slice(0, 26),
    pairKeys.flatMap(key => ["original", "strict"].map(variant => ({ key, variant }))), 60, "p");
  const firstEntries = priorItems.map(({ id, key, variant }) =>
    [id, key, variant, put("taste/images/" + id + ".jpg", fakeJpeg(id))]);
  const round2Items = historicalItems(known.slice(26), [], 42, "s").map((item, index) =>
    ({ ...item, pool: index < known.length - 26 ? "active" : "explore" }));
  const secondEntries = round2Items.map(({ id, key, pool, variant }) =>
    [id, key, pool, variant, put("taste/round2/images/" + id + ".jpg", fakeJpeg(id))]);
  const pairs = pairKeys.map((key, index) => {
    const [left, right] = priorItems.filter(item => item.key === key).map(item => item.id);
    return { id: idAt("c", index), key, left, right };
  });
  const comparisons = pairs.map(({ id, key, left, right }) =>
    [id, key, left, sha(fakeJpeg(left)), right, sha(fakeJpeg(right))]);
  const oldRatings = items => Object.fromEntries(items.map(({ id, key }) => {
    const index = known.findIndex(row => row.key === key);
    const grade = index < 43 ? "A" : "B";
    if (index >= 0) history.set(key, { id, grade });
    return [id, grade];
  }));
  put("taste/private.json", { version: 1, items: priorItems });
  put("taste/round2/private.json", { version: 2, items: round2Items, pairs });
  const firstState = stateFor(1, sha(JSON.stringify(firstEntries)),
    priorItems.map(item => item.id), oldRatings(priorItems));
  const secondState = stateFor(2, sha(JSON.stringify([2, secondEntries, comparisons])),
    [...round2Items, ...pairs].map(item => item.id),
    { ...oldRatings(round2Items), ...Object.fromEntries(pairs.map(({ id }) => [id, "L"])) });
  put("final/algorithm-lock.json", { files: {
    "../taste/ratings.json": put("taste/ratings.json", firstState),
    "../taste/round2/ratings.json": put("taste/round2/ratings.json", secondState),
  } });

  const audits = {};
  for (const [group, rows] of Object.entries(audiences)) {
    const inactive = { key: group + "-2-01", sha256: sha("candidate/" + group) };
    put("final/pool-" + group + ".json", {
      group, active: rows.map(row => row.key),
      rows: [...rows.map(({ key, layout }) => ({ key, sha256: layout.sha256 })), inactive],
    });
    audits[group] = [...rows].reverse().map(({ key, layout }) => ({
      key, layout: layout.method, protected: Boolean(layout.strict),
      final: { id: layout.changed ? key + "+" : key, human: history.get(key) },
    })).concat({ key: inactive.key, final: null });
    for (const { key, layout } of rows) put("final/layout-out/" + key + ".json", layout);
  }
  const auditsPath = "final/audits-ABCDEF.json";
  put(auditsPath, audits);

  const unrated = all.filter(row => !row.known).reverse();
  const items = unrated.map(({ key, variant }, index) => ({ id: idAt("t", index), key, variant }));
  const manifestPath = folder + "/private.json";
  const writeDraw = () => {
    const manifest = put(manifestPath, { version: 3, items });
    return items.map(({ id, key, variant }, index) => {
      const { layout } = unrated[index];
      const digest = put(folder + "/images/" + id + ".jpg", fakeJpeg(id));
      put(receiptPath(id), {
        id, key, variant, sha256: layout.sha256, changed: layout.changed,
        thumbnail: layout.changed ? layout.hash : layout.thumbHash,
        selected: { method: layout.method, mode: layout.mode },
        hashes: { manifest }, output: { sha256: digest },
      });
      return [id, key, variant, digest];
    });
  };
  const entries = writeDraw();
  const makeState = votes => stateFor(3, sha(JSON.stringify(entries)), items.map(item => item.id), votes);
  const save = votes => put(ratingsPath, makeState(votes));
  const vote = (freshA, historicalA) => {
    const votes = Object.fromEntries(items.map(({ id, key }) => {
      const remainingA = "DEF".includes(key[0]) ? freshA-- : historicalA--;
      return [id, remainingA > 0 ? "A" : id === "t45" || id === "t50" ? "C" : "B"];
    }));
    save(votes);
  };
  return { read: () => readRound3Results(root), qa, put, load, ratingsPath, receiptPath,
    items, writeDraw, save, vote, auditsPath };
}

test("reports only counts before all third-round votes, including when no ratings file exists", t => {
  const data = fixture(t);
  assert.deepEqual(data.read(), { complete: false, rated: 0, total: 50, remaining: 50 });
  assert.equal(existsSync(join(data.qa, data.ratingsPath)), false);
  const votes = Object.fromEntries(data.items.slice(0, -1).map(({ id }) => [id, "A"]));
  const savedHash = data.save(votes);
  assert.deepEqual(data.read(), { complete: false, rated: 49, total: 50, remaining: 1 });
  assert.equal(sha(readFileSync(join(data.qa, data.ratingsPath))), savedHash);
});

test("settles thresholds on the actual 47, 51 and 98 final rows and reports each group", t => {
  const data = fixture(t);
  for (const [freshA, historicalA, expected] of [
    [39, 0, [[false, false], [false, false], [false, false]]],
    [40, 0, [[true, false], [false, false], [false, false]]],
    [40, 1, [[true, false], [true, false], [true, false]]],
    [42, 3, [[true, false], [true, true], [true, false]]],
    [43, 3, [[true, true], [true, true], [true, true]]],
  ]) {
    data.vote(freshA, historicalA);
    const { complete, rated, total, remaining, fresh, historical, combined, byGroup } = data.read();
    assert.deepEqual([complete, rated, total, remaining], [true, 50, 50, 0]);
    const results = [fresh, historical, combined];
    assert.deepEqual(results.map(({ n, A }) => [n, A]),
      [[47, freshA], [51, historicalA + 43], [98, freshA + historicalA + 43]]);
    assert.deepEqual(results.map(({ atLeast85, atLeast90 }) => [atLeast85, atLeast90]), expected);
    assert.deepEqual(Object.values(byGroup).map(({ n }) => n), [16, 16, 19, 15, 15, 17]);
    assert.equal(Object.values(byGroup).reduce((sum, { A }) => sum + A, 0), combined.A);
    assert.equal(fresh.C, 1);
    assert.equal(historical.C, historicalA === 3 ? 0 : 1);
    assert.equal(combined.B, fresh.B + historical.B);
    assert.equal(combined.C, fresh.C + historical.C);
    assert.equal(combined.percentA, Number((combined.A * 100 / 98).toFixed(2)));
  }
});

test("rejects an unexpected variant, final membership or protected-layout selection", t => {
  const data = fixture(t);
  const audits = data.load(data.auditsPath);
  const protectedRow = audits.C.find(row => row.protected);
  protectedRow.final.id += "+";
  data.put(data.auditsPath, audits);
  assert.throws(data.read, /构图回执与最终展示版不符/);
  protectedRow.final.id = protectedRow.key;
  const inactive = audits.A.find(row => row.final === null);
  inactive.final = { id: inactive.key };
  data.put(data.auditsPath, audits);
  assert.throws(data.read, /展示名单与审计最终版不符/);
  inactive.final = null;
  data.put(data.auditsPath, audits);

  const item = data.items.find(row => row.variant === "strict");
  item.variant = "original";
  data.writeDraw();
  assert.throws(data.read, /未准确覆盖最终版待评名单/);
});

test("rejects changed image bytes, invalid scores and mismatched rendering provenance", t => {
  const data = fixture(t);
  const item = data.items[0];
  data.save({ [item.id]: "L" });
  assert.throws(data.read, /评分与匿名样本或评分格式不符/);
  data.save({ [item.id]: "A" });
  data.put("taste/round3/images/" + item.id + ".jpg", fakeJpeg("substituted"));
  assert.throws(data.read, /评分与匿名样本或评分格式不符/);
  data.writeDraw();
  const path = data.receiptPath(item.id);
  const receipt = data.load(path);
  data.put(path, { ...receipt, thumbnail: sha("wrong thumbnail") });
  assert.throws(data.read, /高清图与构图或渲染回执不符/);
  data.put(path, { ...receipt, output: { sha256: sha("wrong output") } });
  assert.throws(data.read, /高清图与构图或渲染回执不符/);
});

test("requires locked old vote bytes and joins historical votes from each final version", t => {
  const data = fixture(t);
  const path = "taste/round2/ratings.json";
  const old = data.load(path);
  data.put(path, { ...old, revision: old.revision + 1 });
  assert.throws(data.read, /历史评分与算法锁不符/);
  data.put(path, old);
  const audits = data.load(data.auditsPath);
  audits.A.find(row => row.final?.human).final.human.grade = "C";
  data.put(data.auditsPath, audits);
  assert.throws(data.read, /最终版历史票与审计不符/);
});
