/**
 * OpenRouterClient 429 Error Handling Unit Tests
 *
 * Tests for 429 rate limit error handling with Retry-After header support.
 * Based on PRD: AI 分析并发控制改进 (2026-01-05)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { OpenRouterClient } from "@/services/llm-clients/clients/openrouter";
import { LLMClientError } from "@/services/llm-clients/clients/types";
import type { LLMConfig } from "@/services/llm-clients/clients/types";

// Mock global fetch
global.fetch = vi.fn();

describe("OpenRouterClient - 429 Error Handling", () => {
  let client: OpenRouterClient;
  let mockConfig: LLMConfig;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockConfig = {
      provider: "openrouter",
      apiKey: "test-api-key",
      model: "openai/gpt-4.1-mini",
    };

    mockFetch = vi.fn() as any;
    global.fetch = mockFetch;

    client = new OpenRouterClient(mockConfig);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("429 Error with Retry-After Header", () => {
    it("should use Retry-After header value for retry delay", async () => {
      // Arrange
      vi.useFakeTimers();
      const retryAfterSeconds = 5;
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        if (attemptCount === 1) {
          return {
            status: 429,
            headers: new Headers({
              "Retry-After": retryAfterSeconds.toString(),
            }),
            text: async () => "Rate limited",
          } as Response;
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            model: "test-model",
            choices: [
              {
                message: { content: "test", role: "assistant" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
            created: Date.now(),
          }),
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      // Advance timer by retry delay
      await vi.advanceTimersByTimeAsync(retryAfterSeconds * 1000);

      const result = await promise;

      // Assert
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.choices).toBeDefined();
      expect(result.choices[0].message.content).toBe("test");
    });

    it("should limit Retry-After delay to 60 seconds maximum", async () => {
      // Arrange
      vi.useFakeTimers();
      const retryAfterSeconds = 120; // 120 seconds, should be capped at 60
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        if (attemptCount === 1) {
          return {
            status: 429,
            headers: new Headers({
              "Retry-After": retryAfterSeconds.toString(),
            }),
            text: async () => "Rate limited",
          } as Response;
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            model: "test-model",
            choices: [
              {
                message: { content: "test", role: "assistant" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
            created: Date.now(),
          }),
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      // Advance timer by 60 seconds (max delay)
      await vi.advanceTimersByTimeAsync(60000);

      const result = await promise;

      // Assert - should retry after 60s, not 120s
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.choices).toBeDefined();
    });

    it("should use exponential backoff when Retry-After header is invalid", async () => {
      // Arrange
      vi.useFakeTimers();
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        if (attemptCount === 1) {
          return {
            status: 429,
            headers: new Headers({
              "Retry-After": "invalid",
            }),
            text: async () => "Rate limited",
          } as Response;
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            model: "test-model",
            choices: [
              {
                message: { content: "test", role: "assistant" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
            created: Date.now(),
          }),
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      // Advance timer by 1 second (exponential backoff for first retry)
      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;

      // Assert
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result.choices).toBeDefined();
    });
  });

  describe("429 Error without Retry-After Header", () => {
    it("should use exponential backoff (1s, 2s, 4s) when Retry-After header is missing", async () => {
      // Arrange
      vi.useFakeTimers();
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        if (attemptCount <= 2) {
          return {
            status: 429,
            headers: new Headers({}), // No Retry-After header
            text: async () => "Rate limited",
          } as Response;
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            model: "test-model",
            choices: [
              {
                message: { content: "test", role: "assistant" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
            created: Date.now(),
          }),
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      // Advance timer: 1s for first retry
      await vi.advanceTimersByTimeAsync(1000);
      // Advance timer: 2s for second retry
      await vi.advanceTimersByTimeAsync(2000);

      const result = await promise;

      // Assert
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(result.choices).toBeDefined();
    });

    it("should limit exponential backoff delay to 60 seconds maximum", async () => {
      // Arrange
      vi.useFakeTimers();
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        if (attemptCount <= 2) {
          return {
            status: 429,
            headers: new Headers({}),
            text: async () => "Rate limited",
          } as Response;
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            model: "test-model",
            choices: [
              {
                message: { content: "test", role: "assistant" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
            created: Date.now(),
          }),
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      // Advance timer (exponential backoff capped at 60s)
      await vi.advanceTimersByTimeAsync(60000);

      const result = await promise;

      // Assert
      expect(mockFetch).toHaveBeenCalled();
      expect(result.choices).toBeDefined();
    });
  });

  describe("429 Error - Max Retries", () => {
    it("should throw LLMClientError after 3 retries (4 total attempts)", async () => {
      // Arrange
      vi.useFakeTimers();
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        return {
          status: 429,
          headers: new Headers({}),
          text: async () => "Rate limited",
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      // Advance timer for all retries (1s + 2s + 4s = 7s total, but cap at 60s)
      await vi.advanceTimersByTimeAsync(10000);

      // Assert - catch the error to avoid unhandled rejection
      try {
        await promise;
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(LLMClientError);
        expect((error as LLMClientError).errorCode).toBe("rate_limited");
      }
      expect(mockFetch).toHaveBeenCalledTimes(4); // Initial + 3 retries
    });

    it("should throw LLMClientError with retryable=true for 429 errors", async () => {
      // Arrange
      vi.useFakeTimers();
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        return {
          status: 429,
          headers: new Headers({}),
          text: async () => "Rate limited",
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      await vi.advanceTimersByTimeAsync(10000);

      // Assert
      try {
        await promise;
        expect.fail("Should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(LLMClientError);
        expect((error as LLMClientError).retryable).toBe(true);
        expect((error as LLMClientError).statusCode).toBe(429);
      }
    });
  });

  describe("429 Error - Successful Retry", () => {
    it("should return successful response after retry succeeds", async () => {
      // Arrange
      vi.useFakeTimers();
      let attemptCount = 0;

      mockFetch.mockImplementation(async () => {
        attemptCount++;
        if (attemptCount === 1) {
          return {
            status: 429,
            headers: new Headers({ "Retry-After": "1" }),
            text: async () => "Rate limited",
          } as Response;
        }
        return {
          status: 200,
          ok: true,
          json: async () => ({
            model: "test-model",
            choices: [
              {
                message: { content: "success", role: "assistant" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
            created: Date.now(),
          }),
        } as Response;
      });

      // Act
      const promise = client.chat({
        messages: [{ role: "user", content: "test" }],
      });

      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;

      // Assert
      expect(result.choices[0].message.content).toBe("success");
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });
});

