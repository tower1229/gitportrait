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

  it("fetchTimeStatsEndpoint polls a single endpoint until ready", async () => {
    let attempts = 0;

    vi.spyOn(service, "fetchWithAuth").mockImplementation(async (url: string) => {
      if (url.includes("/stats/code_frequency")) {
        attempts += 1;
        if (attempts < 3) {
          return new Response(null, { status: 202 });
        }
        return new Response(JSON.stringify([[1700000000, 100, 20]]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(null, { status: 404 });
    });

    const promise = service.fetchTimeStatsEndpoint("owner/repo", "code_frequency", {
      maxPollAttempts: 3,
      pollDelayMs: 100,
    });
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.outcome).toBe("ready");
    expect(result.payload.codeFrequency).toHaveLength(1);
    expect(attempts).toBe(3);
  });

  it("fetchTimeStatsEndpoint returns error when code_frequency responds with 422", async () => {
    vi.spyOn(service, "fetchWithAuth").mockResolvedValue(
      new Response(JSON.stringify({ message: "Repository too large" }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      })
    );

    const promise = service.fetchTimeStatsEndpoint(
      "owner/repo",
      "code_frequency",
      { maxPollAttempts: 1, pollDelayMs: 100 }
    );
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.outcome).toBe("error");
    expect(result.httpStatus).toBe(422);
    expect(result.errorMessage).toContain("10,000 commits");
  });

  it("fetchTimeStatsEndpoint rejects legacy commit_activity stats path", async () => {
    await expect(
      service.fetchTimeStatsEndpoint("owner/repo", "commit_activity")
    ).rejects.toThrow(/commit_activity stats endpoint is removed/);
  });
});
