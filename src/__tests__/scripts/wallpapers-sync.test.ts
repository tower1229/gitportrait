import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { main } from "../../../scripts/wallpapers/sync";

const request = vi.fn<typeof fetch>();

beforeEach(() => {
  request.mockReset();
  vi.stubEnv("APP_URL", "https://example.test");
  vi.stubEnv("WALLPAPERS_APP_URL", "");
  vi.stubEnv("REFRESH_CACHE_TOKEN", "test");
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("uses the authenticated version on removal and stops on conflict", async () => {
  const hash = "a".repeat(64);
  const manifest = { version: 1, items: [{ path: `/static/wall/${hash}.jpg`, move: true }] };
  request.mockResolvedValueOnce(Response.json({ initialized: true, manifest, count: 1, etag: '"seen"' }))
    .mockResolvedValueOnce(new Response(null, { status: 409 }));
  await expect(main(["remove", hash])).rejects.toThrow("409");
  expect(request).toHaveBeenCalledTimes(2);
  expect(new Headers(request.mock.calls[1][1]?.headers).get("if-match")).toBe('"seen"');
});

it("skips rollback during preview and never replays an uncertain POST", async () => {
  await main(["rollback", "--dry-run"]);
  expect(request).not.toHaveBeenCalled();
  request.mockRejectedValue(new Error("response lost"));
  await expect(main(["rollback"])).rejects.toThrow("response lost");
  expect(request).toHaveBeenCalledOnce();
});
