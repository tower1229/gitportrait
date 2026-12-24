/* global fetch, structuredClone */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, readdirSync,
  renameSync, symlinkSync, writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readRound2State, startRound2Server } from "./server.mjs";

const idsFor = (prefix, count) => Array.from({ length: count }, (_, index) =>
  `${prefix}${String(index + 1).padStart(2, "0")}`);
const singles = idsFor("s", 42);
const pairs = idsFor("c", 9);
const ids = [...singles, ...pairs];
const singleRatings = Object.fromEntries(singles.map(id => [id, "A"]));

function imageBytes(label) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xfe]), Buffer.from(label), Buffer.from([0xff, 0xd9])]);
}

function fixture(t) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), "taste-round2-"));
  const root = tmp.path;
  const taste = join(root, ".wallpaper-refill/qa/taste");
  const base = join(taste, "round2");
  const assets = join(root, "scripts/wallpapers/taste");
  const images = join(base, "images");
  const sourceImages = join(taste, "images");
  const mapping = join(base, "private.json");
  const ratings = join(base, "ratings.json");
  const previousRatings = join(taste, "ratings.json");
  const servers = new Set();
  t.after(async () => {
    for (const server of servers) {
      await new Promise(resolve => server.close(resolve));
    }
    tmp.remove();
  });

  mkdirSync(images, { recursive: true });
  mkdirSync(sourceImages);
  mkdirSync(join(assets, "round2"), { recursive: true });
  writeFileSync(previousRatings, "first round rating evidence\n");
  writeFileSync(join(assets, "style.css"), "base stylesheet");
  for (const name of ["index.html", "style.css", "app.js"]) {
    writeFileSync(join(assets, "round2", name), name);
  }
  for (const id of singles) writeFileSync(join(images, `${id}.jpg`), imageBytes(id));
  const sourceIds = idsFor("p", pairs.length * 2);
  for (const id of sourceIds) writeFileSync(join(sourceImages, `${id}.jpg`), imageBytes(id));
  const manifest = {
    version: 2,
    items: singles.map((id, index) => ({
      id, key: `A-1-${id.slice(1)}`, pool: index < 30 ? "active" : "explore", variant: "original",
    })),
    pairs: pairs.map((id, index) => ({
      id, key: `B-2-${id.slice(1)}`, left: sourceIds[index * 2 + 1], right: sourceIds[index * 2],
    })),
    internal: "private data",
  };
  const setManifest = (value = manifest) => writeFileSync(mapping, JSON.stringify(value));
  setManifest();

  async function start(demo = false) {
    const server = await startRound2Server({ root, demo, port: 0 });
    servers.add(server);
    const { address, port } = server.address();
    assert.equal(address, "127.0.0.1");
    const origin = `http://${address}:${port}`;
    const get = (path = "/state") => fetch(origin + path);
    const post = (input, headers = {}) => fetch(origin + "/state", {
      method: "POST",
      headers: { "content-type": "application/json", origin, ...headers },
      body: typeof input === "string" ? input : JSON.stringify(input),
    });
    return {
      origin, get, post,
      state: async (path) => (await get(path)).json(),
      close: async () => {
        await new Promise(resolve => server.close(resolve));
        servers.delete(server);
      },
    };
  }
  return { start, root, base, ratings, images, sourceImages, assets, previousRatings, manifest, setManifest };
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

test("GET and offline reads use an identical anonymous fingerprint and create no progress", async t => {
  const f = fixture(t);
  const api = await f.start();
  const initial = await api.state();
  const digest = bytes => createHash("sha256").update(bytes).digest("hex");
  const itemBinding = f.manifest.items.map(({ id, key, pool, variant }) =>
    [id, key, pool, variant, digest(imageBytes(id))]);
  const pairBinding = f.manifest.pairs.map(({ id, key, left, right }) =>
    [id, key, left, digest(imageBytes(left)), right, digest(imageBytes(right))]);
  assert.deepEqual(initial, {
    version: 2, dataset: digest(JSON.stringify([2, itemBinding, pairBinding])),
    revision: 0, ids, ratings: {}, cursor: "s01", updatedAt: null,
  });
  const exportResponse = await api.get("/export.json");
  assert.equal(exportResponse.headers.get("content-disposition"), 'attachment; filename="ratings.json"');
  assert.deepEqual(await exportResponse.json(), initial);
  assert.deepEqual(readRound2State(f.root), initial);
  assert.deepEqual(readRound2State(f.root, true), initial);
  const demo = await f.start(true);
  assert.deepEqual(await demo.state(), initial);
  assert.deepEqual(readdirSync(f.base).sort(), ["images", "private.json"]);
});

