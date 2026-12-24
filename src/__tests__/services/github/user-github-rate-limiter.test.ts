import { describe, expect, it, vi } from "vitest";
import { UserGitHubRateLimiter } from "@/services/github/user-github-rate-limiter";

function createKvMock(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));

  return {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  };
}

describe("UserGitHubRateLimiter", () => {
  it("allows requests under the core window limit", async () => {
    const kv = createKvMock();
    const limiter = new UserGitHubRateLimiter(kv as never);

    const result = await limiter.consume("user-1", "core");
    expect(result.allowed).toBe(true);
    expect(kv.put).toHaveBeenCalled();
  });

  it("blocks requests when core window is exhausted", async () => {
    const windowStart = Math.floor(Date.now() / (60 * 60 * 1000));
    const key = `github_rl:user-1:core:${windowStart}`;
    const kv = createKvMock({ [key]: "4800" });
    const limiter = new UserGitHubRateLimiter(kv as never);

    const result = await limiter.consume("user-1", "core");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBeGreaterThan(0);
  });

  it("blocks search requests when search window is exhausted", async () => {
    const windowStart = Math.floor(Date.now() / (60 * 1000));
    const key = `github_rl:user-1:search:${windowStart}`;
    const kv = createKvMock({ [key]: "30" });
    const limiter = new UserGitHubRateLimiter(kv as never);

    const result = await limiter.consume("user-1", "search");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBeGreaterThan(0);
  });
});
