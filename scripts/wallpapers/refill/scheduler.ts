import { join } from "node:path";
import { setTimeout as sleepMs } from "node:timers/promises";
import sharp from "sharp";
import { digest, imageFormat } from "../release";
import { commonsStart, landscapeEligible, seriesKey } from "./sources";
import { batchId, counters, lock, read as readStore, save } from "./store";
import { providers, type Batch, type Item, type Options, type Photo, type Provider, type Search, type Source } from "./types";

// EXIF-oriented, normalized horizontal difference hash. The tiny grayscale
// projection is only used for comparison. Raw candidates stay byte-identical.
export async function visualHash(bytes: Buffer): Promise<string> {
  const pixels = await sharp(bytes, { limitInputPixels: 24_000_000 })
    .rotate().removeAlpha().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = 0n;
  for (let i = 0; i < pixels.length; i++) {
    if (i % 9) bits = (bits << 1n) | BigInt(pixels[i] > pixels[i - 1]);
  }
  return bits.toString(16).padStart(16, "0");
}

export function near(a: string, b: string) {
  let changes = BigInt("0x" + a) ^ BigInt("0x" + b);
  for (let i = 0; i < 5 && changes; i++) changes &= changes - 1n;
  return changes === 0n;
}

const day = 86_400_000;
const topics = [
  ["mountain", "mountain ranges", "mountain peaks", "mountain panorama"],
  ["forest", "forest mist", "forest trail", "forest sunlight"],
  ["desert", "desert sand dunes", "sandstone arches", "desert landscape"],
  ["coast", "coast cliffs", "beach aerial", "waves rocky shore"],
  ["waterfall", "waterfall landscape", "waterfall rocks", "waterfall gorge"],
  ["glacier", "glacier ice", "glacier mountains", "iceberg landscape"],
  ["meadow", "meadow flowers", "meadow landscape", "grassland hills"],
  ["night", "milky way landscape", "aurora borealis", "stars landscape"],
  ["lake", "lake reflections", "lake alpine", "lake sunrise"],
  ["canyon", "canyon landscape", "canyon light", "canyon river"],
  ["island", "island aerial", "island landscape", "island lagoon"],
  ["river", "river bends", "river landscape", "river delta"],
  ["cloud", "cloud mountain", "cloud inversion", "cloud seascape"],
  ["volcano", "volcano landscape", "volcano crater", "volcano sunset"],
  ["field", "field wheat", "field lavender", "field terraces"],
  ["valley", "valley fog", "valley hills", "valley autumn"],
];

const searches: Search[] = [1, 2, 3].flatMap((n) => topics.map(([topic, ...variants]) =>
  ({ topic, query: variants[n - 1] })));

function counts(items: Photo[], field: "provider" | "topic") {
  const result: Record<string, number> = {};
  for (const item of items) result[item[field]] = (result[item[field]] || 0) + 1;
  return result;
}

// Apply the same constraints while collecting and freezing. Reserve one slot
// for each missing known topic so an unknown or popular theme cannot block it.
function fits(batch: Photo[], provider: Provider, topic: string) {
  // Commons must be able to complement 12 unknown Bing frames without API keys.
  if (batch.filter((p) => p.provider === provider).length >= (provider === "commons" ? 20 : 16)) return false;
  const frequencies = counts(batch, "topic");
  if (frequencies[topic] >= (topic === "unknown" ? 12 : 4)) return false;
  const known = new Set([...Object.keys(frequencies), topic]);
  known.delete("unknown");
  const knownPhotos = batch.length - (frequencies.unknown || 0) + Number(topic !== "unknown");
  return known.size >= 6 || knownPhotos - known.size <= 14;
}

function plan(queue: Photo[]) {
  let partial: Photo[] = [];
  let first: Photo[] | undefined;
  for (const photo of queue) {
    if (!fits(partial, photo.provider, photo.topic)) continue;
    partial.push(photo);
    if (partial.length === 32) {
      first ??= partial;
      partial = [];
    }
  }
  // A damaged file can leave enough raw frames, yet the source or topic
  // caps can prevent a batch. Keep collecting those missing slots.
  return { first, partial, eligible: first ? queue.length : partial.length };
}

