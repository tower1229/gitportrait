import assert from "node:assert/strict";
import test from "node:test";
import { createSources, sourceId, seriesKey, landscapeEligible } from "./sources";
import type { Source } from "./types";

const q = { query: "mountain lake", topic: "mountain" };
const keys = { PIXABAY_API_KEY: "private-pixabay-key", PEXELS_API_KEY: "private-pexels-key" };
const bing = "https://bing.com/th?id=OHR.FoggyPeak_ZH-CN1234_1920x1080.jpg";
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
const image = () => new Response("bytes", { headers: { "content-type": "image/jpeg" } });
async function items(source: Source) {
  const result = await source.search(q);
  assert.ok("items" in result);
  return result.items;
}

test("credentialless sources, canonical Bing identity and one request per operation", async () => {
  const urls: string[] = [];
  const sources = createSources({ PEXELS_API_KEY: "  " }, async (input, options) => {
    urls.push(String(input));
    assert.equal(options?.redirect, "manual");
    assert.ok(options.signal);
    return urls.length === 1 ? redirect(bing + "&sig=private") : image();
  });
  assert.deepEqual(Object.keys(sources), ["bing", "commons"]);
  const [item] = await items(sources.bing!);
  assert.equal(item.topic, "unknown");
  assert.equal(item.id, "ohr.foggypeak");
  assert.equal(sourceId("bing", "https://cdn.bimg.cc/bing/2021/OHR.FoggyPeak_en-US678_UHD.jpg"), item.id);
  assert.equal(sourceId("bing", "https://bing.com/th"), undefined);
  assert.equal(item.page, bing);
  assert.deepEqual(urls, ["https://api.bimg.cc/random?w=1920&h=1080&mkt=zh-CN"]);
  assert.deepEqual(await sources.bing!.download(item), { bytes: Buffer.from("bytes") });
  assert.equal(urls[1], bing);
});

test("Bing rejects foreign hosts, ambiguity, malformed URLs and additional redirects", async () => {
  for (const target of [
    bing.replace("https:", "http:"), bing.replace("bing.com", "bing.com.example.org"),
    bing.replace("bing.com", "bing.com:8080"), bing.replace("bing.com", "a:b@bing.com"),
    bing + "&id=other", bing + "#hash", bing.replace("/th?", "/proxy?"), "bad",
  ]) {
    const source = createSources({}, async () => redirect(target)).bing!;
    assert.deepEqual(await source.search(q), { error: "invalid-url" });
  }
  let requests = 0;
  const source = createSources({}, async () => { requests++; return redirect(bing); }).bing!;
  const [item] = await items(source);
  assert.deepEqual(await source.download({ ...item, url: "https://localhost/" }), { error: "invalid-url" });
  assert.deepEqual(await source.download(item), { error: "http-302" });
  assert.equal(requests, 2);
});

const commons = {
  descriptionurl: "https://commons.wikimedia.org/wiki/File:Mountain_lake.jpg?token=private",
  thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/Mountain_lake.jpg/1280px-Mountain_lake.jpg?signature=private",
  width: 2400, height: 1400, thumbwidth: 1280, thumbheight: 747, mime: "image/jpeg",
  extmetadata: {
    LicenseShortName: { value: "CC0" },
    LicenseUrl: { value: "http://creativecommons.org/publicdomain/zero/1.0/deed.en" },
    Restrictions: { value: "" },
  },
};

test("Commons checks topic, CC0 license, restrictions, dimensions, file and thumbnail host", async () => {
  const meta = commons.extmetadata;
  const alternate = (name: string) => ({
    ...commons,
    descriptionurl: commons.descriptionurl.replaceAll("Mountain_lake", name),
    thumburl: commons.thumburl.replaceAll("Mountain_lake", name),
  });
  const rows = [
    commons, commons, alternate("Mountain_lake_(321)"), alternate("Museum"),
    alternate("Mountain_(Unsplash)"), alternate("Mountain_painting"), alternate("Mountain_State_Highway"),
    { ...commons, mime: "text/html" }, { ...commons, width: 1200 }, { ...commons, thumbheight: 639 },
    { ...commons, thumburl: commons.thumburl.replace("thumb.", "other.") },
    { ...commons, extmetadata: { ...meta, Restrictions: { value: "trademark" } } },
    { ...commons, extmetadata: { ...meta, Restrictions: undefined } },
    { ...commons, extmetadata: { ...meta, LicenseShortName: { value: "CC BY" } } },
    { ...commons, extmetadata: { ...meta, LicenseUrl: { value: "https://creativecommons.org.example.com/publicdomain/zero/1.0/" } } },
  ];
  const source = createSources({}, async input => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("gcmtitle"), "Category:CC-Zero");
    assert.equal(url.searchParams.get("gcmstartsortkeyprefix"), "Mountain lake");
    return Response.json({ query: { pages: rows.map(r => ({ imageinfo: [r] })) } });
  }).commons!;
  const candidates = await items(source);
  assert.equal(candidates.length, 1);
  assert.ok(!JSON.stringify(candidates).includes("private"));
  const item = candidates[0];
  assert.equal(item.id, sourceId("commons", item.page.replace("_", "%20")));
  assert.equal(item.license, "https://creativecommons.org/publicdomain/zero/1.0/");
});

