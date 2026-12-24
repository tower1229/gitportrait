/* global fetch, structuredClone */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, readdirSync,
  renameSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { URL } from "node:url";
import { startTasteServer } from "./server.mjs";

const ids = Array.from({ length: 50 }, (_, index) => `t${String(index + 1).padStart(2, "0")}`);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const sampleBytes = id => `synthetic image ${id}`;

function fixture(t) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), "taste-round3-"));
  const root = tmp.path;
  const taste = join(root, ".wallpaper-refill/qa/taste");
  const base = join(taste, "round3");
  const images = join(base, "images");
  const assets = join(root, "scripts/wallpapers/taste");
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
  for (const name of ["index.html", "app.js", "style.css"]) {
    writeFileSync(join(assets, name), readFileSync(new URL(`../${name}`, import.meta.url)));
  }
  const oldFiles = ["ratings.json", "history/previous.json", "round2/ratings.json", "round2/history/previous.json"]
    .map(name => [join(taste, name), `old evidence ${name}`]);
  for (const [path, contents] of oldFiles) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  for (const id of ids) writeFileSync(join(images, `${id}.jpg`), sampleBytes(id));
  const manifest = {
    version: 3,
    items: ids.map((id, index) => ({
      id,
      key: `private-source-${(index % 25) + 1}`,
      variant: index < 25 ? "original" : "strict",
    })),
  };
  const setManifest = (value = manifest) => writeFileSync(mapping, JSON.stringify(value));
  setManifest();

  async function start(demo = false) {
    const server = await startTasteServer({ root, demo, port: 0 });
    servers.add(server);
    const { address, port } = server.address();
    assert.equal(address, "127.0.0.1");
    const origin = `http://${address}:${port}`;
    const get = (path = "/state") => fetch(origin + path);
    const post = (data, headers = {}) => fetch(origin + "/state", {
      method: "POST",
      headers: { "content-type": "application/json", origin, ...headers },
      body: JSON.stringify(data),
    });
    return {
      get, post,
      state: async path => (await get(path)).json(),
      close: async () => {
        await new Promise(resolve => server.close(resolve));
        servers.delete(server);
      },
    };
  }
  return { start, base, images, assets, ratings, manifest, setManifest, oldFiles };
}

function payload({ dataset, revision, ratings, cursor }, changes = {}) {
  return { dataset, revision, ratings, cursor, ...changes };
}