function exclusion(item: Item | Photo, series: Set<string>) {
  if (!landscapeEligible(item)) return "not-landscape";
  const key = seriesKey(item);
  if (key && series.has(key)) return "duplicate-series";
}

// Re-evaluate old queues with the current title policy. Frozen batches take
// precedence and stay byte-identical. Keep every original for local audit.
function read(root: string) {
  const inventory = readStore(root);
  const series = new Set<string>();
  const excluded: Array<{ sha256: string; reason: string }> = [];
  for (const photo of inventory.state.photos) {
    const key = seriesKey(photo);
    if (key && inventory.used.has(photo.sha256)) series.add(key);
  }
  inventory.queue = inventory.queue.filter((photo) => {
    const reason = exclusion(photo, series);
    if (reason) {
      excluded.push({ sha256: photo.sha256, reason });
      return false;
    }
    const key = seriesKey(photo);
    if (key) series.add(key);
    return true;
  });
  return { ...inventory, series, excluded };
}

function describe({ state, queue, damaged, batches, excluded }: ReturnType<typeof read>) {
  const sources = Object.fromEntries(providers.map((p) => {
    const { cache, ...stats } = state.sources[p];
    return [p, { ...stats, cachedItems: Object.values(cache).reduce((sum, c) => sum + c.items.length, 0) }];
  }));
  const { first, eligible } = plan(queue);
  return {
    available: queue.length, eligible, damaged, excluded, ready: !!first, batches, sources,
    byProvider: counts(queue, "provider"), byTopic: counts(queue, "topic"), filling: state.filling,
  };
}

export function status(root: string) {
  return describe(read(root));
}

export function freeze(root: string): Batch | undefined {
  const release = lock(root);
  try {
    const photos = plan(read(root).queue).first;
    if (!photos) return;
    const batch = { id: batchId(photos), photos };
    save(join(root, "batches", batch.id + ".json"), batch);
    return batch;
  } finally {
    release();
  }
}

