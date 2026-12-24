// Offline settlement. The local rating UI does not import this file.
import { pathToFileURL } from "node:url";
import console from "node:console";
import { createHash } from "node:crypto";
import { closeSync, constants, lstatSync, openSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import { isDeepStrictEqual } from "node:util";
import { readRound2State } from "../round2/server.mjs";

const VERSION = 3;
const groups = ["A", "B", "C", "D", "E", "F"];
const groupSizes = [16, 16, 19, 15, 15, 17];
const grades = ["A", "B", "C"];
const keyPattern = /^[A-F]-[1-9]-[0-9]{2}$/;
const digestPattern = /^[0-9a-f]{64}$/;
const idsFor = (prefix, count) => Array.from({ length: count }, (_, index) =>
  prefix + String(index + 1).padStart(2, "0"));
const ids = idsFor("t", 50);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const identity = ({ key, variant }) => variant === "strict" ? key + "+" : key;
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const validKey = key => typeof key === "string" && keyPattern.test(key);
const validDigest = value => typeof value === "string" && digestPattern.test(value);

class InvalidInput extends Error {}

function check(condition, message) {
  if (!condition) throw new InvalidInput(message);
}

function read(path) {
  check(realpathSync(path) === path && lstatSync(path).isFile(), "结算输入必须是本地普通文件");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

const json = path => JSON.parse(read(path));

function readDataset(folder, version, expectedIds) {
  const manifestBytes = read(join(folder, "private.json"));
  const { items, version: manifestVersion } = JSON.parse(manifestBytes);
  check(manifestVersion === version && Array.isArray(items) && items.length === expectedIds.length,
    "匿名样本清单版本或数量不符");
  const entries = items.map((item, index) => {
    const { id, key, variant } = item;
    check(id === expectedIds[index] && validKey(key) && ["original", "strict"].includes(variant),
      "匿名样本清单格式不符");
    const bytes = read(join(folder, "images", id + ".jpg"));
    check(bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
      "匿名样本必须是 JPEG");
    return [id, key, variant, sha(bytes)];
  });
  return { entries, items, manifestHash: sha(manifestBytes), dataset: sha(JSON.stringify(entries)) };
}

function validateState(state, version, dataset, expectedIds) {
  const fields = ["version", "dataset", "revision", "ids", "ratings", "cursor", "updatedAt"];
  check(isObject(state) && Object.keys(state).length === fields.length &&
    fields.every(field => Object.hasOwn(state, field)) &&
    state.version === version && state.dataset === dataset && isDeepStrictEqual(state.ids, expectedIds) &&
    Number.isSafeInteger(state.revision) && state.revision > 0 && expectedIds.includes(state.cursor) &&
    typeof state.updatedAt === "string" && Number.isFinite(Date.parse(state.updatedAt)) &&
    new Date(state.updatedAt).toISOString() === state.updatedAt && isObject(state.ratings) &&
    Object.entries(state.ratings).every(([id, grade]) => expectedIds.includes(id) && grades.includes(grade)),
  "评分与匿名样本或评分格式不符");
  return state.ratings;
}

function readHistoricalVotes(root, taste, final) {
  const { files } = json(join(final, "algorithm-lock.json"));
  const history = new Map();
  for (const version of [1, 2]) {
    const folder = version === 1 ? taste : join(taste, "round2");
    const lockKey = version === 1 ? "../taste/ratings.json" : "../taste/round2/ratings.json";
    const bytes = read(join(folder, "ratings.json"));
    check(validDigest(files?.[lockKey]) && sha(bytes) === files[lockKey], "历史评分与算法锁不符");
    const state = JSON.parse(bytes);
    let items;
    if (version === 1) {
      const previousIds = idsFor("p", 60);
      const first = readDataset(folder, version, previousIds);
      validateState(state, version, first.dataset, previousIds);
      items = first.items;
    } else {
      check(isDeepStrictEqual(state, readRound2State(root)), "第二轮评分已变更或与样本不符");
      const manifest = json(join(folder, "private.json"));
      items = manifest.items;
      check(manifest.version === version && Array.isArray(items) && items.length === 42 &&
        items.every((item, index) => item.id === state.ids[index] &&
          validKey(item.key) && item.variant === "original"), "第二轮匿名样本清单不符");
    }
    for (const item of items) {
      const grade = state.ratings[item.id];
      const key = identity(item);
      check(!history.has(key) && grades.includes(grade), "历史候选票缺失、重复或等级无效");
      history.set(key, { id: item.id, grade });
    }
  }
  return history;
}

function indexRows(rows, group) {
  check(Array.isArray(rows), "最终池或审计缺少逐图记录");
  const byKey = new Map();
  for (const row of rows) {
    check(validKey(row.key) && row.key.startsWith(group + "-") && !byKey.has(row.key),
      "最终池或审计含重复或无效的素材键");
    byKey.set(row.key, row);
  }
  return byKey;
}

function readFinalRows(final, history) {
  const audits = json(join(final, "audits-ABCDEF.json"));
  check(isObject(audits) && Object.keys(audits).length === groups.length, "最终审计组别不符");
  return groups.flatMap((group, index) => {
    const pool = json(join(final, "pool-" + group + ".json"));
    const candidates = indexRows(pool.rows, group);
    const audited = indexRows(audits[group], group);
    check(pool.group === group && Array.isArray(pool.active) && pool.active.length === groupSizes[index] &&
      new Set(pool.active).size === pool.active.length && candidates.size === audited.size &&
      [...candidates.keys()].every(key => audited.has(key)), "最终池与审计组别或样本数量不符");
    const active = new Set(pool.active);
    check([...audited.values()].every(row => Boolean(row.final) === active.has(row.key)),
      "展示名单与审计最终版不符");
    return pool.active.map(key => {
      const candidate = candidates.get(key);
      const audit = audited.get(key);
      check(candidate && isObject(audit.final), "展示名单缺少逐图证据");
      const layout = json(join(final, "layout-out", key + ".json"));
      const variant = layout.changed === true ? "strict" : "original";
      const sourceHash = layout.changed === true ? layout.hash : layout.thumbHash;
      const row = { key, group, variant, sourceHash, layout };
      check(layout.key === key && typeof layout.changed === "boolean" &&
        validDigest(layout.sha256) && layout.sha256 === candidate.sha256 && validDigest(sourceHash) &&
        audit.final.id === identity(row) && audit.layout === layout.method &&
        audit.protected === Boolean(layout.strict), "构图回执与最终展示版不符");
      const prior = history.get(identity(row));
      check(isDeepStrictEqual(audit.final.human, prior), "最终版历史票与审计不符");
      return { ...row, grade: prior?.grade };
    });
  });
}

function validateDraw(folder, draw, finalRows) {
  const missing = finalRows.filter(row => row.grade === undefined);
  const expected = new Map(missing.map(row => [row.key, row]));
  const fresh = missing.filter(row => "DEF".includes(row.group)).length;
  check(missing.length === 50 && fresh === 47 && finalRows.length - missing.length === 48,
    "历史票或第三轮最终版的覆盖数量不符");
  for (const [id, key, variant, digest] of draw.entries) {
    const row = expected.get(key);
    check(row && row.variant === variant, "第三轮样本未准确覆盖最终版待评名单");
    expected.delete(key);
    const receipt = json(join(folder, "receipts", id + ".json"));
    check(receipt.id === id && receipt.key === key && receipt.variant === variant &&
      receipt.sha256 === row.layout.sha256 && receipt.changed === row.layout.changed &&
      receipt.thumbnail === row.sourceHash && receipt.hashes?.manifest === draw.manifestHash &&
      receipt.selected?.method === row.layout.method && receipt.selected?.mode === row.layout.mode &&
      receipt.output?.sha256 === digest, "第三轮高清图与构图或渲染回执不符");
  }
}

function measure(rows) {
  const n = rows.length;
  const A = rows.filter(row => row.grade === "A").length;
  const B = rows.filter(row => row.grade === "B").length;
  const C = rows.filter(row => row.grade === "C").length;
  check(A + B + C === n, "结算缺少有效评分");
  return { n, A, B, C, percentA: Number((100 * A / n).toFixed(2)),
    atLeast85: 100 * A >= 85 * n, atLeast90: 100 * A >= 90 * n };
}

export function readRound3Results(root = resolve(import.meta.dirname, "../../../..")) {
  const repo = realpathSync(root);
  const qa = join(repo, ".wallpaper-refill", "qa");
  const taste = join(qa, "taste");
  const folder = join(taste, "round3");
  const final = join(qa, "final");
  const draw = readDataset(folder, VERSION, ids);
  const path = join(folder, "ratings.json");
  const ratings = lstatSync(path, { throwIfNoEntry: false }) ?
    validateState(json(path), VERSION, draw.dataset, ids) : {};
  const rated = Object.keys(ratings).length;
  const remaining = ids.length - rated;
  const progress = { complete: remaining === 0, rated, total: ids.length, remaining };
  const rows = readFinalRows(final, readHistoricalVotes(repo, taste, final));
  validateDraw(folder, draw, rows);
  if (remaining) return progress;

  const newVotes = new Map(draw.items.map(item => [item.key, ratings[item.id]]));
  const settled = rows.map(row => ({ ...row, grade: row.grade ?? newVotes.get(row.key) }));
  return {
    ...progress,
    fresh: measure(settled.filter(row => "DEF".includes(row.group))),
    historical: measure(settled.filter(row => "ABC".includes(row.group))),
    combined: measure(settled),
    byGroup: Object.fromEntries(groups.map(group => [group, measure(settled.filter(row => row.group === group))])),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(readRound3Results(), null, 2));
  } catch (error) {
    console.error(error instanceof InvalidInput ? error.message : "无法读取或验证第三轮结算输入");
    process.exitCode = 1;
  }
}