test("Commons series identity survives dates, file suffixes, formatting and Flickr counters", () => {
  const key = (title: string) => seriesKey({ provider: "commons", title });
  const reference = key("Forest light at dawn.jpg");
  assert.ok(reference);
  for (const title of [
    "20220415_FOREST LIGHT AT DAWN_03.JPEG", "Forest light at dawn (9081745241).jpg",
    "Forest light 2023-04-30 at dawn DSC012345.jpg", "Forest\u200b Light at Dawn – frame 04.jpg",
  ]) assert.equal(key(title), reference);
  assert.notEqual(key("Forest light at dusk.jpg"), reference);
  assert.equal(seriesKey({ provider: "bing", title: "Forest light at dawn.jpg" }), undefined);
});

test("Commons cache and fresh searches use the same non-landscape exclusions", () => {
  for (const title of [
    "River_Bridge_pier.jpg", "Coast signage.jpg", "Meadow road.jpg", "Valley archive print.jpg",
    "Field specimen.jpg", "Forest university.jpg", "Lake 10 x 15 cm.jpg",
  ]) assert.equal(landscapeEligible({ provider: "commons", title }), false, title);
  assert.equal(landscapeEligible({ provider: "commons", title: "Beach at sunrise.jpg" }), true);
  assert.equal(landscapeEligible({ provider: "pexels", title: "River bridge.jpg" }), true);
});

test("Commons prioritizes scene descriptions and excludes substring-only matches", async () => {
  const pages = ["Mountain_Bay", "Mountain_lake_at_sunset", "Mountainville", "Mountain_Sign"].map(name => ({
    imageinfo: [{
      ...commons,
      descriptionurl: commons.descriptionurl.replaceAll("Mountain_lake", name),
      thumburl: commons.thumburl.replaceAll("Mountain_lake", name),
    }],
  }));
  const source = createSources({}, async () => Response.json({ query: { pages } })).commons!;
  assert.deepEqual((await items(source)).map(item => item.title), ["Mountain lake at sunset.jpg", "Mountain Bay.jpg"]);
});

test("Commons collapses serial frames even with dates and accented titles", async () => {
  const pages = ["01", "02", "03", "04"].map(n => {
    const name = "Glacier_mill_at_Storglaciären_2022-08-25_" + n;
    return { imageinfo: [{
      ...commons,
      descriptionurl: commons.descriptionurl.replaceAll("Mountain_lake", name),
      thumburl: commons.thumburl.replaceAll("Mountain_lake", name),
    }] };
  });
  const source = createSources({}, async () => Response.json({ query: { pages } })).commons!;
  const result = await source.search({ topic: "glacier", query: "glacier ice" });
  assert.ok("items" in result);
  assert.equal(result.items.length, 1);
});

const pexels = {
  id: 123, width: 3000, height: 3750, alt: "Mountain",
  photographer: "  Jürgen Díaz ",
  url: "https://www.pexels.com/photo/mountain-123/?token=private",
  src: { large2x: "https://images.pexels.com/photos/123/photo.jpeg?dpr=2&w=940&h=650&sig=private" },
};
const pixabay = {
  id: 21, imageWidth: 2400, imageHeight: 3200, tags: "Mountain",
  user: "林".repeat(130),
  pageURL: "https://pixabay.com/photos/mountain-21/?key=private",
  largeImageURL: "https://pixabay.com/get/abc_1280.jpg?token=private",
};

for (const provider of ["pexels", "pixabay"] as const) {
  test(provider + " filters excluded subjects, out-of-scope variants and small derivatives", async () => {
    const response = {
      photos: [
        { ...pexels, alt: "person" }, { ...pexels, height: 7000 },
        { ...pexels, src: { large2x: "https://images.pexels.com/photos/123/original.jpeg" } },
      ],
      hits: [
        { ...pixabay, tags: "family" }, { ...pixabay, imageHeight: 4000 },
        { ...pixabay, largeImageURL: "https://cdn.pixabay.com/get/file_640.jpg" },
      ],
    };
    const source = createSources(keys, async () => Response.json(response))[provider]!;
    assert.deepEqual(await items(source), []);
  });

  test(provider + " confines credentials to search and strips sensitive metadata", async () => {
    const calls: { url: URL; auth: string | null }[] = [];
    const source = createSources(keys, async (input, options) => {
      calls.push({ url: new URL(String(input)), auth: new Headers(options?.headers).get("authorization") });
      return calls.length === 1 ? Response.json({ photos: [pexels], hits: [pixabay], message: "private" }) : image();
    })[provider]!;
    const [item] = await items(source);
    assert.ok(!JSON.stringify(item).includes("private"));
    assert.equal(item.id, provider === "pexels" ? "123" : "21");
    assert.equal(item.author, provider === "pexels" ? "Jürgen Díaz" : "林".repeat(96));
    if (provider === "pexels") {
      assert.equal(calls[0].url.origin, "https://api.pexels.com");
      assert.equal(calls[0].auth, keys.PEXELS_API_KEY);
      assert.equal(calls[0].url.searchParams.get("key"), null);
    } else {
      assert.equal(calls[0].url.origin, "https://pixabay.com");
      assert.equal(calls[0].url.searchParams.get("key"), keys.PIXABAY_API_KEY);
      assert.equal(calls[0].auth, null);
    }
    await source.download(item);
    assert.equal(calls[1].auth, null);
    assert.equal(calls[1].url.href, item.url);
  });
}

