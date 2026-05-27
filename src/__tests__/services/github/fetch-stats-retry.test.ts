import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ExtendedFetchService } from "@/services/github/extended-fetch";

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
});
