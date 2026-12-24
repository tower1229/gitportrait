// Offline only. Never expose pool memberships, previous votes or side assignments to the rating UI.
import { pathToFileURL } from "node:url";
import process from "node:process";
import assert from "node:assert/strict";
import console from "node:console";
import { join } from "node:path";
import { output, read, sample } from "./sample.mjs";

const grades = ["A", "B", "C"];
function counts(values) {
  assert(values.every(value => grades.includes(value)));
  const n = values.length;
  const votes = Object.fromEntries(grades.map(g => [g, values.filter(v => v === g).length]));
  return { n, ...votes, percentA: n ? +(100 * votes.A / n).toFixed(2) : null };
}

export function tabulate({ first, previous, manifest, policy, state }) {
  const { items, pairs } = manifest;
  const ids = [...items, ...pairs].map(x => x.id);
  assert.equal(new Set(ids).size, 51);
  assert.deepEqual(state.ids, ids);
  const seen = new Map(first.items.map(item => [item.id, item]));
  const oldGrades = variant => new Map(first.items.filter(item => item.variant === variant)
    .map(item => [item.key, previous.ratings[item.id]]));
  const originals = oldGrades("original"), strict = oldGrades("strict");
  const groups = Object.values(policy.groups);
  const active = groups.flatMap(group => group.displayKeys);
  const added = option => groups.flatMap(group => group.comparisons[option].addedRows);
  const full = added("explore70to75"), capped = added("explore70to75Limit2");
  const explore = full.map(row => row.key);
  assert.equal(active.length, 51);
  assert.equal(explore.length, 17);
  assert.equal(capped.length, 6);
  assert.equal(new Set([...active, ...explore]).size, 68);
  assert(capped.every(row => explore.includes(row.key)));
  for (const [pool, keys] of [["active", active], ["explore", explore]]) {
    assert.deepEqual(items.filter(x => x.pool === pool).map(x => x.key).sort(),
      keys.filter(key => !originals.has(key)).sort());
  }
  assert.deepEqual(pairs.map(p => p.key).sort(), [...strict.keys()].sort());
  for (const { key, left, right } of pairs) {
    const sides = [seen.get(left), seen.get(right)];
    assert(active.includes(key) && sides.every(item => item.key === key));
    assert.deepEqual(sides.map(x => x.variant).sort(), ["original", "strict"]);
  }
  const remaining = list => list.filter(({ id }) => !Object.hasOwn(state.ratings, id)).length;
  const pending = { singles: remaining(items), pairs: remaining(pairs) };
  const info = { dataset: state.dataset, revision: state.revision, firstRevision: previous.revision };
  // No interim scores or identification of which new samples are in the main pool.
  if (pending.singles || pending.pairs) return { ...info, complete: false, pending };

  for (const { key, id } of items) originals.set(key, state.ratings[id]);
  const measure = (keys, replace = false) => counts(keys.map(key =>
    (replace ? strict.get(key) : undefined) ?? originals.get(key)));
  const display = keys => {
    const original = measure(keys), reframed = measure(keys, true);
    const result = { original, reframed };
    for (const row of Object.values(result)) {
      row.atLeast85 = row.A * 100 >= 85 * row.n;
      row.atLeast90 = row.A * 100 >= 90 * row.n;
    }
    return result;
  };
  const reserve = list => ({
    ...measure(list.map(x => x.key)), extraOriginalBytes: list.reduce((n, x) => n + x.bytes, 0),
    firstSeen: list.filter(x => x.grade === "unknown").length,
  });
  const votes = pairs.map(({ key, id, left, right }) => {
    const vote = state.ratings[id];
    assert(["L", "R", "T"].includes(vote));
    const choice = vote === "T" ? "tie" : seen.get(vote === "L" ? left : right).variant;
    return { id, key, choice };
  });
  return {
    ...info, complete: true,
    display: display(active),
    byGroup: Object.fromEntries(Object.entries(policy.groups).map(([g, p]) => [g, display(p.displayKeys)])),
    additionalReserve: {
      all: reserve(full), twoPerGroup: reserve(capped),
      beyondCap: reserve(full.filter(row => !capped.some(x => x.key === row.key))),
    },
    preferences: Object.fromEntries(["original", "tie", "strict"].map(choice =>
      [choice, votes.filter(v => v.choice === choice).length])),
    votes,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readRound2State } = await import("./server.mjs");
  sample(true);
  const load = name => JSON.parse(read(join(output, name + ".json")));
  const result = tabulate({
    first: load("../private"), previous: load("../ratings"), policy: load("../analysis/policy"),
    manifest: load("private"), state: await readRound2State(),
  });
  console.log(JSON.stringify(result, null, 2));
}
