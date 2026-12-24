import type { Item, Problem, Provider, Search, Sources } from "./types";

interface SourceConfig {
  id: string;
  url: string;
  enabled: boolean;
  config?: {
    orientation?: string;
    image_type?: string;
    category?: string;
    min_width?: number;
    min_height?: number;
    per_page?: number;
    safesearch?: boolean;
    order?: string;
    exclude_keywords?: string[];
  };
}

const IMAGE_SOURCES: readonly SourceConfig[] = [
  {
    id: "bimg-cc",
    url: "https://api.bimg.cc/random?w=1920&h=1080&mkt=zh-CN",
    enabled: true,
  },
  {
    id: "pexels-nature",
    url: "https://api.pexels.com/v1/curated",
    enabled: true,
    config: {
      orientation: "portrait",
      per_page: 25,
      exclude_keywords: ["person", "people", "human", "face", "portrait"],
    },
  },
  {
    id: "pixabay-nature",
    url: "https://pixabay.com/api/",
    enabled: true,
    config: {
      orientation: "portrait",
      image_type: "photo",
      category: "nature",
      min_width: 1080,
      min_height: 1920,
      per_page: 20,
      safesearch: true,
      order: "popular",
      exclude_keywords: [
        "person",
        "people",
        "human",
        "face",
        "portrait",
        "man",
        "woman",
        "child",
        "family",
        "business",
        "fashion",
        "sport",
      ],
    },
  },
];

const DEFAULT_EXCLUDE_KEYWORDS = [
  "person",
  "people",
  "human",
  "face",
  "portrait",
  "man",
  "woman",
  "child",
  "family",
  "crowd",
  "business",
  "fashion",
  "sport",
];

function isExcluded(text: string, extra: string[] = []): boolean {
  const lower = text.toLowerCase();
  const keywords = extra.length > 0 ? [...DEFAULT_EXCLUDE_KEYWORDS, ...extra] : DEFAULT_EXCLUDE_KEYWORDS;
  return keywords.some((keyword) => lower.includes(keyword));
}

type Keys = { PEXELS_API_KEY?: string; PIXABAY_API_KEY?: string };
type Row = Record<string, unknown>;
const row = (x: unknown): Row => typeof x === "object" && x !== null ? x as Row : {};
const positive = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;
const config = (id: string) => IMAGE_SOURCES.find(s => s.id === id && s.enabled);
const bingHosts = ["bing.com", "www.bing.com", "cn.bing.com", "cdn.bimg.cc"];
const cc0 = "https://creativecommons.org/publicdomain/zero/1.0/";
const userAgent =
  process.env.WALLPAPERS_USER_AGENT?.trim() ||
  "GitPortrait/1.0 (https://github.com/tower1229/gitportrait-v2)";

