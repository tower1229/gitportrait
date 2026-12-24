/* global fetch */
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reviewServer } from "./serve.mjs";

const cards = ["left", "right"].map((id, i) => ({ id, text: "信\n" + i, model: "hidden" }));

async function fixture(t, data = { cards }) {
  const temp = mkdtempDisposableSync(join(tmpdir(), "letter-review-"));
  const deck = join(temp.path, "deck.json");
  writeFileSync(deck, JSON.stringify(data));
  const server = reviewServer(temp.path).listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    temp.remove();
  });
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const api = origin + "/api/review";
  const put = (data, headers = { origin }) => fetch(api, {
    method: "PUT", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(data),
  });
  return { dir: temp.path, origin, api, put, deck };
}

test("only public fields and fixed routes are served to the local origin", async t => {
  const { origin, api, put } = await fixture(t);
  const response = await fetch(api);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.text();
  assert.doesNotMatch(body, /left|right|hidden|model/i);
  assert.deepEqual(JSON.parse(body).letters, cards.map(row => row.text));
  for (const path of ["/deck.json", "/ratings.json", "/serve.mjs", "/%2e%2e%2fdeck.json", "/api/review?file=x"]) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
  assert.equal((await put({}, {})).status, 403);
  assert.equal((await put({}, { origin: "https://example.org" })).status, 403);
  assert.equal((await fetch(api, { headers: { origin: "null" } })).status, 403);
  const [badHost] = await once(get(api, { headers: { host: "example.org" } }), "response");
  badHost.resume();
  assert.equal(badHost.statusCode, 403);
});

test("partial edits, explicit completion, stale tabs and deck binding", async t => {
  const { dir, api, put, deck } = await fixture(t);
  const initial = await (await fetch(api)).json();
  assert(!("favorite" in initial));
  assert.equal((await put({ ...initial, completed: true, favorite: null })).status, 400);
  initial.ratings[0].moving = 6;
  assert.equal((await put(initial)).status, 400);
  initial.ratings[0].moving = 2;
  assert.equal((await put(initial)).status, 200);
  assert.equal((await put(initial)).status, 409);
  const next = await (await fetch(api)).json();
  assert.equal(next.ratings[0].moving, 2);
  next.completed = true;
  for (const row of next.ratings) Object.assign(row, { understood: 5, accurate: 3, discovery: 1, moving: 2 });
  assert.equal((await put(next)).status, 400);
  assert.equal((await put({ ...next, favorite: 2 })).status, 400);
  assert.equal((await put({ ...next, favorite: 0 })).status, 200);
  const saved = JSON.parse(readFileSync(join(dir, "ratings.json")));
  assert.equal(saved.favorite, "left");
  assert.equal(saved.version, 1);
  assert.equal(saved.completed, true);
  assert.doesNotThrow(() => reviewServer(dir));
  writeFileSync(deck, JSON.stringify({ cards: cards.toReversed() }));
  assert.throws(() => reviewServer(dir), /Incompatible/);
});

for (const arms of ["DCB", "DCBA"]) {
  test(`${arms.length}-card verdict reveal requires durable completion and permanently freezes the saved scores`, t => {
    return checkVerdictReveal(t, arms);
  });
}

