import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import sharp from "sharp";
import { digest } from "../release";
import { freeze, near, refill, status, visualHash } from "./scheduler";
import { type Item, type Options, type Provider, type Search, type Source } from "./types";

const day = 86_400_000;
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "wallpaper-refill-"));
  t.after(() => {
    // This isolated fixture has no other clients. All promises have resolved.
    assert.ok(!existsSync(join(root, ".lock")));
    rmSync(root, { recursive: true });
  });
  let time = day;
  const advance = (ms: number) => { time += ms; };
  const options: Options = {
    root, history: { ids: [], hashes: [], visuals: [] }, sources: {},
    low: 32, high: 40, maxRequests: 100, delayMs: 3500,
    now: () => time, sleep: async (ms) => advance(ms),
  };
  return { root, options, advance };
}

function photo(id: string, width = 960, height = 640) {
  const data = createHash("shake256", { outputLength: 72 }).update(id).digest();
  return sharp(data, { raw: { width: 9, height: 8, channels: 1 } })
    .resize(width, height, { fit: "fill", kernel: "nearest" }).png().toBuffer();
}

function item(provider: Provider, id: string, q: Search): Item {
  return { ...q, provider, id, page: "https://example.org/" + id, url: "https://example.org/" + id + ".png" };
}

function supply(provider: Provider, onQuery?: (q: Search) => void): Source {
  let seq = 0;
  return {
    async search(q) {
      onQuery?.(q);
      const items = Array.from({ length: provider === "bing" ? 1 : 5 }, () =>
        item(provider, String(seq++), q));
      return { items };
    },
    async download(i) { return { bytes: await photo(provider + i.id) }; },
  };
}

test("low water is latched across budget interruptions and restart, then no requests", async (t) => {
  const { root, options } = fixture(t);
  options.low = 2;
  options.high = 4;
  options.maxRequests = 3;
  options.sources.pexels = supply("pexels");
  const one = await refill(options);
  assert.equal(one.added, 2);
  assert.equal(one.gap, 2);
  assert.equal(one.requests, 3);
  assert.ok(status(root).filling);
  const two = await refill(options);
  assert.equal(two.perProvider.pexels.searches, 1);
  assert.equal(two.available, 4);
  assert.equal(two.requests, 3);
  assert.equal((await refill(options)).requests, 0);
  assert.equal(freeze(root), undefined);
  const raw = join(root, "raw");
  const file = readdirSync(raw)[0];
  writeFileSync(join(raw, file), "corrupt");
  assert.equal(status(root).damaged, 1);
  assert.equal((await refill(options)).requests, 0);
});

test("per-source cooldowns survive offline restart, 429, busy and missing keys", async (t) => {
  const { options, root, advance } = fixture(t);
  options.sources = {
    bing: { ...supply("bing"), search: async () => { throw new Error("secret"); } },
    commons: { ...supply("commons"), search: async () => ({ error: "busy" }) },
    pixabay: { ...supply("pixabay"), search: async () => ({ error: "http-429", retryAfterMs: 180_000 }) },
  };
  const first = await refill(options);
  assert.equal(first.requests, 3);
  assert.equal(first.perProvider.pexels.skipped, "unconfigured");
  assert.deepEqual(first.rejected, { network: 1, busy: 1, "http-429": 1 });
  assert.ok(!readFileSync(join(root, "state.json"), "utf8").includes("secret"));
  assert.equal((await refill(options)).requests, 0);
  advance(60_000);
  options.sources.pexels = supply("pexels");
  options.maxPerProvider = { pexels: 2 };
  const second = await refill(options);
  assert.equal(second.perProvider.pixabay.requests, 0);
  assert.equal(second.perProvider.pexels.added, 1);
  assert.equal(second.perProvider.pexels.skipped, "limit");
  assert.equal(second.sources.commons.retryAt, day + 180_000);
  advance(120_000);
  options.sources = { pixabay: supply("pixabay") };
  options.maxRequests = 2;
  assert.equal((await refill(options)).added, 1);
});