// Keep only a short, plain display name. Links, HTML, email addresses,
// controls and other free-form profile fields do not belong in the cache.
function credit(value: unknown) {
  if (typeof value !== "string") return {};
  const name = value.trim().normalize("NFC");
  if (!/^[\p{L}\p{M}\p{N} ._'’·-]+$/u.test(name) || /www\./i.test(name)) return {};
  return { author: Array.from(name).slice(0, 96).join("").trim() };
}

function https(raw: unknown, hosts: string[]) {
  if (typeof raw !== "string" || raw.length > 2048) return;
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" && hosts.includes(u.host) && !u.username && !u.password && !u.hash) return u;
  } catch { /* invalid upstream address */ }
}

function bingLink(raw: unknown) {
  const u = https(raw, bingHosts);
  if (!u) return;
  const file = u.host === "cdn.bimg.cc";
  if (file ? !/^\/bing\/\d{4}\/[^/]+$/.test(u.pathname) : u.pathname !== "/th") return;
  const ids = u.searchParams.getAll("id");
  const token = file ? u.pathname.split("/").at(-1) : ids.length === 1 ? ids[0] : "";
  const match = /^OHR\.([a-z0-9_.-]+)_[a-z]{2}(?:-[a-z]{2})?\d+_(?:\d+x\d+|UHD)\.jpe?g$/i.exec(token ?? "");
  if (!match) return;
  u.search = "";
  if (!file) u.searchParams.set("id", match[0]);
  return { id: "ohr." + match[1].toLowerCase(), page: u.href };
}

export function sourceId(provider: Provider, page: string): string | undefined {
  if (provider === "bing") return bingLink(page)?.id;
  if (provider === "commons") {
    const u = https(page, ["commons.wikimedia.org"]);
    if (u?.pathname.startsWith("/wiki/File:")) {
      try {
        return u.origin + "/wiki/File:" + encodeURIComponent(decodeURIComponent(u.pathname.slice(11)).replaceAll(" ", "_"));
      } catch { return; }
    }
    return;
  }
  const u = https(page, [provider + ".com", "www." + provider + ".com"]);
  const pattern = provider === "pexels" ? /^\/photo\// : /^\/(?:photos|images)\//;
  if (u && pattern.test(u.pathname)) return /[/-](\d+)\/?$/.exec(u.pathname)?.[1];
}

// All persisted addresses are public derivatives. Validate again on download
// because a queue entry can outlive the process that discovered it.
function derivative(provider: Provider, id: string, raw: unknown) {
  if (provider === "bing") {
    const link = bingLink(raw);
    return link?.id === id ? link.page : undefined;
  }
  if (provider === "commons") {
    const u = https(raw, ["upload.wikimedia.org", "thumb.wikimedia.org"]);
    if (!u || !/^\/wikipedia\/commons\/thumb\/[a-f0-9]\/[a-f0-9]{2}\/[^/]+\/1280px-[^/]+\.jpe?g$/i.test(u.pathname)) return;
    const name = u.pathname.split("/").at(-2);
    if (sourceId("commons", "https://commons.wikimedia.org/wiki/File:" + name) !== id) return;
    return u.origin + u.pathname;
  }
  if (provider === "pexels") {
    const u = https(raw, ["images.pexels.com"]);
    if (!u || !/^\/photos\/\d+\/[^/]+\.jpe?g$/i.test(u.pathname) || u.pathname.split("/")[2] !== id) return;
    const w = u.searchParams.get("w"), h = u.searchParams.get("h"), dpr = u.searchParams.get("dpr") ?? "1";
    if (!w || !h || !/^\d{1,4}$/.test(w) || !/^\d{1,4}$/.test(h) || !/^[12]$/.test(dpr)) return;
    const params = new URLSearchParams({ auto: "compress", cs: "tinysrgb", dpr, h, w });
    return u.origin + u.pathname + "?" + params;
  }
  const u = https(raw, ["pixabay.com", "cdn.pixabay.com"]);
  if (u && /^\/(?:get|photo)\/[\w./-]+_1280\.(?:jpe?g|webp|png)$/i.test(u.pathname)) return u.origin + u.pathname;
}

type Titled = Pick<Item, "provider" | "title">;

function words(title: string) {
  return title.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu, "")
    .replace(/×/gu, "x").replace(/\.jpe?g$/, "").replace(/[^\p{L}\p{M}\d]+/gu, " ").trim();
}

// File titles often differ only by dates, camera counters or a Flickr ID.
// Retain the place and subject, including words following a date.
export function seriesKey({ provider, title }: Titled): string | undefined {
  if (provider !== "commons" || !title) return;
  const key = words(title)
    .replace(/\b(?:img|dscf?|pano|frame|image|photo|no|nr|part|series|sequence|flickr)? *\d+[a-z]?\b/g, " ")
    .replace(/\s+/g, " ").trim();
  return key || undefined;
}