test("serves the single-image page with 50 anonymous items and the exact dataset fingerprint", async t => {
  const f = fixture(t);
  const api = await f.start();
  const entries = f.manifest.items.map(({ id, key, variant }) =>
    [id, key, variant, digest(sampleBytes(id))]);
  const expected = {
    version: 3, dataset: digest(JSON.stringify(entries)),
    revision: 0, ids, ratings: {}, cursor: "t01", updatedAt: null,
  };
  assert.deepEqual(await api.state(), expected);
  assert.deepEqual(await api.state("/export.json"), expected);
  assert.deepEqual(readdirSync(f.base).sort(), ["images", "private.json"]);

  for (const path of ["/", "/index.html"]) {
    const response = await api.get(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const html = await response.text();
    assert.match(html, /id="total">50<\/span>/);
    assert.match(html, /<progress id="progress"[^>]*max="50"/);
    assert.doesNotMatch(html, /id="total">60|<progress id="progress"[^>]*max="60"|private-source/);
  }
  for (const name of ["app.js", "style.css"]) {
    const response = await api.get(`/${name}`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), readFileSync(join(f.assets, name), "utf8"));
  }
  for (const id of ids) {
    const response = await api.get(`/images/${id}.jpg`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(await response.text(), sampleBytes(id));
  }
  for (const path of ["/private.json", "/ratings.json", "/demo/ratings.json", "/server.mjs",
    "/images/p01.jpg", "/images/s01.jpg", "/images/t51.jpg", "/images/private-source-1.jpg"]) {
    assert.equal((await api.get(path)).status, 404, path);
  }
});

test("ratings survive concurrent requests, restart, and edits while demo and old rounds stay isolated", async t => {
  const f = fixture(t);
  const formal = await f.start();
  const initial = await formal.state();
  const moved = await (await formal.post(payload(initial, { cursor: "t50" }))).json();
  assert.equal(moved.cursor, "t50");
  const competing = await Promise.all(["A", "B"].map(grade =>
    formal.post(payload(moved, { ratings: { t50: grade } }))));
  assert.deepEqual(competing.map(response => response.status).sort(), [200, 409]);
  const winner = await competing.find(response => response.ok).json();
  assert.equal(winner.revision, 2);
  assert.ok(["A", "B"].includes(winner.ratings.t50));
  const history = join(f.base, "history");
  const [backup] = readdirSync(history);
  assert.match(backup, /^ratings-1-/);
  assert.deepEqual(JSON.parse(readFileSync(join(history, backup))), moved);

  await formal.close();
  const restarted = await f.start();
  assert.deepEqual(await restarted.state(), winner);
  const allRatings = Object.fromEntries(ids.map(id => [id, "C"]));
  const updated = await (await restarted.post(payload(winner, { ratings: allRatings }))).json();
  assert.equal(updated.revision, 3);
  assert.deepEqual(updated.ratings, allRatings);
  assert.deepEqual(await restarted.state("/export.json"), updated);
  assert.deepEqual(JSON.parse(readFileSync(f.ratings)), updated);

  const demo = await f.start(true);
  assert.deepEqual(await demo.state(), initial);
  const demoFirst = await (await demo.post(payload(initial, { ratings: { t01: "A" } }))).json();
  const demoNext = await (await demo.post(payload(demoFirst, { ratings: { t01: "B" } }))).json();
  const demoFolder = join(f.base, "demo");
  assert.deepEqual(JSON.parse(readFileSync(join(demoFolder, "ratings.json"))), demoNext);
  const demoHistory = join(demoFolder, "history");
  assert.deepEqual(JSON.parse(readFileSync(join(demoHistory, readdirSync(demoHistory)[0]))), demoFirst);
  assert.equal(readdirSync(history).length, 2);
  assert.deepEqual(await restarted.state(), updated);
  for (const [path, contents] of f.oldFiles) {
    assert.equal(readFileSync(path, "utf8"), contents);
  }
});

test("rejects stale datasets without overwriting ratings after key, variant, or JPEG changes", async t => {
  const f = fixture(t);
  const api = await f.start();
  const input = payload(await api.state(), { ratings: { t01: "A" } });
  const saved = await (await api.post(input)).json();
  const original = readFileSync(f.ratings);
  for (const [field, value] of [["key", "changed-source"], ["variant", "strict"]]) {
    const changed = structuredClone(f.manifest);
    changed.items[0][field] = value;
    f.setManifest(changed);
    assert.equal((await api.get()).status, 409);
    assert.equal((await api.post(payload(saved))).status, 409);
    const restarted = await f.start();
    assert.equal((await restarted.get()).status, 409);
    await restarted.close();
  }
  f.setManifest();
  writeFileSync(join(f.images, "t01.jpg"), sampleBytes("t00"));
  assert.equal((await api.get("/images/t01.jpg")).status, 409);
  assert.equal((await api.get("/export.json")).status, 409);
  assert.equal((await api.post(payload(saved))).status, 409);
  assert.deepEqual(readFileSync(f.ratings), original);
  assert.ok(!existsSync(join(f.base, "history")));
});

test("rejects malformed manifests and invalid requests without creating progress", async t => {
  const f = fixture(t);
  for (const change of [
    manifest => { manifest.version = 2; },
    manifest => { manifest.items.reverse(); },
    manifest => { manifest.items.pop(); },
    manifest => { manifest.items[0].key = ""; },
    manifest => { manifest.items[0].variant = "wide"; },
  ]) {
    const manifest = structuredClone(f.manifest);
    change(manifest);
    f.setManifest(manifest);
    await assert.rejects(f.start(), { status: 400 });
  }
  f.setManifest();
  const image = join(f.images, "t01.jpg");
  renameSync(image, `${image}.original`);
  symlinkSync(`${image}.original`, image);
  await assert.rejects(f.start(), { status: 403 });
  renameSync(`${image}.original`, image);

  const api = await f.start();
  const initial = await api.state();
  assert.equal((await api.post(payload(initial), { origin: "http://example.test" })).status, 403);
  for (const change of [
    { cursor: "t51" }, { ratings: { t01: "1" } }, { ratings: { p01: "A" } }, { version: 3 },
  ]) {
    assert.equal((await api.post(payload(initial, change))).status, 400);
  }
  assert.ok(!existsSync(f.ratings));
});