test("Pixabay caches even empty pages for 24 hours, rotates 16 topics, refreshes expired pages", async (t) => {
  const { options, advance } = fixture(t);
  const queries: Search[] = [];
  const firstSearch = options.now!();
  options.sources.pixabay = { ...supply("pixabay"), async search(q) {
    queries.push(q);
    return { items: [] };
  } };
  await refill(options);
  assert.equal(queries.length, 48);
  assert.equal(new Set(queries.map((q) => q.topic)).size, 16);
  assert.equal(new Set(queries.map((q) => q.query)).size, 48);
  advance(day - (options.now!() - firstSearch) - 1);
  assert.equal((await refill(options)).requests, 0);
  advance(1);
  options.maxRequests = 1;
  assert.equal((await refill(options)).requests, 1);
  assert.deepEqual(queries[0], queries.at(-1));
});

test("historical IDs, identical and re-encoded bytes, dimensions and bad pixels", async (t) => {
  const { options } = fixture(t);
  const a = await photo("a"), b = await photo("b");
  const jpg = await sharp(b).jpeg().toBuffer();
  assert.ok(near(await visualHash(b), await visualHash(jpg)));
  options.history = { ids: ["pexels:0"], hashes: [digest(a)], visuals: [await visualHash(b)] };
  const bytes = [
    a, a, jpg, await photo("small", 959), await photo("short", 960, 639),
    Buffer.from("bad"), Buffer.from([255,216,255,0,0,0,0,0,0,0,255,217]),
    await sharp({ create: { width: 960, height: 640, channels: 3, background: "black" } }).png().toBuffer(),
    await photo("upscaled"), await photo("valid"),
  ];
  options.low = options.high = 1;
  options.sources.pexels = {
    async search(q) {
      const items = bytes.map((_, index) => item("pexels", String(index), q));
      items[8].width = 800;
      return { items };
    },
    async download(i) { return { bytes: bytes[Number(i.id)] }; },
  };
  const result = await refill(options);
  assert.equal(result.added, 1);
  assert.deepEqual(result.rejected, {
    "duplicate-id": 1, "duplicate-sha": 1, "duplicate-visual": 1,
    "too-small": 2, "invalid-format": 1, decode: 1, "invalid-pixels": 1, upscaled: 1,
  });
});

test("identical content offered by independent providers occupies one slot", async (t) => {
  const { options } = fixture(t);
  const bytes = await photo("same");
  for (const p of ["pixabay", "pexels"] as const) {
    options.sources[p] = { ...supply(p), download: async () => ({ bytes }) };
  }
  options.maxRequests = 4;
  const result = await refill(options);
  assert.equal(result.available, 1);
  assert.equal(result.rejected["duplicate-sha"], 1);
});

test("exclusive writer lock and successful resume after interrupted pacing", async (t) => {
  const { options, root, advance } = fixture(t);
  options.sources.pixabay = supply("pixabay");
  options.maxRequests = 2;
  options.sleep = async () => {
    await assert.rejects(refill(options), /locked/);
    assert.throws(() => freeze(root), /locked/);
    throw new Error("interrupted");
  };
  await assert.rejects(refill(options), /interrupted/);
  mkdirSync(join(root, ".lock"));
  writeFileSync(join(root, ".lock/99999999-interrupted"), "");
  options.sleep = async (ms) => advance(ms);
  const result = await refill(options);
  assert.equal(result.added, 2);
  assert.equal(result.perProvider.pixabay.searches, 0);
});