test("all public images and fixed assets resolve through aliases only", async t => {
  const f = fixture(t);
  const api = await f.start();
  for (const [path, contents] of [
    ["/", "index.html"], ["/index.html", "index.html"], ["/app.js", "app.js"],
    ["/style.css", "style.css"], ["/base.css", "base stylesheet"],
  ]) {
    const response = await api.get(path);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), contents);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  }
  const images = [
    ...singles.map(id => [id, id]),
    ...f.manifest.pairs.flatMap(({ id, left, right }) => [[`${id}-L`, left], [`${id}-R`, right]]),
  ];
  for (const [alias, source] of images) {
    const response = await api.get(`/images/${alias}.jpg`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("content-disposition"), null);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), imageBytes(source));
  }
  for (const path of ["/images/p01.jpg", "/images/s43.jpg", "/images/c09.jpg", "/images/c10-L.jpg",
    "/images/c01-l.jpg", "/private.json", "/ratings.json", "/history/ratings.json", "/server.mjs",
    "/round2/style.css", "/images/../private.json", "/%2e%2e/private.json", "//state", "/state?extra"]) {
    assert.equal(await rawStatus(api.origin, path), 404, path);
  }
});

test("jump, rate both stages, change ratings, handle competing saves and keep histories isolated", async t => {
  const f = fixture(t);
  const api = await f.start();
  const initial = await api.state();
  const moved = await (await api.post(payload(initial, { cursor: "s42" }))).json();
  assert.equal(moved.revision, 1);
  assert.equal(moved.cursor, "s42");
  const results = await Promise.all(["L", "R"].map(grade =>
    api.post(payload(moved, { cursor: "c09", ratings: { ...singleRatings, s42: "C", c09: grade } }))));
  assert.deepEqual(results.map(response => response.status).sort(), [200, 409]);
  const winner = await results.find(response => response.ok).json();
  assert.equal(winner.revision, 2);
  assert.equal(new Date(winner.updatedAt).toISOString(), winner.updatedAt);
  assert.ok(["L", "R"].includes(winner.ratings.c09));
  const history = join(f.base, "history");
  const backups = readdirSync(history);
  assert.equal(backups.length, 1);
  assert.match(backups[0], /^ratings-1-/);
  assert.deepEqual(JSON.parse(readFileSync(join(history, backups[0]))), moved);

  await api.close();
  const restarted = await f.start();
  assert.deepEqual(await restarted.state(), winner);
  const full = { ...singleRatings, ...Object.fromEntries(pairs.map(id => [id, "T"])) };
  const saved = await (await restarted.post(payload(winner, { cursor: "s02", ratings: full }))).json();
  assert.equal(saved.revision, 3);
  assert.equal(saved.cursor, "s02");
  assert.deepEqual(saved.ratings, full);
  assert.deepEqual(await restarted.state("/export.json"), saved);
  assert.deepEqual(readRound2State(f.root), saved);
  assert.equal(readFileSync(f.previousRatings, "utf8"), "first round rating evidence\n");

  const demo = await f.start(true);
  assert.deepEqual(await demo.state(), initial);
  const demoFirst = await (await demo.post(payload(initial, { ratings: { s01: "B" } }))).json();
  const demoNext = await (await demo.post(payload(demoFirst, {
    cursor: "c01", ratings: { ...singleRatings, s01: "C", c01: "R" },
  }))).json();
  assert.deepEqual(readRound2State(f.root, true), demoNext);
  const demoHistory = join(f.base, "demo", "history");
  assert.deepEqual(JSON.parse(readFileSync(join(demoHistory, readdirSync(demoHistory)[0]))), demoFirst);
  assert.equal(readdirSync(history).length, 2);
  assert.deepEqual(await restarted.state(), saved);
});