const nonScene = [
  /unsplash|pexels|pixabay/,
  /\b(?:met|art|oil on|paintings?|engraving|illustration|drawing|etching|lithograph|watercolou?r|sketch|postcard|maps?|diagrams?|prints?)\b/,
  /\b(?:roads?|highways?|freeway|motorway|intersection|interchange|route|streets?|avenue|parking|bridges?|abutments?|piers?|railway|railroad|stations?|trains?|cars?|trucks?|aircraft|airports?)\b/,
  /\b(?:signs?|signage|billboards?|plaques?|markers?|monuments?|statues?|memorial|church|temple|cemetery|buildings?|school|university|college|hotel|houses?|store|office|factory|towers?)\b/,
  /\b(?:archives?|museum|library|collection|catalogue|catalog|specimen|herbarium|scans?|negatives?|documents?|records?|inventory|exhibit|specifications?|elevation drawing|serial number|scale model|detail view|close up)\b/,
  /\b\d+ *(?:x|×) *\d+ *(?:cm|mm|inches|px)\b/,
];

export function landscapeEligible({ provider, title }: Titled): boolean {
  if (provider !== "commons" || !title) return true;
  const text = words(title);
  return !isExcluded(text) && !nonScene.some(pattern => pattern.test(text));
}

// Prefer explicit landscape descriptions over names that could just be places.
function sceneScore(item: Item) {
  const text = words(item.title ?? "");
  const tokens = text.split(" ");
  const terms = words(item.query).split(" ");
  return Number(terms.slice(1).some(word => tokens.includes(word))) +
    Number(/\b(?:landscape|seascape|panorama|panoramic|reflection|reflections|mist|fog|sunset|sunrise|dawn|dusk|aerial|horizon|snow|clouds|autumn|winter|twilight|moonlight)\b/.test(text));
}

function commons(query: Search, page: Row): Item | undefined {
  const info = row(Array.isArray(page.imageinfo) && page.imageinfo[0]);
  const meta = row(info.extmetadata);
  const license = row(meta.LicenseUrl).value;
  if (row(meta.LicenseShortName).value !== "CC0" || typeof license !== "string" ||
      !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/(?:deed\.[\w-]+)?$/.test(license) ||
      row(meta.Restrictions).value !== "" || info.mime !== "image/jpeg") return;
  const { width, height, thumbwidth, thumbheight } = info;
  if (!positive(width) || !positive(height) || width < 1280 || height < 1080 || width > height * 2 || height > width * 2 ||
      !positive(thumbwidth) || !positive(thumbheight) || thumbwidth < 960 || thumbheight < 640) return;
  const link = https(info.descriptionurl, ["commons.wikimedia.org"]);
  if (!link) return;
  const pageUrl = link.origin + link.pathname;
  const id = sourceId("commons", pageUrl);
  if (!id) return;
  const title = decodeURIComponent(link.pathname.slice(11)).replaceAll("_", " ");
  const first = words(query.query).split(" ")[0];
  if (!words(title).split(" ").some(word => word === first || word === first + "s") ||
      !landscapeEligible({ provider: "commons", title })) return;
  const url = derivative("commons", id, info.thumburl);
  if (url) return {
    ...query, provider: "commons", id, page: pageUrl, url, title, license: cc0, width, height,
    ...credit(row(meta.Artist).value),
  };
}

function stock(provider: "pexels" | "pixabay", query: Search, photo: Row): Item | undefined {
  const pexels = provider === "pexels";
  const text = pexels ? photo.alt : photo.tags;
  const width = pexels ? photo.width : photo.imageWidth;
  const height = pexels ? photo.height : photo.imageHeight;
  if (!positive(photo.id) || !positive(width) || !positive(height) || typeof text !== "string" ||
      isExcluded(text, config(provider + "-nature")?.config?.exclude_keywords)) return;
  const link = https(pexels ? photo.url : photo.pageURL, [provider + ".com", "www." + provider + ".com"]);
  const id = String(photo.id);
  if (!link || sourceId(provider, link.href) !== id) return;
  const url = derivative(provider, id, pexels ? row(photo.src).large2x : photo.largeImageURL);
  if (!url) return;
  const params = new URL(url).searchParams;
  const w = pexels ? Number(params.get("w")) * Number(params.get("dpr")) : 1280;
  const h = pexels ? Number(params.get("h")) * Number(params.get("dpr")) : 1280;
  const scale = Math.min(w / width, h / height);
  if (width < w || height < h || Math.round(width * scale) < 960 || Math.round(height * scale) < 640) return;
  return {
    ...query, provider, id, page: link.origin + link.pathname, url, width, height,
    ...credit(pexels ? photo.photographer : photo.user),
  };
}

