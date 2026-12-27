import { afterEach, describe, expect, it, vi } from "vitest";
import onRequest from "@/makers/origin";
import { restoreEdgeRequest } from "@/worker/edge-origin";
import type { Bindings } from "@/shared/types/bindings";

const secret = "a1".repeat(32);
const env = { EDGE_ORIGIN_SECRET: secret, WORKER_ORIGIN: "https://origin.example.org" };
const bindings = { APP_URL: "https://site.example.org", EDGE_ORIGIN_SECRET: secret } as Bindings;
const ip = "2001:db8::b";

function edgeRequest(path: string, init?: RequestInit) {
  return Object.assign(new Request(bindings.APP_URL + path, init), { eo: { clientIp: ip } });
}

describe("Makers to Worker boundary", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps callback query, public URL and independent cookies without following redirects", async () => {
    const response = new Response(null, { status: 302, headers: {
      Location: "https://github.com/login/oauth/authorize",
    } });
    response.headers.append("set-cookie", "a=1; Secure; HttpOnly");
    response.headers.append("set-cookie", "b=2; Secure; HttpOnly");
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      expect(init.redirect).toBe("manual");
      expect(init.cache).toBe("no-store");
      const forwarded = new Request(url, init);
      expect(forwarded.headers.has("x-forwarded-host")).toBe(false);
      expect(forwarded.headers.has("cf-connecting-ip")).toBe(false);
      const received = restoreEdgeRequest(forwarded, bindings)!;
      expect(received.url).toBe(request.url);
      expect(received.headers.get("cookie")).toBe("session=example");
      expect(received.headers.get("cf-connecting-ip")).toBe(ip);
      expect(received.headers.get("x-forwarded-for")).toBe(ip);
      expect(received.headers.has("x-gp-edge-key")).toBe(false);
      return response;
    });
    vi.stubGlobal("fetch", upstream);
    const request = edgeRequest("/api/auth/callback/github?state=a%2Bb&code=c", { headers: {
      cookie: "session=example", "cf-connecting-ip": "192.0.2.2", "x-forwarded-for": "192.0.2.3",
      "x-forwarded-host": "evil.example", "x-gp-edge-ip": "192.0.2.4", "x-gp-edge-key": "bad",
    } });
    const result = await onRequest({ request, env });
    expect(result).toBe(response);
    expect(result.headers.getSetCookie()).toHaveLength(2);
    expect(upstream.mock.calls[0][0]).toBe(env.WORKER_ORIGIN + "/api/auth/callback/github?state=a%2Bb&code=c");
  });

  it("streams a single POST and never uses a path as the upstream host", async () => {
    const request = edgeRequest("//evil.example/path", {
      method: "POST", body: "{}", headers: { "content-type": "application/json", origin: bindings.APP_URL },
    });
    const body = new Response("data: ok\n\n", { headers: { "Content-Type": "text/event-stream" } });
    const upstream = vi.fn(async (_url: string, _init: RequestInit) => body);
    vi.stubGlobal("fetch", upstream);
    expect(await onRequest({ request, env })).toBe(body);
    expect(upstream).toHaveBeenCalledOnce();
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe(env.WORKER_ORIGIN + "//evil.example/path");
    expect(init.body).toBe(request.body);
    const received = restoreEdgeRequest(new Request(url, { ...init, body: "{}" }), bindings)!;
    expect(received.headers.get("origin")).toBe(bindings.APP_URL);
    expect(await received.text()).toBe("{}");
  });

  it("retries a gateway timeout once on a safe read with a longer connection budget", async () => {
    const ok = new Response("ok");
    const timeout = new Response("gateway", { status: 504 });
    const upstream = vi.fn().mockResolvedValueOnce(timeout).mockResolvedValueOnce(ok);
    vi.stubGlobal("fetch", upstream);
    expect(await onRequest({ request: edgeRequest("/api/auth/get-session"), env })).toBe(ok);
    expect(timeout.bodyUsed).toBe(true);
    expect(upstream.mock.calls.map(([, init]) => init.eo.timeoutSetting.connectTimeout)).toEqual([4000, 8000]);
    expect(upstream.mock.calls[0][1].eo.timeoutSetting.readTimeout).toBe(7000);
  });

  it.each([
    ["/p/sample", 7000],
    ["/year/2026/sample", 7000],
    ["/api/profile/sample", 20000],
  ])("bounds the idle read budget for %s", async (path, limit) => {
    const upstream = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", upstream);
    await onRequest({ request: edgeRequest(path), env });
    expect(upstream.mock.calls[0][1].eo.timeoutSetting.readTimeout).toBe(limit);
  });

  it.each([
    ["/api/auth/callback/github", "GET"],
    ["/api/year/2026/sample", "POST"],
    ["/api/profile/sample", "PUT"],
  ])("never replays %s %s after a timeout", async (path, method) => {
    const upstream = vi.fn().mockResolvedValue(new Response(null, { status: 504 }));
    vi.stubGlobal("fetch", upstream);
    expect((await onRequest({ request: edgeRequest(path, { method }), env })).status).toBe(504);
    expect(upstream).toHaveBeenCalledOnce();
    expect(upstream.mock.calls[0][1].eo.timeoutSetting.readTimeout).toBe(90000);
  });

  it("preserves the Worker's explicit outage response", async () => {
    const outage = new Response("wait", { status: 503, headers: { "Retry-After": "5" } });
    const upstream = vi.fn().mockResolvedValue(outage);
    vi.stubGlobal("fetch", upstream);
    expect(await onRequest({ request: edgeRequest("/year/2026/sample"), env })).toBe(outage);
    expect(upstream).toHaveBeenCalledOnce();
  });

  it("uses Cloudflare IP for direct visits and rejects forged keys and invalid IPs", () => {
    const request = new Request(env.WORKER_ORIGIN, { headers: {
      "cf-connecting-ip": "192.0.2.1", "x-gp-edge-ip": ip,
    } });
    expect(restoreEdgeRequest(request, bindings)).toBe(request);
    for (const key of ["", "invalid", "b".repeat(64)]) {
      request.headers.set("x-gp-edge-key", key);
      expect(restoreEdgeRequest(request, bindings)).toBeNull();
    }
    request.headers.set("x-gp-edge-key", secret);
    expect(restoreEdgeRequest(request, { ...bindings, EDGE_ORIGIN_SECRET: undefined })).toBeNull();
    request.headers.set("x-gp-edge-ip", "192.0.2.1, 192.0.2.2");
    expect(restoreEdgeRequest(request, bindings)).toBeNull();
  });

  it("fails closed on bad configuration or network failure without disclosing details", async () => {
    const upstream = vi.fn().mockRejectedValue(new Error(secret));
    vi.stubGlobal("fetch", upstream);
    const request = edgeRequest("/api/health");
    for (const origin of [bindings.APP_URL, "http://example.org", "invalid", undefined]) {
      expect((await onRequest({ request, env: { ...env, WORKER_ORIGIN: origin } })).status).toBe(502);
    }
    expect(upstream).not.toHaveBeenCalled();
    const error = await onRequest({ request, env });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(error.status).toBe(502);
    expect(error.headers.get("cache-control")).toBe("no-store");
    expect(await error.text()).not.toContain(secret);
  });
});