test("no single-source batch, recover from cached download failure", async (t) => {
  const { options, root, advance } = fixture(t);
  const source = supply("pexels");
  options.sources.pexels = { ...source, async download() { return { error: "timeout" }; } };
  assert.equal((await refill(options)).requests, 2);
  advance(60_000);
  options.sources.pexels = source;
  const result = await refill(options);
  assert.equal(result.available, 16);
  assert.equal(freeze(root), undefined);
  assert.equal((await refill(options)).requests, 0);
  options.sources.commons = supply("commons");
  assert.equal((await refill(options)).ready, true);
  assert.equal(freeze(root)?.photos.length, 32);
});

test("90 simulated days, twice-weekly 32-photo consumption with no stock keys, deterministic order and no reuse", async (t) => {
  const { root, options, advance } = fixture(t);
  const times: number[] = [];
  options.maxRequests = 80;
  options.maxPerProvider = { bing: 32, commons: 48 };
  options.sources = { bing: supply("bing"), commons: supply("commons") };
  const bing = options.sources.bing!;
  options.sources.bing = {
    search(q) { times.push(options.now!()); return bing.search(q); },
    download(i) { times.push(options.now!()); return bing.download(i); },
  };
  const frozen = new Set<string>();
  for (let i = 0; i < 90; i++) {
    if (i === 8 || i === 36) {
      const normal = options.sources.commons!;
      options.sources.commons = { ...normal, search: async () => ({ error: "http-429", retryAfterMs: 90_000 }) };
      const limited = await refill(options);
      assert.equal(limited.rejected["http-429"], 1);
      assert.equal(limited.ready, false);
      advance(90_000);
      options.sources.commons = normal;
    }
    const result = await refill(options);
    assert.equal(result.available, 40);
    if (i % 7 === 0 || i % 7 === 3) {
      const batch = freeze(root)!;
      assert.deepEqual(JSON.parse(readFileSync(join(root, "batches", batch.id + ".json"), "utf8")), batch);
      assert.equal(batch.photos.length, 32);
      assert.equal(batch.id, digest(Buffer.from(batch.photos.map((p) => p.sha256).join("\n"))));
      for (const p of batch.photos) {
        assert.ok(!frozen.has(p.sha256));
        frozen.add(p.sha256);
        assert.equal(digest(readFileSync(join(root, p.file))), p.sha256);
        assert.ok(batch.photos.filter((q) => q.provider === p.provider).length <= (p.provider === "commons" ? 20 : 16));
        assert.ok(batch.photos.filter((q) => q.topic === p.topic).length <= (p.topic === "unknown" ? 12 : 4));
      }
      assert.ok(new Set(batch.photos.map((p) => p.topic).filter((q) => q !== "unknown")).size >= 6);
      assert.equal(status(root).available, 8);
      assert.equal(freeze(root), undefined);
    } else if (i % 7 !== 1 && i % 7 !== 4) assert.equal(result.requests, 0);
    advance(day);
  }
  assert.equal(frozen.size, 26 * 32);
  assert.equal(status(root).batches.length, 26);
  assert.ok(times.length > 20 && times.slice(1).every((time, i) => time - times[i] >= 5250));
});

test("Bing and Commons suffice without stock keys even when Commons fills first", async (t) => {
  const { options, root } = fixture(t);
  options.sources.commons = supply("commons");
  options.high = 32;
  assert.equal((await refill(options)).available, 20);
  assert.equal(freeze(root), undefined);
  options.sources.bing = supply("bing");
  const result = await refill(options);
  assert.equal(result.ready, true);
  assert.equal(result.byTopic.unknown, 12);
  assert.equal(result.byProvider.commons, 20);
  assert.ok(Object.keys(result.byTopic).length >= 7);
  assert.equal(freeze(root)?.photos.length, 32);
});

test("expired undownloaded items can be rediscovered without losing the query cursor", async (t) => {
  const { options, advance } = fixture(t);
  const queries: Search[] = [];
  options.sources.pixabay = { ...supply("pixabay"), async search(q) {
    queries.push(q);
    return { items: [item("pixabay", "id", q)] };
  } };
  options.maxRequests = 1;
  assert.equal((await refill(options)).added, 0);
  advance(day);
  options.maxRequests = 2;
  const next = await refill(options);
  assert.equal(next.added, 1);
  assert.equal(queries.length, 2);
  assert.notEqual(queries[0].topic, queries[1].topic);
});

