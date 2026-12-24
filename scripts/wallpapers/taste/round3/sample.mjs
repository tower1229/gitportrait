// Local QA only. Replay the final active pool, excluding already rated versions.
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import console from "node:console";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import process from "node:process";

const qa = resolve(import.meta.dirname, "../../../../.wallpaper-refill/qa");
const final = join(qa, "final");
export const output = join(qa, "taste/round3");
export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export function read(path) {
  assert(path.startsWith(qa + sep) && realpathSync(path) === path);
  return readFileSync(path);
}

function freeze(name, value, check) {
  const path = join(output, name);
  const bytes = JSON.stringify(value, null, 2) + "\n";
  if (!check && !existsSync(path)) writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
  assert.equal(sha(read(path)), sha(bytes), name + " 与复算结果不同，已保留原文件");
  return sha(bytes);
}

export function sample(check = true) {
  const evidence = read(join(final, "evidence.sha256"));
  const digest = sha(evidence);
  assert.equal(digest, "e8edc6e90105bf0aa0e67f0a953b2642efadacea44fc7585b30af2f5354e3d4b");
  const hashes = new Map(evidence.toString().trim().split("\n").map(line => [line.slice(66), line.slice(0, 64)]));
  function load(name) {
    const bytes = read(join(final, name));
    assert.equal(sha(bytes), hashes.get(".wallpaper-refill/qa/final/" + name), name);
    return JSON.parse(bytes);
  }

  const audits = load("audits-ABCDEF.json");
  const rows = new Map(), counts = {};
  for (const group of "ABCDEF") {
    const { active, rows: pool } = load("pool-" + group + ".json");
    const selected = audits[group].filter(row => row.final);
    assert.deepEqual(selected.map(row => row.key).sort(), [...active].sort());
    counts[group] = 0;
    for (const { key, final: version, layout: method } of selected) {
      if (version.human) continue;
      assert(/^[A-F]-[1-9]-\d\d$/.test(key) && key[0] === group && !rows.has(key));
      const source = pool.find(row => row.key === key);
      const layout = load("layout-out/" + key + ".json");
      assert.equal(layout.key, key);
      assert.equal(layout.sha256, source.sha256);
      assert.equal(layout.move, source.move);
      assert.equal(layout.originalMode, source.mode);
      assert.equal(layout.method, method);
      assert.equal(layout.changed, method !== "original");
      assert.equal(version.id, key + (layout.changed ? "+" : ""));
      const thumb = layout.changed ? join(final, "layout-out", key + ".jpg") : source.thumb;
      const thumbnail = layout.changed ? layout.hash : layout.thumbHash;
      assert.equal(sha(read(thumb)), thumbnail);
      rows.set(key, { ...source, layout, thumbnail });
      counts[group]++;
    }
  }
  assert.deepEqual(counts, { A: 0, B: 2, C: 1, D: 15, E: 15, F: 17 });
  assert.deepEqual([...rows.keys()].filter(key => "ABC".includes(key[0])).sort(), ["B-4-28", "B-5-19", "C-1-31"]);
  for (const field of ["sha256", "visual", "thumbnail"]) {
    assert.equal(new Set([...rows.values()].map(row => row[field])).size, 50, field);
  }

  // Drawn once, independent of the scores and of any previous round.
  const seed = "3da49ff3-4d71-40d3-898d-a8d3bb7a7405";
  const items = [...rows.keys()].map(key => ({ key, rank: sha(seed + "/" + key) }))
    .sort((a, b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0)
    .map(({ key }, i) => ({ id: "t" + String(i + 1).padStart(2, "0"), key,
      variant: rows.get(key).layout.changed ? "strict" : "original" }));
  if (!check) mkdirSync(output, { recursive: true, mode: 0o700 });
  assert.equal(realpathSync(output), output);
  const manifest = freeze("private.json", { version: 3, items }, check);
  const receipt = { version: 3, evidence: digest, seed, counts, manifest };
  freeze("sampling-receipt.json", receipt, check);
  return { items, rows, receipt };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === "--check"));
  const { receipt } = sample(process.argv[2] === "--check");
  console.log(JSON.stringify(receipt));
}