test("profile markup and contact details stay outside the queue", async () => {
  for (const photographer of ["<a>name</a>", "me@example.org", "https://site/", "name\nmessage"]) {
    const source = createSources(keys, async () => Response.json({ photos: [{ ...pexels, photographer }] })).pexels!;
    assert.equal((await items(source))[0].author, undefined);
  }
});

test("provider busy status and HTTP limits are signaled without retries", async () => {
  const search = (r: Response) => createSources({}, async () => r).commons!.search(q);
  assert.deepEqual(await search(Response.json({ error: { code: "cirrussearch-too-busy-error" } })), { error: "busy" });
  assert.deepEqual(await search(Response.json({ error: { code: "maxlag" } })), { error: "busy" });
  assert.deepEqual(await search(new Response("", { status: 429, headers: { "retry-after": "360" } })),
    { error: "http-429", retryAfterMs: 360000 });
  assert.deepEqual(await search(new Response("", { headers: { "x-ratelimit-remaining": "0" } })),
    { error: "busy", retryAfterMs: 60000 });
  const future = new Date(Date.now() + 90_000).toUTCString();
  const result = await search(new Response("", { status: 503, headers: { "retry-after": future } }));
  assert.ok("error" in result && result.retryAfterMs && result.retryAfterMs > 85_000);
});

test("malformed metadata, non-JSON and network exceptions never expose keys", async () => {
  const key = keys.PIXABAY_API_KEY;
  const search = (r: Response) => createSources(keys, async () => r).pixabay!.search(q);
  assert.deepEqual(await search(new Response(key)), { error: "invalid-response" });
  assert.deepEqual(await search(new Response(key, { headers: { "content-type": "application/json" } })), { error: "invalid-response" });
  assert.deepEqual(await search(Response.json({ hits: key })), { error: "invalid-response" });
  const broken = createSources(keys, async input => { throw new Error("request " + input); });
  assert.deepEqual(await broken.pixabay!.search(q), { error: "network" });
});

test("streaming and declared-size limits cancel without trusting content-length", async () => {
  for (const length of ["1", "5000000"]) {
    let cancelled = false;
    const stream = new ReadableStream({
      pull(c) { c.enqueue(new Uint8Array(500_000)); },
      cancel() { cancelled = true; },
    });
    let first = true;
    const source = createSources({}, async () => {
      if (first) { first = false; return redirect(bing); }
      return new Response(stream, { headers: { "content-type": "image/jpeg", "content-length": length } });
    }).bing!;
    assert.deepEqual(await source.download((await items(source))[0]), { error: "too-large" });
    assert.ok(cancelled);
  }
});

test("Commons advances only by public in-topic filenames and stops at the end of that range", async () => {
  const prefixes: string[] = [];
  const pages = [
    ["Mountain_lake_winter.jpg", "Mountain lake autumn.jpg", "Museum.jpg", "Mountain lake?secret.jpg"],
    ["Mountain lake winter.jpg", "Mountainville.jpg", "Museum.jpg"],
    ["Mountain lake z.jpg"],
  ];
  const source = createSources({}, async input => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://commons.wikimedia.org");
    assert.equal(url.searchParams.get("gcmlimit"), "32");
    assert.ok(!url.searchParams.has("gcmcontinue"));
    prefixes.push(url.searchParams.get("gcmstartsortkeyprefix")!);
    return Response.json({
      continue: prefixes.length < 3 ? { gcmcontinue: "opaque-private-continuation" } : undefined,
      query: { pages: pages.shift()!.map(name => ({ title: "File:" + name })) },
    });
  }).commons!;
  const first = await source.search(q);
  assert.deepEqual(first, { items: [], nextStart: "Mountain lake winter.jpg" });
  assert.ok("nextStart" in first);
  assert.deepEqual(await source.search(q, first.nextStart), { items: [] });
  assert.deepEqual(await source.search(q, "Museum.jpg?key=secret"), { items: [] });
  assert.deepEqual(prefixes, ["Mountain lake", "Mountain lake winter.jpg", "Mountain lake"]);
});