async function inspect(bytes: Buffer, item: Item, hashes: Set<string>, visuals: string[]) {
  if (bytes.length > 6_000_000) return "too-large";
  const format = imageFormat(bytes);
  if (!format) return "invalid-format";
  const sha256 = digest(bytes);
  if (hashes.has(sha256)) return "duplicate-sha";
  try {
    const image = sharp(bytes, { limitInputPixels: 24_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if ((meta.pages ?? 1) !== 1) return "animated";
    const { width, height } = meta.autoOrient;
    if (width < 960 || height < 640) return "too-small";
    if ((item.width !== undefined && width > item.width) ||
        (item.height !== undefined && height > item.height)) return "upscaled";
    // Decode the whole frame. A thumbnail alone can miss truncated scanlines.
    const stats = await image.stats();
    if (!stats.isOpaque || stats.channels.every((c) => c.stdev < 3)) return "invalid-pixels";
    const visual = await visualHash(bytes);
    if (visuals.some((h) => near(h, visual))) return "duplicate-visual";
    const { url, ...source } = item;
    if (!url) return "invalid-url";
    return { ...source, file: "raw/" + sha256 + "." + format, sha256, width, height, visual };
  } catch {
    return "decode";
  }
}

type State = ReturnType<typeof read>["state"];
type Feed = State["sources"][Provider];
type Action = { search: Search } | { item: Item };

function next(feed: Feed, provider: Provider, partial: Photo[]): Action | undefined {
  if (provider === "bing") {
    if (!fits(partial, provider, "unknown")) return;
    const item = feed.cache.random?.items[0];
    return item ? { item } : { search: { topic: "unknown", query: "random" } };
  }

  // Alternate among cached topics; prefer fresh queries to the third and
  // fourth frame of a series. Revisit the reserve after a full topic rotation.
  const frequency = counts(partial, "topic");
  const candidates = Object.values(feed.cache).map((c) => c.items[0])
    .filter((i) => i && fits(partial, provider, i.topic))
    .sort((a, b) => (frequency[a.topic] || 0) - (frequency[b.topic] || 0));
  const item = candidates[0];
  if (item && ((frequency[item.topic] || 0) < 2 || Object.keys(feed.cache).length >= topics.length)) {
    return { item };
  }
  for (let offset = 0; offset < searches.length; offset++) {
    const search = searches[(feed.cursor + offset) % searches.length];
    if (!feed.cache[search.query] && (frequency[search.topic] || 0) < 2 && fits(partial, provider, search.topic)) {
      return { search };
    }
  }
  if (item) return { item };
}

// Keep successful downloads and definitive rejections, but allow pending
// items whose temporary URLs have expired to be rediscovered on later pages.
function pageIndex(state: State, history: string[], now: number) {
  const previous = new Set(history);
  const seen = new Set(state.seen);
  for (const provider of providers) {
    const feed = state.sources[provider];
    for (const [key, cache] of Object.entries(feed.cache)) {
      if (cache.expires <= now) {
        for (const item of cache.items) seen.delete(provider + ":" + item.id);
        delete feed.cache[key];
      } else {
        cache.items = cache.items.filter((item) => !previous.has(provider + ":" + item.id));
      }
    }
  }
  state.seen = [...seen];
  for (const id of history) seen.add(id);
  return seen;
}

const pageLimit = 8;

function commonsCursors(state: State) {
  const pages: State["commonsPages"] = {};
  for (const { query } of searches) {
    const value = state.commonsPages[query];
    const start = commonsStart(query, value?.start);
    if (start && Number.isInteger(value.page) && value.page >= 2 && value.page <= pageLimit) {
      pages[query] = { start, page: value.page };
    }
  }
  return pages;
}

async function request(source: Source, action: Action, start?: string) {
  try {
    if ("search" in action) return await source.search(action.search, start);
    return await source.download(action.item);
  } catch {
    // Fetch exceptions can include private query parameters.
    return { error: "network", retryAfterMs: undefined };
  }
}

function count(tally: Record<string, number>, reason: string) {
  tally[reason] = (tally[reason] || 0) + 1;
}

export async function refill(options: Options) {
  const { root, sources, history, low, high, delayMs, maxRequests, maxPerProvider,
    now = Date.now, sleep = sleepMs } = options;
  if (![low, high, delayMs, maxRequests, ...Object.values(maxPerProvider || {})]
    .every((n) => Number.isSafeInteger(n) && n >= 0) || low > high) throw new Error("Invalid refill limits");

  const release = lock(root);
  try {
    const inventory = read(root);
    const { state, path, queue } = inventory;
    state.commonsPages = commonsCursors(state);
    const seen = pageIndex(state, history.ids, now());
    const hashes = new Set([...history.hashes, ...state.photos.map((p) => p.sha256)]);
    const visuals = [...history.visuals, ...state.photos.map((p) => p.visual)];
    const perProvider = Object.fromEntries(providers.map((p) => [p, {
      ...counters(), requests: 0, skipped: !sources[p] ? "unconfigured" : "",
    }])) as Record<Provider, ReturnType<typeof counters> & { requests: number; skipped: string }>;
    let requests = 0, added = 0;
    const rejected: Record<string, number> = {};
    function pruneSeries() {
      const feed = state.sources.commons;
      for (const page of Object.values(feed.cache)) {
        page.items = page.items.filter((item) => {
          const reason = exclusion(item, inventory.series);
          if (!reason) return true;
          for (const tally of [feed.rejected, perProvider.commons.rejected, rejected]) count(tally, reason);
          return false;
        });
      }
    }
    pruneSeries();
    let planned = plan(queue);
    state.filling = planned.eligible < high && (planned.eligible < low || state.filling);
    save(path, state);

    while (state.filling && requests < maxRequests) {
      const { partial } = planned;
      const start = now();
      let choice: { provider: Provider; action: Action; due: number } | undefined;
      for (let i = 0; i < providers.length; i++) {
        const provider = providers[(state.turn + i) % providers.length];
        const feed = state.sources[provider], stats = perProvider[provider];
        if (stats.skipped) continue;
        if (feed.retryAt > now()) { stats.skipped = "backoff"; continue; }
        if (stats.requests >= (maxPerProvider?.[provider] ?? maxRequests)) {
          stats.skipped = "limit";
          continue;
        }
        const action = next(feed, provider, partial);
        if (!action) continue;
        const due = Math.max(start, feed.nextAt);
        if (!choice || due < choice.due) choice = { provider, action, due };
      }
      if (!choice) break;
      const { provider, action, due } = choice;
      const feed = state.sources[provider], stats = perProvider[provider], source = sources[provider]!;
      const wait = due - now();
      if (wait > 0) await sleep(wait);
      state.turn = (providers.indexOf(provider) + 1) % providers.length;
      const gap = Math.max(delayMs, provider === "bing" ? 5250 : 3500);
      feed.nextAt = now() + gap;
      requests++;
      stats.requests++;
      const op = "search" in action ? "searches" : "downloads";
      stats[op]++;
      feed[op]++;
      // Persist pacing before attempting I/O, including interrupted calls.
      save(path, state);
      const reject = (reason: string) => {
        for (const tally of [stats.rejected, feed.rejected, rejected]) count(tally, reason);
      };
      const boundary = provider === "commons" && "search" in action
        ? state.commonsPages[action.search.query] : undefined;
      const result = await request(source, action, boundary?.start);
      feed.nextAt = now() + gap;
      if ("error" in result) {
        reject(result.error);
        if ("item" in action && ["http-404", "http-410", "invalid-url", "too-large"].includes(result.error)
            && !result.retryAfterMs) {
          feed.cache[action.item.query].items.shift();
        } else {
          feed.failures++;
          feed.lastError = result.error;
          const exponential = Math.min(day, 60_000 * 2 ** Math.min(11, feed.failures - 1));
          feed.retryAt = now() + Math.max(exponential, result.retryAfterMs || 0);
          stats.skipped = "backoff";
        }
      } else {
        if ("search" in action && "items" in result) {
          const search = action.search;
          if (provider !== "bing") feed.cursor = (searches.indexOf(search) + 1) % searches.length;
          const items: Item[] = [];
          for (const item of result.items) {
            stats.pages++; feed.pages++;
            const id = provider + ":" + item.id;
            if (seen.has(id)) { reject("duplicate-id"); continue; }
            seen.add(id);
            state.seen.push(id);
            items.push({ ...item, provider, ...search });
            stats.unique++; feed.unique++;
          }
          feed.cache[search.query] = { expires: now() + day, items };
          if (provider === "commons") {
            const start = commonsStart(search.query, result.nextStart, boundary?.start);
            const page = (boundary?.page ?? 1) + 1;
            if (start && page <= pageLimit) state.commonsPages[search.query] = { start, page };
            else delete state.commonsPages[search.query];
            pruneSeries();
          }
        } else if ("item" in action && "bytes" in result) {
          const photo = await inspect(result.bytes, action.item, hashes, visuals);
          feed.cache[action.item.query].items.shift();
          if (typeof photo === "string") reject(photo);
          else {
            save(join(root, photo.file), result.bytes);
            queue.push(photo);
            planned = plan(queue);
            state.photos.push(photo);
            hashes.add(photo.sha256);
            visuals.push(photo.visual);
            const key = seriesKey(photo);
            if (key) {
              inventory.series.add(key);
              pruneSeries();
            }
            added++; feed.added++; stats.added++;
          }
        }
        feed.failures = feed.retryAt = 0;
        feed.lastError = "";
      }
      state.filling = planned.eligible < high;
      save(path, state);
    }
    return { ...describe(inventory), requests, added, rejected, perProvider,
      gap: state.filling ? high - planned.eligible : 0 };
  } finally {
    release();
  }
}