test("verdict-v2 protocol accepts T1..T4 and rejects unknown protocol or legacy arms", async t => {
  const arms = ["T1", "T2", "T3", "T4"];
  const rows = arms.map((arm, i) => ({ id: "card" + arm, text: "判词" + i }));
  const { origin, dir, api, put } = await fixture(t, { mode: "verdict", cards: rows });
  const entries = rows.map(({ id }, i) => ({ id, arm: arms[i], label: "策略" + arms[i], evidence: ["E1 · 事实"], note: "" }));
  const revealFile = join(dir, "reveal.json");
  const saved = () => JSON.parse(readFileSync(join(dir, "ratings.json")));
  const reveal = body => fetch(origin + "/api/reveal", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const body = await (await fetch(api)).json();
  Object.assign(body, { completed: true, favorite: 0 });
  for (const row of body.ratings) Object.assign(row, { understood: 4, discovery: 3, specificity: 4, moving: 3, keep: 3 });
  assert.equal((await put(body)).status, 200);
  const completed = await (await fetch(api)).json();

  writeFileSync(revealFile, JSON.stringify({ protocol: "unknown-v9", entries }));
  assert.equal((await reveal(completed)).status, 500);
  assert.equal(saved().revealed, false);

  writeFileSync(revealFile, JSON.stringify({ protocol: "verdict-v2", entries: [{ ...entries[0], arm: "A" }, ...entries.slice(1)] }));
  assert.equal((await reveal(completed)).status, 500);
  assert.equal(saved().revealed, false);

  writeFileSync(revealFile, JSON.stringify({ protocol: "verdict-v2", entries: entries.toReversed() }));
  const res = await reveal(completed);
  assert.equal(res.status, 200);
  const payload = await res.json();
  assert.deepEqual(payload.entries.map(e => e.arm), arms);
  assert.equal(saved().revealed, true);
  assert.equal((await put(completed)).status, 409);
});

async function checkVerdictReveal(t, arms) {
  const rows = Array.from(arms, (arm, i) => ({ id: "private" + arm, text: "短句" + i, model: "secret" }));
  const { origin, dir, api, put } = await fixture(t, { mode: "verdict", cards: rows });
  const entries = rows.map(({ id }) => ({ id, arm: id.at(-1), label: "secret", evidence: ["hidden"], note: "", extra: "private" }));
  const revealFile = join(dir, "reveal.json");
  const saved = () => JSON.parse(readFileSync(join(dir, "ratings.json")));
  const reveal = body => fetch(origin + "/api/reveal", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  writeFileSync(revealFile, JSON.stringify({ entries: entries.toReversed() }));
  for (const route of ["/", "/review.js", "/review.css", "/verdict.css", "/api/review"]) {
    assert.doesNotMatch(await (await fetch(origin + route)).text(), /secret|private[A-D]/);
  }
  for (const route of ["/api/reveal", "/reveal.json", "/deck.json", "/ratings.json"]) {
    assert.equal((await fetch(origin + route)).status, 404);
  }
  const read = async () => (await fetch(api)).json();
  const body = await read();
  assert.deepEqual(Object.keys(body.ratings[0]), ["understood", "discovery", "specificity", "moving", "keep", "feedback"]);
  Object.assign(body, { completed: true, favorite: null, revealed: true });
  assert.equal((await reveal(body)).status, 403);
  for (const row of body.ratings) Object.assign(row, { understood: 1, discovery: 2, specificity: 3, moving: 4 });
  assert.equal((await put(body)).status, 400);
  for (const row of body.ratings) row.keep = 5;
  assert.equal((await put(body)).status, 200);
  assert.equal(saved().revealed, false);
  assert.equal((await reveal(body)).status, 409);
  const completed = await read();
  const invalidEntries = arms.length === 3 ? [{ ...entries[0], arm: "A" }, ...entries.slice(1)] : [];
  writeFileSync(revealFile, JSON.stringify({ entries: invalidEntries }));
  assert.equal((await reveal(completed)).status, 500);
  assert.equal(saved().revealed, false);
  writeFileSync(revealFile, JSON.stringify({ entries: entries.toReversed() }));
  const result = await (await reveal(completed)).json();
  assert.deepEqual(result.entries, entries.map(({ arm, label, evidence, note }) => ({ arm, label, evidence, note })));
  assert.equal(saved().revealed, true);
  assert.equal((await put(completed)).status, 409);
  const locked = await read();
  assert.equal((await put({ ...locked, revealed: false, completed: false })).status, 409);
  assert.equal((await reveal(locked)).status, 200);
  assert.doesNotMatch(JSON.stringify(locked), /secret|private|hidden/);
  const restarted = reviewServer(dir).listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => restarted.close(resolve)));
  await once(restarted, "listening");
  const local = "http://127.0.0.1:" + restarted.address().port;
  const restored = await (await fetch(local + "/api/review")).json();
  assert.equal(restored.revealed, true);
  assert.equal((await fetch(local + "/api/review", {
    method: "PUT", headers: { origin: local, "content-type": "application/json" },
    body: JSON.stringify({ ...restored, completed: false }),
  })).status, 409);
}