test("a damaged batch can fall below the diversity threshold despite 32 intact files", async (t) => {
  const { options, root } = fixture(t);
  options.sources = { bing: supply("bing"), commons: supply("commons") };
  await refill(options);
  const files = JSON.parse(readFileSync(join(root, "state.json"), "utf8")).photos as Array<{
    provider: string; file: string;
  }>;
  // Leave only 11 Bing frames and an excess of Commons frames.
  for (const p of files.filter((p) => p.provider === "bing").slice(11)) {
    writeFileSync(join(root, p.file), "corrupt");
  }
  const before = status(root);
  assert.ok(before.available >= 32);
  assert.ok(before.eligible < 32);
  assert.equal(freeze(root), undefined);
  const result = await refill(options);
  assert.ok(result.requests > 0);
  assert.ok(result.ready);
  assert.equal(freeze(root)?.photos.length, 32);
});

test("EXIF rotation is honored, undecodable or too narrow display frames are skipped", async (t) => {
  const { options, root } = fixture(t);
  const rotate = async (w: number, h: number) =>
    sharp(await photo("portrait", w, h)).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const correct = await rotate(640, 960);
  const bad = Buffer.concat([correct.subarray(0, Math.floor(correct.length / 2)), correct.subarray(-2)]);
  const frames = [await rotate(960, 640), bad, correct];
  options.low = options.high = 1;
  options.sources.commons = {
    async search(q) { return { items: frames.map((_, id) => item("commons", String(id), q)) }; },
    async download(i) { return { bytes: frames[Number(i.id)] }; },
  };
  const result = await refill(options);
  assert.equal(result.added, 1);
  assert.deepEqual(result.rejected, { "too-small": 1, decode: 1 });
  const [record] = JSON.parse(readFileSync(join(root, "state.json"), "utf8")).photos;
  assert.deepEqual([record.width, record.height], [960, 640]);
  assert.equal(record.sha256, digest(correct));
});

test("new title rules preserve the frozen batch and audit pending photos and cache before any download", async (t) => {
  const { options, root } = fixture(t);
  const commons = supply("commons");
  const scene = "Mountain Sunrise 2023-08-03 01.jpg";
  const duplicate = "mountain sunrise (1234567890).jpg";
  options.sources = {
    bing: supply("bing"),
    commons: { ...commons, async search(q) {
      const result = await commons.search(q);
      if ("items" in result && result.items[0].id === "0") result.items[0].title = scene;
      return result;
    } },
  };
  await refill(options);
  const frozen = freeze(root)!;
  assert.ok(frozen.photos.some((p) => p.title === scene));
  const record = join(root, "batches", frozen.id + ".json");
  const original = readFileSync(record);
  const file = join(root, "state.json");
  const previous: ReturnType<typeof import("./store").fresh> = JSON.parse(readFileSync(file, "utf8"));
  const [series, road] = previous.photos.slice(32).filter((p) => p.provider === "commons");
  series.title = duplicate;
  road.title = "Mountain Road.jpg";
  const pending = Object.values(previous.sources.commons.cache).flatMap((p) => p.items);
  pending[0].title = duplicate;
  pending[1].title = "Lake Trail Sign.jpg";
  writeFileSync(file, JSON.stringify(previous));
  const checked = status(root);
  assert.equal(checked.available, 6);
  assert.deepEqual(checked.excluded, [
    { sha256: series.sha256, reason: "duplicate-series" },
    { sha256: road.sha256, reason: "not-landscape" },
  ]);
  const downloaded: string[] = [];
  options.maxRequests = 2;
  options.sources = { commons: { ...commons, async download(i) {
    downloaded.push(i.id);
    return commons.download(i);
  } } };
  const update = await refill(options);
  assert.equal(update.added, 2);
  assert.deepEqual(update.rejected, { "duplicate-series": 1, "not-landscape": 1 });
  assert.ok(!downloaded.includes(pending[0].id) && !downloaded.includes(pending[1].id));
  for (const p of [series, road]) assert.equal(digest(readFileSync(join(root, p.file))), p.sha256);
  assert.deepEqual(readFileSync(record), original);
});

