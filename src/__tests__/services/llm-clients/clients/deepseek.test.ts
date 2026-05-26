import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DeepSeekClient } from "@/services/llm-clients/clients/deepseek";
import { LLMClientError } from "@/services/llm-clients/clients/types";
import type { LLMConfig } from "@/services/llm-clients/clients/types";

global.fetch = vi.fn();

describe("DeepSeekClient", () => {
  let client: DeepSeekClient;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    global.fetch = mockFetch;

    const config: LLMConfig = {
      provider: "deepseek",
      apiKey: "test-deepseek-key",
      model: "deepseek-v4-flash",
      baseURL: "https://api.deepseek.com",
    };

    client = new DeepSeekClient(config);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("retries on 429 and succeeds", async () => {
    vi.useFakeTimers();
    let attempts = 0;

    mockFetch.mockImplementation(async () => {
      attempts++;
      if (attempts === 1) {
        return {
          status: 429,
          headers: new Headers({ "Retry-After": "1" }),
          text: async () => "rate limited",
        } as Response;
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: "deepseek-v4-flash",
          choices: [{ message: { content: "ok", role: "assistant" } }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          created: Date.now(),
        }),
      } as Response;
    });

    const promise = client.chat({
      messages: [{ role: "user", content: "hello" }],
      thinking: { type: "disabled" },
    });

    await vi.advanceTimersByTimeAsync(1000);
    const response = await promise;

    expect(response.choices[0]?.message?.content).toBe("ok");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry on 401", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "Unauthorized",
    } as Response);

    await expect(
      client.chat({ messages: [{ role: "user", content: "hello" }] })
    ).rejects.toMatchObject({
      statusCode: 401,
      retryable: false,
    } satisfies Partial<LLMClientError>);

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("passes thinking and json response_format in request body", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        model: "deepseek-v4-flash",
        choices: [{ message: { content: "{}", role: "assistant" } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        created: Date.now(),
      }),
    } as Response);

    await client.chat({
      messages: [{ role: "user", content: "json" }],
      response_format: { type: "json_object" },
      thinking: { type: "disabled" },
      reasoning_effort: undefined,
    });

    const body = JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body));
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.thinking).toEqual({ type: "disabled" });
  });

  it("falls back to reasoning_content when content is empty", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        model: "deepseek-v4-pro",
        choices: [
          {
            message: {
              content: "",
              reasoning_content: "Final insight text from reasoning",
              role: "assistant",
            },
            finish_reason: "length",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1024, total_tokens: 1025 },
        created: Date.now(),
      }),
    } as Response);

    const response = await client.chat({
      messages: [{ role: "user", content: "insight" }],
      thinking: { type: "enabled" },
    });

    expect(response.choices[0]?.message?.content).toBe(
      "Final insight text from reasoning"
    );
  });
});
