/* global fetch, structuredClone */
import assert from "node:assert/strict";
import {
  existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, readdirSync,
  renameSync, symlinkSync, writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startTasteServer } from "./server.mjs";

const ids = Array.from({ length: 60 }, (_, n) => `p${String(n + 1).padStart(2, "0")}`);

function fixture(t) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), "taste-"));
  const root = tmp.path;
  const base = join(root, ".wallpaper-refill/qa/taste");
  const assets = join(root, "scripts/wallpapers/taste");
  const images = join(base, "images");
  const mapping = join(base, "private.json");
  const ratings = join(base, "ratings.json");
  const servers = new Set();
  t.after(async () => {
    for (const server of servers) {
      await new Promise(resolve => server.close(resolve));
    }
    tmp.remove();
  });

  mkdirSync(images, { recursive: true });
  mkdirSync(assets, { recursive: true });
  for (const name of ["index.html", "style.css", "app.js"]) {
    writeFileSync(join(assets, name), name);
  }
  const items = ids.map(id => {
    writeFileSync(join(images, `${id}.jpg`), id);
    return { id, key: `private-${id}`, variant: "wide", stratum: "hidden" };
  });
  writeFileSync(mapping, JSON.stringify({ version: 1, items }));

  async function start(demo = false) {
    const server = await startTasteServer({ root, demo, port: 0 });
    servers.add(server);
    const { address, port } = server.address();
    assert.equal(address, "127.0.0.1");
    const origin = `http://${address}:${port}`;
    function get(path = "/state", headers = {}) {
      return fetch(origin + path, { headers });
    }
    function post(input, headers = {}) {
      return fetch(origin + "/state", {
        method: "POST",
        headers: { "content-type": "application/json", origin, ...headers },
        body: typeof input === "string" ? input : JSON.stringify(input),
      });
    }
    return {
      origin, get, post,
      state: async () => (await get()).json(),
      close: async () => {
        await new Promise(resolve => server.close(resolve));
        servers.delete(server);
      },
    };
  }
  return { start, base, ratings, mapping, assets, images, items };
}

function payload({ dataset, revision, ratings, cursor }, changes = {}) {
  return { dataset, revision, ratings, cursor, ...changes };
}

function rawStatus(origin, path, headers) {
  return new Promise((resolve, reject) => {
    request(origin, { path, headers }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on("error", reject).end();
  });
}

test("GET and export expose only anonymous state and never create a progress file", async t => {
  const f = fixture(t);
  const api = await f.start();
  const initial = await api.state();
  const link = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  assert.equal(await rawStatus(api.origin, "/", link), 200);
  assert.equal(await rawStatus(api.origin, "/state", link), 403);
  assert.equal(await rawStatus(api.origin, "/export.json", link), 403);
  assert.match(initial.dataset, /^[a-f0-9]{64}$/);
  assert.deepEqual(initial, {
    version: 1, dataset: initial.dataset, revision: 0, ids, ratings: {}, cursor: "p01", updatedAt: null,
  });
  const file = await api.get("/export.json");
  assert.match(file.headers.get("content-disposition"), /^attachment/);
  assert.deepEqual(await file.json(), initial);
  assert.deepEqual(readdirSync(f.base).sort(), ["images", "private.json"]);
  for (const path of ["/", "/index.html", "/style.css", "/app.js", "/images/p01.jpg", "/images/p60.jpg"]) {
    const response = await api.get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(await response.text(), path === "/" ? "index.html" : path.slice(1).replace(/^images\/(p\d+).jpg$/, "$1"));
  }
});

test("concurrent saves, backup, restart, changing grades, export and demo isolation", async t => {
  const f = fixture(t);
  const api = await f.start();
  const initial = await api.state();
  const moved = await (await api.post(payload(initial, { cursor: "p60" }))).json();
  assert.equal(moved.revision, 1);
  const results = await Promise.all(["A", "B"].map(grade =>
    api.post(payload(moved, { ratings: { p60: grade } }))));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const winner = await results.find(r => r.ok).json();
  assert.equal(winner.revision, 2);
  assert.ok(["A", "B"].includes(winner.ratings.p60));
  assert.equal(winner.cursor, "p60");
  assert.equal(new Date(winner.updatedAt).toISOString(), winner.updatedAt);
  const history = join(f.base, "history");
  const backups = readdirSync(history);
  assert.equal(backups.length, 1);
  assert.deepEqual(JSON.parse(readFileSync(join(history, backups[0]))), moved);
  await api.close();
  const restart = await f.start();
  assert.deepEqual(await restart.state(), winner);
  const full = Object.fromEntries(ids.map(id => [id, "C"]));
  const saved = await (await restart.post(payload(winner, { ratings: full }))).json();
  assert.deepEqual(saved.ratings, full);
  assert.equal(saved.revision, 3);
  assert.deepEqual(await (await restart.get("/export.json")).json(), saved);
  const demo = await f.start(true);
  assert.deepEqual(await demo.state(), initial);
  assert.ok(!existsSync(join(f.base, "demo")));
  assert.ok((await demo.post(payload(initial, { ratings: { p01: "A" } }))).ok);
  assert.deepEqual(JSON.parse(readFileSync(join(f.base, "demo/ratings.json"))).ratings, { p01: "A" });
  assert.deepEqual(JSON.parse(readFileSync(f.ratings)), saved);
});

test("reject bad data, missing ratings, wrong origin or host and non-allowlisted paths", async t => {
  const f = fixture(t);
  const api = await f.start();
  const initial = await api.state();
  const saved = await (await api.post(payload(initial, { ratings: { p01: "A", p02: "B" } }))).json();
  for (const path of ["/private.json", "/ratings.json", "/images/p61.jpg", "/server.mjs",
    "/images/../private.json", "/%2e%2e/private.json", "//state", "/state?extra", "/images/"]) {
    assert.equal(await rawStatus(api.origin, path), 404, path);
  }
  assert.equal(await rawStatus(api.origin, "/state", { host: "localhost" }), 403);
  assert.equal((await api.get("/state", { origin: "https://example.com" })).status, 403);
  const valid = payload(saved);
  assert.equal((await fetch(api.origin + "/state", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(valid),
  })).status, 403);
  assert.equal((await api.post(valid, { origin: "null" })).status, 403);
  assert.equal((await api.post(valid, { origin: api.origin + "/" })).status, 403);
  assert.equal((await api.post(valid, { "content-type": "text/plain" })).status, 415);
  assert.equal((await api.post("a".repeat(9000))).status, 413);
  assert.equal((await api.post("{")).status, 400);
  assert.equal((await api.post(payload(saved, { dataset: "other" }))).status, 409);
  for (const changes of [{ ratings: {} }, { ratings: { p01: "B" } }, { ratings: [] },
    { ratings: { ...saved.ratings, p03: "D" } }, { ratings: { ...saved.ratings, p00: "C" } },
    { revision: "1" }, { revision: 1.5 }, { cursor: "p61" }, { cursor: null }, { version: 1 }]) {
    assert.equal((await api.post(payload(saved, changes))).status, 400);
  }
  assert.deepEqual(await api.state(), saved);
  assert.ok(!existsSync(join(f.base, "history")));
});

