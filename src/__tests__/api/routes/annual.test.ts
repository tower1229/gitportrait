import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { annualDate, annualEntryYear, annualPath, DAY_MS, type AnnualEdition } from "@/shared/annual";
import type { Bindings } from "@/shared/types/bindings";
import { getUtcHourKey, IP_LIMITS } from "@/services/anti-abuse/guardrails";
import worker from "@/worker";
import { MemoryKVStore } from "../../helpers/memory-kv";
import { createTestD1 } from "../../helpers/sqlite-d1";

const origin = "https://example.test";
const api = "/api/year/2024/";
const address = "192.0.2.1";

function calendar(to: string, peak: number, daily: boolean) {
  const length = (Date.parse(to) - Date.UTC(2024, 0, 1)) / DAY_MS + 1;
  return Array.from({ length }, (_, i) => {
    const count = i === 10 ? peak : i === 20 || (daily && i < 14) ? 1 : "No";
    return `<td id="day-${i}" data-date="${annualDate(2024, i)}"></td>
      <tool-tip for="day-${i}">${count} contributions on day ${i}.</tool-tip>`;
  }).join("");
}

function setup() {
  const { binding, db } = createTestD1();
  const kv = new MemoryKVStore();
  const values = new Map<string, string>();
  const get = vi.fn(async (key: string) => {
    const body = values.get(key);
    return body ? { text: async () => body, size: body.length } : null;
  });
  const put = vi.fn(async (key: string, data: string, options: R2PutOptions) => {
    if ((options.onlyIf as Headers).get("if-none-match") !== "*") throw new Error("Unsafe overwrite");
    if (values.has(key)) return null;
    values.set(key, data);
    return { key };
  });
  const kvPut = vi.fn(kv.set.bind(kv));
  const assets = vi.fn(async () => new Response('<div id="annual-data" hidden></div>'));
  const env = {
    DB: binding,
    APP_URL: origin,
    GITHUB_TOKENS: "service-credential",
    KV: { get: kv.get.bind(kv), put: kvPut, delete: kv.delete.bind(kv) },
    R2: { get, put },
    ASSETS: { fetch: assets },
  } as unknown as Bindings;
  const repo = {
    name: "example", owner: { login: "Octocat" }, createdAt: "2024-02-29T00:00:00Z",
    primaryLanguage: { name: "TypeScript" }, visibility: "PUBLIC", isFork: false,
  };
  const stats = {
    peak: 4, reviewed: 0, perMonth: 5, joined: "2020-02-03", incomplete: false, status: 200, daily: false,
  };
  const upstream = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "github.com") {
      const body = stats.incomplete ? "<table></table>" : calendar(url.searchParams.get("to")!, stats.peak, stats.daily);
      return new Response(body, { status: stats.status });
    }
    const body = JSON.parse(String(init?.body));
    if (body.query.includes("query AnnualNights")) {
      const author = { user: { id: "owner-id" }, date: "2024-01-10T23:05:00+08:00" };
      const history = { nodes: [{ oid: "sample-commit", author }] };
      const repo = {
        visibility: "PUBLIC", isFork: false, owner: author.user, defaultBranchRef: { target: { history } },
      };
      return Response.json({ data: { node: { repositories: { nodes: [repo] } } } });
    }
    if (body.query.includes("query ReviewMonths")) {
      const data = Object.fromEntries(Object.keys(body.variables).map(key => [key, { issueCount: stats.perMonth }]));
      return Response.json({ data });
    }
    return Response.json({ data: {
      user: { id: "owner-id", login: body.variables.login.toLowerCase() === "octocat" ? "Octocat" : body.variables.login,
        createdAt: stats.joined + "T21:00:00Z" },
      works: { repositoryCount: 2, nodes: [
        repo, { ...repo, visibility: "PRIVATE", name: "hidden" }, { ...repo, name: "fork", isFork: true },
        { ...repo, name: "other", owner: { login: "elsewhere" } },
        { ...repo, name: "older", createdAt: "2023-01-01T00:00:00Z" },
      ] },
      reviews: { issueCount: stats.reviewed },
    } });
  });
  vi.stubGlobal("fetch", upstream);
  function request(path: string, init?: RequestInit) {
    return worker.fetch(new Request(origin + path, init), env);
  }
  function post(target = "octocat", headers = {}) {
    return request(api + target, {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": address, ...headers },
      body: JSON.stringify({ login: "someone-else", contributions: [999] }),
    });
  }
  async function create() {
    const result = await post();
    expect(result.status).toBe(200);
    return result.json() as Promise<AnnualEdition>;
  }
  return { values, get, put, kv, kvPut, stats, upstream, request, post, create, assets, env, db };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2024-12-31T14:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("annual film archive", () => {
  it("never sends the session to GitHub or persists caller data, private, forked, other-owner or older works", async () => {
    const { post, upstream, values, put } = setup();
    const response = await post("OCTOCAT", { Cookie: "session=viewer", Authorization: "Bearer viewer" });
    expect(response.status).toBe(200);
    const { id, snapshot } = await response.json() as AnnualEdition;
    expect(id).toMatch(/^[a-f\d]{32}$/);
    expect(values.get(`annual/v1/2024/${id}.json`)).toBe(JSON.stringify(snapshot));
    expect(snapshot.contributions).toHaveLength(366);
    expect(snapshot.contributions[10]).toBe(4);
    expect(snapshot.repositories).toEqual([{ created: "2024-02-29", name: "example", language: "TypeScript" }]);
    expect(JSON.stringify(snapshot)).not.toMatch(/credential|viewer|hidden|999/);
    expect(put).toHaveBeenCalledOnce();
    expect(upstream).toHaveBeenCalledTimes(2);
    for (const [target, init] of upstream.mock.calls) {
      const headers = new Headers(init?.headers);
      expect(headers.has("Cookie")).toBe(false);
      if (String(target).startsWith("https://github.com/")) {
        expect(headers.has("Authorization")).toBe(false);
        expect(init?.redirect).toBe("manual");
        expect(String(target)).toContain("/users/OCTOCAT/contributions?from=2024-01-01&to=2024-12-31");
      } else {
        expect(String(target)).toBe("https://api.github.com/graphql");
        expect(headers.get("Authorization")).toBe("Bearer service-credential");
        const { variables } = JSON.parse(String(init?.body));
        expect(variables.works).toContain("user:OCTOCAT is:public fork:false");
        expect(variables.reviews).toContain("is:public reviewed-by:OCTOCAT -author:OCTOCAT");
      }
    }
  });

  it("replays an old QR in February after the cache and GitHub are gone, with no writes", async () => {
    const { create, request, upstream, stats, kv, kvPut, put, assets, env } = setup();
    const december = await create();
    expect(await create()).toEqual(december);
    expect(upstream).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date("2025-01-01T01:00:00Z"));
    stats.peak = 13;
    const january = await create();
    expect(january.id).not.toBe(december.id);
    expect(january.snapshot.contributions[10]).toBe(13);
    vi.setSystemTime(new Date("2025-02-01T00:00:00Z"));
    expect(annualEntryYear()).toBeNull();
    await kv.clear();
    upstream.mockClear().mockRejectedValue(new Error("Offline"));
    env.GITHUB_TOKENS = "";
    put.mockClear();
    kvPut.mockClear();

    let embedded = "";
    const preload = vi.fn(), remove = vi.fn(), title = vi.fn();
    const head = new Map<string, string>();
    vi.stubGlobal("HTMLRewriter", class {
      on(selector: string, handler: HTMLRewriterElementContentHandlers) {
        if (selector === "#annual-data") {
          handler.element?.({ setInnerContent: (html: string) => { embedded = html; } } as Element);
        }
        if (selector === "link[data-cover]") {
          for (const name of ["horizon", "skyline", "signal", "temple", "alpine"]) {
            handler.element?.({
              getAttribute: () => name, setAttribute: vi.fn(),
              removeAttribute: (attribute: string) => preload(name, attribute), remove,
            } as unknown as Element);
          }
        }
        if (selector === "title") handler.element?.({ setInnerContent: title } as unknown as Element);
        if (selector.startsWith("meta[") || selector === 'link[rel="canonical"]') {
          handler.element?.({
            setAttribute: (name: string, value: string) => head.set(selector + "." + name, value),
          } as unknown as Element);
        }
        return this;
      }
      transform(response: Response) { return response; }
    });
    const page = await request(annualPath(2024, december.id));
    expect(page.status).toBe(200);
    expect(page.headers.get("Content-Type")).toContain("text/html");
    expect(preload.mock.calls).toEqual([["skyline", "media"]]);
    expect(remove).toHaveBeenCalledTimes(4);
    const original = origin + annualPath(2024, december.id);
    const label = "@Octocat 的 2024 年度回顾 · GitPortrait";
    expect(title).toHaveBeenCalledWith(label);
    expect(head.get('link[rel="canonical"].href')).toBe(original);
    expect(head.get('meta[property="og:url"].content')).toBe(original);
    for (const key of ['property="og:', 'name="twitter:']) {
      expect(head.get('meta[' + key + 'title"].content')).toBe(label);
      expect(head.get('meta[' + key + 'description"].content')).toContain("2 个活跃日");
      expect(head.get('meta[' + key + 'image"].content')).toBe(origin + "/annual-covers/skyline.jpg");
    }
    expect(assets).toHaveBeenCalledWith(expect.objectContaining({ url: origin + "/year" }));
    expect(JSON.parse(embedded)).toEqual(december);
    embedded = "";
    expect((await request(annualPath(2024, december.id) + "/")).status).toBe(200);
    expect(JSON.parse(embedded)).toEqual(december);
    for (const edition of [december, january]) {
      const response = await request(api + edition.id);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toContain("immutable");
      expect(await response.json()).toEqual(edition);
    }
    expect((await request("/api/year/2023/" + december.id)).status).toBe(410);
    expect(upstream).not.toHaveBeenCalled();
    expect(kvPut).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("shares one upstream collection on a cold miss, separates partial days and keeps the earlier data", async () => {
    const { create, request, values, stats, upstream, put } = setup();
    vi.setSystemTime(new Date("2024-12-27T10:00:00Z"));
    const [first, repeated] = await Promise.all([create(), create()]);
    expect(first).toEqual(repeated);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenCalledOnce();
    expect(values.size).toBe(1);
    expect(first.snapshot.contributions).toHaveLength(362);
    vi.setSystemTime(new Date("2024-12-28T10:00:00Z"));
    stats.peak = 8;
    const updated = await create();
    expect(updated.id).not.toBe(first.id);
    expect(values.size).toBe(2);
    expect(await (await request(api + first.id)).json()).toEqual(first);
  });

  it("shares optional sampling and the result even when another location still sees a cold KV", async () => {
    const { create, upstream, stats, kv, put } = setup();
    stats.daily = true;
    const calls = await Promise.all([create(), create(), create()]);
    await kv.clear();
    expect(await create()).toEqual(calls[0]);
    expect(new Set(calls.map(e => e.id)).size).toBe(1);
    expect(calls[0].snapshot.nightSample?.commits).toBe(1);
    expect(upstream).toHaveBeenCalledTimes(3);
    expect(put).toHaveBeenCalledOnce();
  });

  it("reserves the last hourly query once for different accounts, even if KV loses its writes", async () => {
    const { post, kv, kvPut, upstream } = setup();
    const key = `rl:profile:h:${getUtcHourKey()}:${address}`;
    await kv.set(key, String(IP_LIMITS.profileHourly - 1));
    kvPut.mockResolvedValue(undefined);
    const responses = await Promise.all([post("alpha"), post("beta")]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 429]);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect((await post("gamma")).status).toBe(429);
    expect((await post("gamma", { "CF-Connecting-IP": "192.0.2.2" })).status).toBe(200);
    vi.setSystemTime(new Date("2024-12-31T15:00:00Z"));
    expect((await post("delta")).status).toBe(200);
  });

  it("does not hand out an ID on write failure or serve data with a mismatched digest", async () => {
    const { create, post, request, values, put } = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    put.mockRejectedValueOnce(new Error("private details"));
    const failed = await post();
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toMatch(/private|details|"id"/);
    const saved = await create();
    const altered = { ...saved.snapshot, login: "other" };
    values.set(`annual/v1/2024/${saved.id}.json`, JSON.stringify(altered));
    expect((await request(api + saved.id)).status).toBe(503);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("rejects an expired producer without publishing over or releasing a successor's lease", async () => {
    const { post, put, kvPut, db } = setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    put.mockImplementationOnce(async key => {
      db.exec("UPDATE ai_generation_locks SET token = 'successor' WHERE resource LIKE 'annual:%'");
      return { key };
    });
    expect((await post()).status).toBe(503);
    expect(db.prepare("SELECT token FROM ai_generation_locks").get()).toEqual({ token: "successor" });
    expect(kvPut.mock.calls.some(([key]) => key.startsWith("annual:"))).toBe(false);
  });

  it("does not contact GitHub if the atomic query budget cannot be reserved", async () => {
    const { post, db, upstream } = setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.exec("DROP TABLE ai_daily_usage");
    const response = await post();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("ai_daily_usage");
    expect(upstream).not.toHaveBeenCalled();
    expect(db.prepare("SELECT * FROM ai_generation_locks").all()).toEqual([]);
  });

  it("keeps a verified R2 edition usable when the short-lived KV index or the first HTML read fails", async () => {
    const { create, request, kvPut, kv, get, upstream } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const set = kv.set.bind(kv);
    kvPut.mockImplementation(async (key, value, options) => {
      if (key.startsWith("annual:")) throw new Error("Index offline");
      return set(key, value, options);
    });
    const edition = await create();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("annual.index.write_failed"));
    upstream.mockClear();
    get.mockRejectedValueOnce(new Error("Retry this read"));
    const response = await request(annualPath(2024, edition.id));
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Retry-After")).toBeTruthy();
    expect(await response.text()).toBe('<div id="annual-data" hidden></div>');
    expect(await (await request(api + edition.id)).json()).toEqual(edition);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("keeps a creation URL usable and returns a non-cacheable 404 for a missing edition", async () => {
    const { request, get, upstream } = setup();
    expect((await request(annualPath(2024, "@octocat"))).status).toBe(200);
    const missing = await request(annualPath(2024, "c".repeat(32)));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store");
    expect(await missing.text()).toContain("annual-data");
    expect(get).toHaveBeenCalledOnce();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("treats failed asset reads as retryable without revealing service errors", async () => {
    const { request, assets, upstream } = setup();
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    assets.mockRejectedValueOnce(new Error("internal asset detail"))
      .mockResolvedValueOnce(new Response("internal asset detail", { status: 404 }));
    for (let i = 0; i < 2; i++) {
      const response = await request(annualPath(2024, "@octocat"));
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Retry-After")).toBe("5");
      expect(await response.text()).not.toContain("internal asset detail");
    }
    expect(JSON.stringify(warning.mock.calls)).not.toContain("internal asset detail");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("retires both types of link and the API exactly when the next season opens in Beijing", async () => {
    const { create, request, upstream, get, put } = setup();
    const { id } = await create();
    vi.setSystemTime(new Date("2025-11-30T15:59:59.999Z"));
    const last = await request(api + id);
    expect(last.status).toBe(200);
    expect(last.headers.get("Cache-Control")).not.toContain("86400");
    expect((await request("/year/2025/@octocat")).status).toBe(404);
    vi.setSystemTime(new Date("2025-11-30T16:00:00Z"));
    upstream.mockClear();
    get.mockClear();
    put.mockClear();
    for (const path of [annualPath(2024, id), annualPath(2024, "@octocat"), api + id]) {
      const response = await request(path);
      expect(response.status).toBe(410);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    expect((await request(api + "octocat", { method: "POST", headers: { "Content-Type": "application/json" } })).status).toBe(410);
    expect((await request("/year/2025/@octocat")).status).toBe(200);
    expect(upstream).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("checks input, origin and the IP budget before any GitHub call", async () => {
    const { post, request, kv, upstream, put } = setup();
    expect((await post("not_valid")).status).toBe(400);
    expect((await post("octocat", { Origin: "https://other.example" })).status).toBe(403);
    expect((await post("octocat", { "Content-Type": "text/plain" })).status).toBe(400);
    expect((await request("/api/year/2025/user", { method: "POST" })).status).toBe(400);
    expect((await request(api + "not-a-snapshot")).status).toBe(400);
    await kv.set(`rl:profile:h:${getUtcHourKey()}:${address}`, String(IP_LIMITS.profileHourly));
    expect((await post()).status).toBe(429);
    expect(upstream).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("refuses to archive an incomplete calendar, redirect or a year before registration", async () => {
    const { post, stats, put } = setup();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    stats.incomplete = true;
    expect((await post()).status).toBe(502);
    stats.incomplete = false;
    stats.status = 302;
    expect((await post()).status).toBe(502);
    stats.status = 404;
    expect((await post()).status).toBe(404);
    stats.status = 200;
    stats.joined = "2025-01-02";
    expect((await post()).status).toBe(404);
    expect(put).not.toHaveBeenCalled();
  });

  it("lets a fresh collection include nights without overwriting the edition behind a previous QR", async () => {
    const { create, stats, kv, request, upstream } = setup();
    const old = await create();
    await kv.clear();
    await kv.set("annual:v1:octocat:2024-12-31:live", old.id);
    vi.advanceTimersByTime(6 * 3600_000 + 1);
    stats.daily = true;
    const current = await create();
    expect(current.id).not.toBe(old.id);
    expect(current.snapshot.nightSample?.nights).toBe(1);
    upstream.mockClear();
    expect(await create()).toEqual(current);
    expect(await (await request(api + old.id)).json()).toEqual(old);
    expect(await (await request(api + current.id)).json()).toEqual(current);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses one optional public night query for sustained activity and stores only totals", async () => {
    const { create, stats, upstream, values, request } = setup();
    stats.daily = true;
    const edition = await create();
    expect(upstream).toHaveBeenCalledTimes(3);
    const { variables } = JSON.parse(String(upstream.mock.calls[2][1]?.body));
    expect(variables.id).toBe("owner-id");
    expect(Date.parse(variables.from)).toBeLessThanOrEqual(Date.parse("2024-01-01T05:00:00+14:00"));
    expect(Date.parse(variables.to)).toBeGreaterThanOrEqual(Date.parse("2025-01-01T04:59:59-14:00"));
    expect(edition.snapshot.nightSample).toEqual({ sampled: 1, commits: 1, nights: 1 });
    expect([...values.values()].join("")).not.toMatch(/sample-commit|owner-id|23:05/);
    upstream.mockClear();
    expect((await (await request(api + edition.id)).json())).toEqual(edition);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("batches monthly PR counts only for collaboration and drops inconsistent breakdowns", async () => {
    const { create, stats, upstream, kv } = setup();
    stats.reviewed = 60;
    expect((await create()).snapshot.reviewMonths).toEqual(Array(12).fill(5));
    expect(upstream).toHaveBeenCalledTimes(3);
    const { variables } = JSON.parse(String(upstream.mock.calls[2][1]?.body));
    expect(variables.m2).toContain("created:2024-02-01..2024-02-29");
    expect(variables.m12).toContain("created:2024-12-01..2024-12-31");
    await kv.clear();
    vi.advanceTimersByTime(6 * 3600_000 + 1);
    stats.perMonth = 4;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const next = await create();
    expect(next.snapshot.reviewMonths).toBeUndefined();
    expect(next.snapshot.reviewed).toBe(60);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("annual.reviews.inconsistent"));
  });
});
