import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ExtendedFetchService } from "@/services/github/extended-fetch";
import { TIME_STATS_GITHUB_STATS_CONFIG } from "@/shared/constants/github-extended-cache";

describe("ExtendedFetchService.fetchStatsWithRetry", () => {
  let service: ExtendedFetchService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new ExtendedFetchService("test-token");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("retries 202 responses up to three times before returning", async () => {
    let attempts = 0;

    vi.spyOn(service, "fetchWithAuth").mockImplementation(async () => {
      attempts += 1;
      if (attempts < 3) {
        return new Response(null, { status: 202 });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const promise = (
      service as unknown as {
        fetchStatsWithRetry: (
          url: string,
          options?: { maxAttempts?: number; retryDelayMs?: number }
        ) => Promise<Response>;
      }
    ).fetchStatsWithRetry("https://api.github.com/stats/punch_card", {
      maxAttempts: 3,
      retryDelayMs: 100,
    });

    await vi.runAllTimersAsync();
    const response = await promise;

    expect(response.status).toBe(200);
    expect(attempts).toBe(3);
  });

  it("fetchTimeStatsForRepo polls contributors until GitHub stats are ready", async () => {
    const contributorPayload = [
      {
        author: { login: "dev", id: 1, avatar_url: "https://example.com/a.png" },
        total: 10,
        weeks: [{ w: 1700000000, a: 100, d: 20, c: 5 }],
      },
    ];
    const contributorAttempts = { count: 0 };

    vi.spyOn(service, "fetchWithAuth").mockImplementation(async (url: string) => {
      if (url.includes("/stats/punch_card")) {
        return new Response(JSON.stringify([[0, 0, 1]]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.includes("/stats/commit_activity")) {
        return new Response(
          JSON.stringify([{ week: 1700000000, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.includes("/stats/contributors")) {
        contributorAttempts.count += 1;
        if (contributorAttempts.count < TIME_STATS_GITHUB_STATS_CONFIG.MAX_ATTEMPTS) {
          return new Response(null, { status: 202 });
        }
        return new Response(JSON.stringify(contributorPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(null, { status: 404 });
    });

    const promise = service.fetchTimeStatsForRepo("owner/repo");
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.fetchStatus).toBe("ok");
    expect(result.contributors).toHaveLength(1);
    expect(contributorAttempts.count).toBe(
      TIME_STATS_GITHUB_STATS_CONFIG.MAX_ATTEMPTS
    );
  });
});