test("verify new series candidates again when another file is accepted", async (t) => {
  const { options } = fixture(t);
  options.low = options.high = 2;
  options.sources.commons = {
    async search(q) {
      const titles = ["Mountain Sunrise 01.jpg", "Mountain Sunrise 02.jpg", "Lake Trail Sign.jpg", "Autumn Valley.jpg"];
      return { items: titles.map((title, i) => ({ ...item("commons", String(i), q), title })) };
    },
    download: supply("commons").download,
  };
  const result = await refill(options);
  assert.equal(result.requests, 3);
  assert.equal(result.added, 2);
  assert.deepEqual(result.rejected, { "duplicate-series": 1, "not-landscape": 1 });
});

test("Commons resumes per query after restart, respects cache and request limits, wraps after 8 pages", async (t) => {
  const { options, root, advance } = fixture(t);
  options.maxRequests = 48;
  const file = join(root, "state.json");
  await refill({ ...options, maxRequests: 0 });
  const legacy = JSON.parse(readFileSync(file, "utf8"));
  delete legacy.commonsPages;
  writeFileSync(file, JSON.stringify(legacy));
  const calls: Array<{ query: string; start?: string }> = [];
  let cycle = 0;
  options.sources.commons = {
    async search(q, start) {
      calls.push({ query: q.query, start });
      const nextStart = q.query.charAt(0).toUpperCase() + q.query.slice(1) + " Z" + cycle + ".jpg";
      return { items: [], nextStart };
    },
    download: async () => { throw Error("unexpected download"); },
  };
  for (cycle = 1; cycle <= 9; cycle++) {
    calls.length = 0;
    assert.equal((await refill(options)).requests, 48);
    assert.equal((await refill(options)).requests, 0);
    assert.equal(new Set(calls.map(c => c.query)).size, 48);
    for (const { query, start } of calls) {
      const expected = query.charAt(0).toUpperCase() + query.slice(1) + " Z" + (cycle - 1) + ".jpg";
      assert.equal(start, cycle === 1 || cycle === 9 ? undefined : expected);
    }
    advance(day);
  }
});

test("Commons cannot move past failed requests, leak rogue tokens or redownload an inclusive boundary", async (t) => {
  const { options, root, advance } = fixture(t);
  const calls: Array<string | undefined> = [];
  const file = join(root, "state.json");
  const query = "glacier ice";
  const bound = "Glacier ice sunset.jpg";
  options.sources.commons = {
    async search(q, start) {
      if (q.query !== query) return { items: [], nextStart: "https://invalid.example/?secret" };
      calls.push(start);
      if (calls.length === 2) return { error: "busy" };
      return { items: [item("commons", "repeat", q)], nextStart: bound };
    },
    download: supply("commons").download,
  };
  const first = await refill(options);
  assert.equal(first.requests, 49);
  assert.equal(first.added, 1);
  assert.equal(readFileSync(file, "utf8").includes("secret"), false);
  advance(day);
  assert.equal((await refill(options)).requests, 1);
  assert.equal((await refill(options)).requests, 0);
  advance(60_000);
  const resumed = await refill(options);
  assert.equal(resumed.perProvider.commons.downloads, 0);
  assert.equal(resumed.rejected["duplicate-id"], 1);
  advance(day);
  await refill(options);
  assert.deepEqual(calls, [undefined, bound, bound, undefined]);
});
