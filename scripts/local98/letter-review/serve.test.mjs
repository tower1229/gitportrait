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

async function fixture(t) {
  const temp = mkdtempDisposableSync(join(tmpdir(), "letter-review-"));
  const deck = join(temp.path, "deck.json");
  writeFileSync(deck, JSON.stringify({ cards }));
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