test("a different image, key or variant invalidates saved state without overwriting it", async t => {
  const f = fixture(t);
  const api = await f.start();
  const saved = await (await api.post(payload(await api.state(), { ratings: { p02: "C" } }))).json();
  for (const field of ["key", "variant"]) {
    const items = structuredClone(f.items);
    items[1][field] += "-changed";
    writeFileSync(f.mapping, JSON.stringify({ version: 1, items }));
    assert.equal((await api.post(payload(saved))).status, 409);
    const restart = await f.start();
    assert.equal((await restart.get()).status, 409);
    await restart.close();
  }
  writeFileSync(f.mapping, JSON.stringify({ version: 1, items: f.items }));
  writeFileSync(join(f.images, "p02.jpg"), "changed");
  assert.equal((await api.get("/images/p02.jpg")).status, 409);
  assert.equal((await api.post(payload(saved))).status, 409);
  const restart = await f.start();
  assert.equal((await restart.get()).status, 409);
  assert.deepEqual(JSON.parse(readFileSync(f.ratings)), saved);
});

test("symlinked assets, images, progress files and directories are refused", async t => {
  const f = fixture(t);
  const api = await f.start();
  const valid = payload(await api.state());
  const original = readFileSync(f.mapping);
  const js = join(f.assets, "app.js");
  renameSync(js, js + ".original");
  symlinkSync(f.mapping, js);
  assert.equal((await api.get("/app.js")).status, 403);
  symlinkSync(f.mapping, f.ratings);
  assert.equal((await api.get()).status, 403);
  assert.equal((await api.post(valid)).status, 403);
  assert.deepEqual(readFileSync(f.mapping), original);
  renameSync(f.images, f.images + "-original");
  symlinkSync(f.images + "-original", f.images);
  assert.equal((await api.get("/images/p01.jpg")).status, 403);
  await assert.rejects(f.start(), { status: 403 });
});

test("unreadable, malformed or incompatible progress and unsafe backup locations fail closed", async t => {
  const f = fixture(t);
  const api = await f.start();
  const saved = await (await api.post(payload(await api.state(), { ratings: { p01: "C" } }))).json();
  const update = payload(saved, { cursor: "p02" });
  for (const text of ["{", JSON.stringify({ ...saved, version: 2 }),
    JSON.stringify({ ...saved, ids: [...ids].reverse() }),
    JSON.stringify({ ...saved, ratings: { p01: "D" } })]) {
    writeFileSync(f.ratings, text);
    assert.equal((await api.post(update)).ok, false);
    assert.equal(readFileSync(f.ratings, "utf8"), text);
  }
  writeFileSync(f.ratings, JSON.stringify(saved));
  symlinkSync(f.assets, join(f.base, "history"));
  assert.equal((await api.post(update)).status, 403);
  assert.deepEqual(await api.state(), saved);
  assert.deepEqual(readdirSync(f.assets).sort(), ["app.js", "index.html", "style.css"]);
});