// Reuse the public filename as an inclusive lower bound. Never persist or
// follow external continuation parameters. The boundary item may reappear,
// so historical provider IDs must still be checked before downloading.
export function commonsStart(query: string, name: unknown, previous = query): string | undefined {
  if (typeof name !== "string" || name.length > 200 ||
      !/^[\p{L}\p{N} ,()'’.-]+\.jpe?g$/iu.test(name)) return;
  const first = words(query).split(" ")[0];
  const word = words(name).split(" ")[0];
  if (word !== first && word !== first + "s") return;
  if (name.toLowerCase() <= previous.toLowerCase()) return;
  return name;
}

function endpoint(provider: Provider, { query }: Search, key: string, start?: string) {
  if (provider === "bing") return new URL(config("bimg-cc")!.url);
  if (provider === "commons") {
    // Use the indexed CC-Zero file category instead of a full-text search.
    // The start key is a lower bound, so also check the actual filename.
    const u = new URL("https://commons.wikimedia.org/w/api.php");
    u.search = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", generator: "categorymembers",
      gcmtitle: "Category:CC-Zero", gcmtype: "file", gcmlimit: "32",
      gcmstartsortkeyprefix: commonsStart(query, start) ?? query.charAt(0).toUpperCase() + query.slice(1),
      prop: "imageinfo", iiprop: "url|extmetadata|size|mime", iiurlwidth: "1280",
      iiextmetadatafilter: "LicenseShortName|LicenseUrl|Restrictions|Artist", maxlag: "5",
    }).toString();
    return u;
  }
  const c = config(provider + "-nature")!.config!;
  const pexels = provider === "pexels";
  const u = new URL(pexels ? "https://api.pexels.com/v1/search" : "https://pixabay.com/api/");
  const per_page = String(c.per_page);
  u.search = new URLSearchParams(pexels ? { query, orientation: c.orientation!, per_page } : {
    key, q: query, orientation: "vertical", image_type: c.image_type!, category: c.category!,
    min_width: String(c.min_width), min_height: String(c.min_height),
    safesearch: String(c.safesearch), order: c.order!, per_page,
  }).toString();
  return u;
}

function status(r: Response): Problem | undefined {
  const after = r.headers.get("retry-after");
  const exhausted = r.headers.get("x-ratelimit-remaining") === "0";
  if (after !== null || exhausted || r.status === 429) {
    const ms = after && /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after ?? "") - Date.now();
    return { error: r.status === 429 ? "http-429" : "busy", retryAfterMs: ms > 0 && Number.isSafeInteger(ms) ? ms : 60_000 };
  }
  if (!r.ok) return { error: "http-" + r.status };
}

async function read(r: Response, image: boolean): Promise<{ bytes: Buffer } | Problem> {
  const cap = image ? 4_000_000 : 1_500_000;
  const content = r.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!r.body || !(image ? /^image\/(?:jpeg|webp|png)$/.test(content ?? "") : content === "application/json")) {
    return { error: "invalid-response" };
  }
  if (Number(r.headers.get("content-length")) > cap) return { error: "too-large" };
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > cap) return { error: "too-large" };
      parts.push(value);
    }
    return { bytes: Buffer.concat(parts) };
  } finally {
    reader.releaseLock();
  }
}