test("incorrect host, origin, payload and grades fail without modifying progress", async t => {
  const f = fixture(t);
  const api = await f.start();
  const initial = await api.state();
  const link = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  assert.equal(await rawStatus(api.origin, "/", link), 200);
  assert.equal(await rawStatus(api.origin, "/state", link), 403);
  assert.equal(await rawStatus(api.origin, "/export.json", link), 403);
  assert.equal(await rawStatus(api.origin, "/state", { host: "localhost" }), 403);
  assert.equal((await api.post(payload(initial), { origin: "null" })).status, 403);
  assert.equal((await api.post(payload(initial), { "content-type": "text/plain" })).status, 415);
  assert.equal((await api.post("x".repeat(9000))).status, 413);
  assert.equal((await api.post("{")).status, 400);
  assert.equal((await api.post(payload(initial, { dataset: "another dataset" }))).status, 409);
  assert.ok(!existsSync(f.ratings));

  const saved = await (await api.post(payload(initial, { ratings: { ...singleRatings, s01: "C", c01: "L" } }))).json();
  for (const change of [
    { ratings: {} }, { ratings: { s01: "C" } }, { ratings: [] },
    { ratings: { ...saved.ratings, s02: "L" } }, { ratings: { ...saved.ratings, c02: "A" } },
    { ratings: { ...saved.ratings, p01: "A" } }, { cursor: "c10" }, { cursor: null },
    { revision: "1" }, { revision: 1.5 }, { version: 2 },
  ]) {
    assert.equal((await api.post(payload(saved, change))).status, 400);
  }
  assert.deepEqual(JSON.parse(readFileSync(f.ratings)), saved);
  assert.ok(!existsSync(join(f.base, "history")));
});

test("comparison navigation and ratings require all 42 single ratings on save and restore", async t => {
  const f = fixture(t);
  const api = await f.start();
  const { s42, ...partial } = singleRatings;
  const almost = await (await api.post(payload(await api.state(), { cursor: "s42", ratings: partial }))).json();
  for (const change of [
    { cursor: "c01" },
    { ratings: { ...partial, c01: "L" } },
  ]) {
    assert.equal((await api.post(payload(almost, change))).status, 400);
    assert.deepEqual(await api.state(), almost);
    writeFileSync(f.ratings, JSON.stringify({ ...almost, ...change }));
    assert.equal((await api.get()).status, 409);
    assert.throws(() => readRound2State(f.root), { status: 409 });
    writeFileSync(f.ratings, JSON.stringify(almost));
  }
  const firstPair = await (await api.post(payload(almost, { cursor: "c01", ratings: { ...partial, s42 } }))).json();
  assert.equal(firstPair.revision, 2);
  assert.equal(firstPair.cursor, "c01");
  assert.deepEqual(readRound2State(f.root), firstPair);
});

