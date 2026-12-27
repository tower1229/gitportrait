import { afterEach, expect, it, vi } from "vitest";
import type { Connect, ViteDevServer } from "vite";
import { annualPagePlugin } from "../../../scripts/brand/annual-covers";

const id = "b".repeat(32);
const origin = "http://localhost:3000";
const api = "http://127.0.0.1:8797";

function preview() {
  let handle: Connect.NextHandleFunction;
  const configure = annualPagePlugin(api).configureServer;
  configure.call({
    debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: message => { throw new Error(String(message)); },
    meta: { watchMode: true, viteVersion: "test", rolldownVersion: "test", rollupVersion: "test" },
  }, {
    config: { root: process.cwd() },
    resolvedUrls: { local: [origin] },
    middlewares: { use(fn: Connect.NextHandleFunction) { handle = fn; } },
    transformIndexHtml: async (_path: string, html: string) => html,
  } as unknown as ViteDevServer);
  return async (url: string) => {
    const headers = new Headers();
    const res = { statusCode: 200, setHeader: headers.set.bind(headers), end: vi.fn() };
    await handle({ url } as Connect.IncomingMessage, res as unknown as Parameters<typeof handle>[1],
      error => { throw error ?? new Error("Unexpected middleware pass-through"); });
    return { status: res.statusCode, headers, html: res.end.mock.calls[0][0] as string };
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("mirrors Worker metadata, 404/410 status and retryable storage failures during development", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2025-01-08T00:00:00Z"));
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const open = preview();
  const path = "/year/2024/" + id;
  expect((await open("/year/2024/@sample")).status).toBe(200);
  expect((await open("/year/2023/" + id)).status).toBe(410);
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(Response.json({ error: "missing" }, { status: 404 }));
  expect((await open(path)).status).toBe(404);
  fetch.mockRejectedValueOnce(new Error("offline"));
  const offline = await open(path);
  expect(offline.status).toBe(503);
  expect(offline.headers.get("Cache-Control")).toBe("no-store");
  expect(offline.headers.get("Retry-After")).toBe("5");
  expect(offline.html).toContain("annual-data");
  const data = {
    id, snapshot: { version: 1, login: "sample", year: 2024, joined: "2023-12-01",
      contributions: [3], reviewed: 0, repositoryCount: 0, repositories: [] },
  };
  fetch.mockResolvedValueOnce(Response.json(data));
  const valid = await open(path + "/?ref=share");
  expect(valid.status).toBe(200);
  expect(valid.html).toContain(`property="og:url" content="${origin + path}"`);
  expect(valid.html).toContain(JSON.stringify(data));
  expect(valid.html.match(/data-cover=/g)).toHaveLength(1);
  expect(fetch).toHaveBeenLastCalledWith(api + "/api" + path, expect.objectContaining({ redirect: "error" }));
});