function parse(provider: Exclude<Provider, "bing">, q: Search, bytes: Buffer, key: string, start?: string) {
  let data: Row;
  try { data = row(JSON.parse(bytes.toString("utf8"))); }
  catch { return { error: "invalid-response" }; }
  if (data.error) {
    const busy = /busy|ratelimit|maxlag|readonly/.test(String(row(data.error).code));
    return { error: busy ? "busy" : "invalid-response" };
  }
  const entries = provider === "commons" ? row(data.query).pages : provider === "pexels" ? data.photos : data.hits;
  if (!Array.isArray(entries)) return { error: "invalid-response" };
  const items = new Map<string, Item>();
  const series = new Set<string>();
  for (const e of entries.slice(0, 32)) {
    const item = provider === "commons" ? commons(q, row(e)) : stock(provider, q, row(e));
    if (!item || (key && JSON.stringify(item).includes(key))) continue;
    const name = seriesKey(item);
    if (name) {
      if (series.has(name)) continue;
      series.add(name);
    }
    items.set(item.id, item);
  }
  const candidates = [...items.values()];
  if (provider === "commons") {
    candidates.sort((a, b) => sceneScore(b) - sceneScore(a));
    // Generator results need not be returned in sort-key order. Advance even
    // when all 32 files were rejected by the image or licence filters.
    if (typeof row(data.continue).gcmcontinue === "string") {
      let nextStart: string | undefined;
      for (const entry of entries.slice(0, 32)) {
        const title = row(entry).title;
        if (typeof title !== "string" || !title.startsWith("File:")) continue;
        const name = title.slice(5).replaceAll("_", " ");
        nextStart = commonsStart(q.query, name, nextStart ?? start) ?? nextStart;
      }
      if (nextStart) return { items: candidates, nextStart };
    }
  }
  return { items: candidates };
}

// Each operation issues exactly one request. The scheduler owns persistent
// search caching, request limits, delays, backoff and actual pixel validation.
export function createSources(keys: Keys, request: typeof fetch = fetch): Sources {
  const sources: Sources = {};

  async function get<T>(url: URL | string, consume: (response: Response) => Promise<T>, auth?: string) {
    const signal = AbortSignal.timeout(18_000);
    try {
      const response = await request(url, {
        redirect: "manual", signal,
        headers: { "User-Agent": userAgent, ...(auth ? { Authorization: auth } : {}) },
      });
      try { return await consume(response); }
      finally { await response.body?.cancel().catch(() => {}); }
    } catch {
      // Never expose fetch messages, response text or URLs (Pixabay uses a query key).
      return { error: signal.aborted ? "timeout" : "network" };
    }
  }

  for (const provider of ["bing", "commons", "pexels", "pixabay"] as const) {
    const key = (provider === "pexels" ? keys.PEXELS_API_KEY : provider === "pixabay" ? keys.PIXABAY_API_KEY : "")?.trim();
    if (provider === "bing" && config("bimg-cc")?.url !== "https://api.bimg.cc/random?w=1920&h=1080&mkt=zh-CN") continue;
    if ((provider === "pexels" || provider === "pixabay") && (!key || !config(provider + "-nature"))) continue;
    sources[provider] = {
      async search(q, boundary) {
        const start = provider === "commons" ? commonsStart(q.query, boundary) : undefined;
        return get(endpoint(provider, q, key ?? "", start), async r => {
          const problem = status(r);
          if (provider === "bing" && r.status === 302 && !problem?.retryAfterMs) {
            const link = bingLink(r.headers.get("location"));
            if (!link) return { error: "invalid-url" };
            return { items: [{ ...q, topic: "unknown", provider, ...link, url: link.page }] };
          }
          if (problem) return problem;
          if (provider === "bing") return { error: "invalid-response" };
          const result = await read(r, false);
          return "error" in result ? result : parse(provider, q, result.bytes, key ?? "", start);
        }, provider === "pexels" ? key : undefined);
      },
      async download(item) {
        const url = derivative(provider, item.id, item.url);
        if (!url || item.provider !== provider || sourceId(provider, item.page) !== item.id) return { error: "invalid-url" };
        return get(url, async r => status(r) ?? read(r, true));
      },
    };
  }
  return sources;
}