test("fingerprint changes block existing progress without overwriting it", async t => {
  const f = fixture(t);
  const api = await f.start();
  const saved = await (await api.post(payload(await api.state(), { ratings: { s01: "C" } }))).json();
  const extras = structuredClone(f.manifest);
  extras.internal = "changed note";
  extras.items[0].privateComment = "ignored by the fingerprint";
  f.setManifest(extras);
  assert.deepEqual(await api.state(), saved);

  for (const change of [
    manifest => { manifest.items[0].key = "A-2-01"; },
    manifest => { manifest.items[0].pool = "explore"; },
    manifest => { [manifest.items[0].key, manifest.items[1].key] = [manifest.items[1].key, manifest.items[0].key]; },
    manifest => { const pair = manifest.pairs[0]; [pair.left, pair.right] = [pair.right, pair.left]; },
  ]) {
    const manifest = structuredClone(f.manifest);
    change(manifest);
    f.setManifest(manifest);
    assert.equal((await api.get()).status, 409);
    assert.equal((await api.post(payload(saved))).status, 409);
    assert.throws(() => readRound2State(f.root), { status: 409 });
  }
  f.setManifest();
  for (const [folder, source, alias] of [
    [f.images, "s01", "s01"], [f.sourceImages, f.manifest.pairs[0].left, "c01-L"],
  ]) {
    const path = join(folder, `${source}.jpg`);
    writeFileSync(path, imageBytes("changed"));
    assert.equal((await api.get(`/images/${alias}.jpg`)).status, 409);
    assert.equal((await api.get("/export.json")).status, 409);
    assert.equal((await api.post(payload(saved))).status, 409);
    const restart = await f.start();
    assert.equal((await restart.get()).status, 409);
    await restart.close();
    writeFileSync(path, imageBytes(source));
  }
  assert.deepEqual(JSON.parse(readFileSync(f.ratings)), saved);
});

test("invalid manifests, absent files and non-JPEG bytes prevent startup", async t => {
  const f = fixture(t);
  for (const change of [
    manifest => { manifest.items.reverse(); },
    manifest => { manifest.items[0].variant = "strict"; },
    manifest => { manifest.items[0].pool = "other"; },
    manifest => { manifest.items[0].key = manifest.items[1].key; },
    manifest => { manifest.pairs[0].left = "p61"; },
    manifest => { manifest.pairs[0].left = manifest.pairs[0].right; },
    manifest => { manifest.pairs[1].left = manifest.pairs[0].right; },
    manifest => { manifest.pairs.pop(); },
  ]) {
    const manifest = structuredClone(f.manifest);
    change(manifest);
    f.setManifest(manifest);
    await assert.rejects(f.start(), { status: 400 });
  }
  f.setManifest();
  const source = join(f.sourceImages, `${f.manifest.pairs[0].right}.jpg`);
  renameSync(source, `${source}.missing`);
  await assert.rejects(f.start(), { code: "ENOENT" });
  writeFileSync(source, "invalid image bytes");
  await assert.rejects(f.start(), { status: 400 });
  assert.ok(!existsSync(f.ratings));
});

test("unsafe assets, source directories, progress and backup locations are refused", async t => {
  const f = fixture(t);
  const api = await f.start();
  const saved = await (await api.post(payload(await api.state(), { ratings: { ...singleRatings, c02: "R" } }))).json();
  for (const invalid of ["{", JSON.stringify({ ...saved, version: 1 }),
    JSON.stringify({ ...saved, ids: [...ids].reverse() })]) {
    writeFileSync(f.ratings, invalid);
    assert.equal((await api.get()).status, 409);
    assert.equal((await api.post(payload(saved))).status, 409);
    assert.equal(readFileSync(f.ratings, "utf8"), invalid);
  }
  writeFileSync(f.ratings, JSON.stringify(saved));
  symlinkSync(f.assets, join(f.base, "history"));
  assert.equal((await api.post(payload(saved))).status, 403);
  assert.deepEqual(await api.state(), saved);
  renameSync(f.ratings, `${f.ratings}.original`);
  symlinkSync(f.previousRatings, f.ratings);
  assert.equal((await api.get()).status, 403);
  assert.equal((await api.post(payload(saved))).status, 403);
  const asset = join(f.assets, "style.css");
  renameSync(asset, `${asset}.original`);
  symlinkSync(f.previousRatings, asset);
  assert.equal((await api.get("/base.css")).status, 403);
  renameSync(f.sourceImages, `${f.sourceImages}.original`);
  symlinkSync(`${f.sourceImages}.original`, f.sourceImages);
  assert.equal((await api.get("/images/c01-L.jpg")).status, 403);
  await assert.rejects(f.start(), { status: 403 });
  assert.equal(readFileSync(f.previousRatings, "utf8"), "first round rating evidence\n");
});
