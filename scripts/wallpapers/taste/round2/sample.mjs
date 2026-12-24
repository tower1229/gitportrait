// Local QA only. Rebuild the same blind order from pinned inputs. Never replace an existing draw.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import console from "node:console";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import process from "node:process";

const qa = resolve(import.meta.dirname, "../../../../.wallpaper-refill/qa");
export const focus = join(qa, "focus");
const taste = join(qa, "taste");
export const output = join(taste, "round2");
export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export function read(path) {
  assert(path.startsWith(qa + sep) && realpathSync(path) === path);
  return readFileSync(path);
}
const idAt = (prefix, index) => prefix + String(index + 1).padStart(2, "0");

// Random salt drawn once. Separate hash domains keep order and assignment independent.
const seed = "a80abf50e94d48b0eb29540a97dd0139";
function shuffled(keys, domain) {
  return keys.map(key => ({ key, rank: sha([seed, domain, key].join("/")) }))
    .sort((a, b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0)
    .map(row => row.key);
}

function freeze(name, data, check) {
  const path = join(output, name);
  const bytes = JSON.stringify(data, null, 2) + "\n";
  if (!check && !existsSync(path)) writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
  assert.equal(sha(read(path)), sha(bytes), name + " 与复算结果不同，已保留原文件");
  return sha(bytes);
}

export function sample(check = true) {
  const policyBytes = read(join(taste, "analysis/policy.json"));
  const summary = read(join(focus, "summary.json"));
  const inputs = { policy: sha(policyBytes), summary: sha(summary) };
  assert.equal(inputs.policy, "a8999996c2cbf2ee651330feb0db7696151c788b57e9ada6f791d5aee42ebf44");
  assert.equal(inputs.summary, "393eb547992da6af057109d67f6a383cacbb5aac743dd97d2bb24954b5024e25");
  const policy = JSON.parse(policyBytes);
  const rows = new Map(JSON.parse(summary).rows.map(row => [row.key, row]));
  function load(dir, name) {
    const bytes = read(join(dir, name));
    assert.equal(sha(bytes), policy.source.sha256[name], name + " 与第一轮分析版本不符");
    return JSON.parse(bytes);
  }
  const frozen = load(focus, "frozen.json");
  const first = load(taste, "private.json");
  const votes = load(taste, "ratings.json");
  assert.equal(votes.revision, 60);
  assert.equal(votes.dataset, policy.source.dataset);
  assert.deepEqual(first.items.map(item => item.id), votes.ids);
  assert(first.items.every(item => ["A", "B", "C"].includes(votes.ratings[item.id])));
  const byVariant = variant => new Map(first.items.filter(x => x.variant === variant).map(x => [x.key, x.id]));
  const originals = byVariant("original"), strict = byVariant("strict");
  assert.equal(originals.size, 51);
  assert.equal(strict.size, 9);
  assert.deepEqual(policy.options.explore70to75, {
    scoreMinInclusive: 70, scoreMaxExclusive: 75, perGroupLimit: null,
  });

  const active = [], explore = [];
  for (const [name, group] of Object.entries(policy.groups)) {
    assert.deepEqual(group.displayKeys, frozen.groups[name].active);
    active.push(...group.displayKeys);
    for (const { key, score, grade } of group.comparisons.explore70to75.addedRows) {
      const row = rows.get(key);
      assert(frozen.groups[name].indexOnly.includes(key));
      assert.equal(score, Math.max(row.neutral.score, row.landscape.score));
      assert(score >= 70 && score < 75);
      assert.equal(grade, votes.ratings[originals.get(key)] ?? "unknown");
      explore.push(key);
    }
  }
  assert.equal(active.length, 51);
  assert.equal(explore.length, 17);
  assert.equal(new Set([...active, ...explore]).size, 68);
  const unseen = keys => keys.filter(key => !originals.has(key));
  const counts = { active: unseen(active).length, explore: unseen(explore).length };
  assert.deepEqual(counts, { active: 30, explore: 12 });
  const items = shuffled(unseen([...active, ...explore]), "single").map((key, index) => ({
    id: idAt("s", index), key, pool: active.includes(key) ? "active" : "explore", variant: "original",
  }));

  const keys = [...strict.keys()];
  assert.deepEqual(new Set(keys), new Set([...rows.values()].filter(row => row.m.alt).map(row => row.key)));
  const leftCount = 4 + (parseInt(sha(seed + "/count")[0], 16) % 2);
  const originalLeft = new Set(shuffled(keys, "side").slice(0, leftCount));
  const reused = {};
  const pairs = shuffled(keys, "pair").map((key, index) => {
    const ids = [originals.get(key), strict.get(key)];
    for (const [side, id] of ids.entries()) {
      const saved = JSON.parse(read(join(taste, "receipts", id + ".json")));
      assert.equal(saved.key, key);
      assert.equal(saved.id, id);
      assert.equal(saved.variant, side ? "strict" : "original");
      assert.equal(saved.hashes.manifest, policy.source.sha256["private.json"]);
      assert.equal(saved.hashes.summary, inputs.summary);
      reused[id] = sha(read(join(taste, "images", id + ".jpg")));
      assert.equal(reused[id], saved.output.sha256);
    }
    const [left, right] = originalLeft.has(key) ? ids : ids.reverse();
    return { id: idAt("c", index), key, left, right };
  });

  if (!check) mkdirSync(output, { recursive: true, mode: 0o700 });
  assert.equal(realpathSync(output), output);
  const manifest = freeze("private.json", { version: 2, items, pairs }, check);
  const receipt = { version: 2, source: policy.source, inputs, seed, manifest, counts,
    option: "explore70to75", pairs: pairs.length, originalLeft: leftCount, reused };
  freeze("sampling-receipt.json", receipt, check);
  return { items, rows, receipt };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === "--check"));
  const { receipt } = sample(process.argv[2] === "--check");
  console.log(JSON.stringify({ counts: receipt.counts, pairs: receipt.pairs, manifest: receipt.manifest }));
}
