import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiImageClient } from "@/services/portrait/image-clients/gemini-image";
import { OpenRouterImageClient } from "@/services/portrait/image-clients/openrouter-image";
import { AIGatewayImageClient } from "@/services/portrait/image-clients/aigateway-image";
import {
  ImageClientFactory,
  ImageConfigFactory,
} from "@/services/portrait/image-clients/image-factory";
import {
  IMAGE_DEFAULT_CONFIG,
  ImageClientError,
} from "@/services/portrait/image-clients/image-types";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GeminiImageClient", () => {
  it("throws missing_api_key when constructed without apiKey", () => {
    expect(
      () => new GeminiImageClient({ provider: "gemini", apiKey: "" })
    ).toThrowError(ImageClientError);

    try {
      new GeminiImageClient({ provider: "gemini", apiKey: "" });
    } catch (error) {
      expect(error).toBeInstanceOf(ImageClientError);
      expect(error).toMatchObject({
        provider: "gemini",
        errorCode: "missing_api_key",
        retryable: false,
      });
    }
  });

  it("extracts inlineData image and normalizes model prefix", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: "Generated portrait" },
                  {
                    inlineData: {
                      mimeType: "image/png",
                      data: "YWJjMTIz",
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const client = new GeminiImageClient({
      provider: "gemini",
      apiKey: "gemini-secret",
      model: "google/gemini-3.1-flash-image-preview",
    });

    const result = await client.generateImage({
      prompt: "cinematic portrait",
      aspectRatio: "1:1",
    });

    expect(result).toEqual({ base64: "YWJjMTIz", mimeType: "image/png" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `${IMAGE_DEFAULT_CONFIG.GEMINI_BASE_URL}/models/gemini-3.1-flash-image-preview:generateContent`
    );
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "gemini-secret"
    );
  });

  it("marks HTTP 500 as retryable and HTTP 400 as non-retryable", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = new GeminiImageClient({
      provider: "gemini",
      apiKey: "gemini-secret",
    });

    fetchMock.mockResolvedValueOnce(new Response("Internal Server Error", { status: 500 }));
    await expect(client.generateImage({ prompt: "test" })).rejects.toMatchObject({
      name: "ImageClientError",
      provider: "gemini",
      errorCode: "api_error",
      retryable: true,
      statusCode: 500,
    });

    fetchMock.mockResolvedValueOnce(new Response("Bad Request", { status: 400 }));
    await expect(client.generateImage({ prompt: "test" })).rejects.toMatchObject({
      name: "ImageClientError",
      provider: "gemini",
      errorCode: "api_error",
      retryable: false,
      statusCode: 400,
    });
    errorSpy.mockRestore();
  });

  it("throws no_image_data when response contains no inlineData", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "only text" }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const client = new GeminiImageClient({
      provider: "gemini",
      apiKey: "gemini-secret",
    });

    await expect(client.generateImage({ prompt: "test" })).rejects.toMatchObject({
      name: "ImageClientError",
      provider: "gemini",
      errorCode: "no_image_data",
      retryable: true,
    });
  });

  it("keeps the Gemini deadline active while the response body is loading", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementationOnce(async (_, options) => ({
        ok: true,
        json: () => new Promise((_, reject) => {
          options?.signal?.addEventListener("abort", () => reject(new DOMException("Timeout", "AbortError")));
        }),
      } as Response));
      const client = new GeminiImageClient({ provider: "gemini", apiKey: "test", timeout: 100 });
      const result = expect(client.generateImage({ prompt: "test" })).rejects.toMatchObject({ errorCode: "timeout" });
      await vi.advanceTimersByTimeAsync(101);
      await result;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("throws timeout error when fetch aborts", async () => {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    fetchMock.mockRejectedValueOnce(abortErr);

    const client = new GeminiImageClient({
      provider: "gemini",
      apiKey: "gemini-secret",
      timeout: 100,
    });

    await expect(client.generateImage({ prompt: "test" })).rejects.toMatchObject({
      name: "ImageClientError",
      provider: "gemini",
      errorCode: "timeout",
      retryable: true,
    });
  });

  it("rejects unsupported MIME types such as image/svg+xml", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: "image/svg+xml",
                      data: "PHN2Zz48L3N2Zz4=",
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const client = new GeminiImageClient({
      provider: "gemini",
      apiKey: "gemini-secret",
    });

    await expect(client.generateImage({ prompt: "test" })).rejects.toMatchObject({
      name: "ImageClientError",
      provider: "gemini",
      errorCode: "unsupported_mime_type",
      retryable: true,
    });
  });
});

describe("OpenRouterImageClient and AIGatewayImageClient", () => {
  it("extracts multimodal content[].image_url from OpenRouter and sends Referer/X-Title headers", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: [
                  { type: "text", text: "Here is your portrait" },
                  {
                    type: "image_url",
                    image_url: { url: "data:image/png;base64,bXVsdGltb2RhbA==" },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const client = new OpenRouterImageClient({
      provider: "openrouter",
      apiKey: "or-key",
      appReferer: "https://gitportrait.example.com",
    });

    const result = await client.generateImage({ prompt: "noir portrait" });
    expect(result).toEqual({
      mimeType: "image/png",
      base64: "bXVsdGltb2RhbA==",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${IMAGE_DEFAULT_CONFIG.OPENROUTER_BASE_URL}/chat/completions`);
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer or-key");
    expect(headers["HTTP-Referer"]).toBe("https://gitportrait.example.com");
    expect(headers["X-Title"]).toBe(IMAGE_DEFAULT_CONFIG.APP_NAME);
  });

  it("omits HTTP-Referer for OpenRouter when appReferer is not configured", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: [
                  {
                    type: "image_url",
                    image_url: { url: "data:image/png;base64,bXVsdGltb2RhbA==" },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const client = new OpenRouterImageClient({
      provider: "openrouter",
      apiKey: "or-key",
    });

    await client.generateImage({ prompt: "noir portrait" });
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers["HTTP-Referer"]).toBeUndefined();
    expect(headers["X-Title"]).toBe(IMAGE_DEFAULT_CONFIG.APP_NAME);
  });

  it("extracts legacy images[].image_url from AIGateway without HTTP-Referer or X-Title headers", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                images: [
                  {
                    image_url: { url: "data:image/jpeg;base64,bGVnYWN5anBn" },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const client = new AIGatewayImageClient({
      provider: "aigateway",
      apiKey: "gw-key",
    });

    const result = await client.generateImage({ prompt: "amber portrait" });
    expect(result).toEqual({
      mimeType: "image/jpeg",
      base64: "bGVnYWN5anBn",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${IMAGE_DEFAULT_CONFIG.AIGATEWAY_BASE_URL}/chat/completions`);
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer gw-key");
    expect(headers["HTTP-Referer"]).toBeUndefined();
    expect(headers["X-Title"]).toBeUndefined();
  });

  it("handles HTTP errors, payload error objects, and missing image responses", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const openRouter = new OpenRouterImageClient({
      provider: "openrouter",
      apiKey: "or-key",
    });

    fetchMock.mockResolvedValueOnce(new Response("Rate Limited", { status: 429 }));
    await expect(openRouter.generateImage({ prompt: "test" })).rejects.toMatchObject({
      provider: "openrouter",
      errorCode: "api_error",
      retryable: true,
      statusCode: 429,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: "Quota exceeded", code: "quota_exceeded" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    await expect(openRouter.generateImage({ prompt: "test" })).rejects.toMatchObject({
      provider: "openrouter",
      errorCode: "quota_exceeded",
      retryable: false,
    });

    const gateway = new AIGatewayImageClient({
      provider: "aigateway",
      apiKey: "gw-key",
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { role: "assistant", content: "text only" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    await expect(gateway.generateImage({ prompt: "test" })).rejects.toMatchObject({
      provider: "aigateway",
      errorCode: "no_image_in_response",
      retryable: true,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: [
                  {
                    type: "image_url",
                    image_url: { url: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    await expect(openRouter.generateImage({ prompt: "test" })).rejects.toMatchObject({
      provider: "openrouter",
      errorCode: "no_image_in_response",
      retryable: true,
    });
    errorSpy.mockRestore();
  });
});

describe("3-provider fallback chain (Gemini -> OpenRouter -> AI Gateway)", () => {
  it("falls back from Gemini failure to OpenRouter failure to AI Gateway success", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const config = ImageConfigFactory.createConfig({
      GEMINI_API_KEY: "gemini-key",
      OPENROUTER_API_KEY: "openrouter-key",
      AI_GATEWAY_API_KEY: "gateway-key",
    });

    expect(config.image.provider).toBe("gemini");
    expect(config.fallbackImages?.map((p) => p.provider)).toEqual([
      "openrouter",
      "aigateway",
    ]);

    // 1. Gemini fails with 500
    fetchMock.mockResolvedValueOnce(new Response("Gemini down", { status: 500 }));
    // 2. OpenRouter fails with 502
    fetchMock.mockResolvedValueOnce(new Response("OpenRouter down", { status: 502 }));
    // 3. AI Gateway succeeds
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [
                  {
                    type: "image_url",
                    image_url: { url: "data:image/png;base64,Z2F0ZXdheV9vaw==" },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await ImageClientFactory.executeWithFallback(config, (client) =>
      client.generateImage({ prompt: "cinema still", aspectRatio: "1:1" })
    );

    expect(result).toEqual({
      mimeType: "image/png",
      base64: "Z2F0ZXdheV9vaw==",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      IMAGE_DEFAULT_CONFIG.GEMINI_BASE_URL
    );
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      IMAGE_DEFAULT_CONFIG.OPENROUTER_BASE_URL
    );
    expect(String(fetchMock.mock.calls[2][0])).toContain(
      IMAGE_DEFAULT_CONFIG.AIGATEWAY_BASE_URL
    );
    for (const [, init] of fetchMock.mock.calls.slice(1)) {
      const request = JSON.parse(String(init?.body));
      expect(request.messages).toEqual([{ role: "user", content: "cinema still" }]);
      expect(request.image_config.aspect_ratio).toBe("1:1");
    }
    errorSpy.mockRestore();
  });

  it("rethrows the original Gemini error when all 3 providers fail", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const config = ImageConfigFactory.createConfig({
      GEMINI_API_KEY: "gemini-key",
      OPENROUTER_API_KEY: "openrouter-key",
      AI_GATEWAY_API_KEY: "gateway-key",
    });

    fetchMock
      .mockResolvedValueOnce(new Response("Gemini error", { status: 500 }))
      .mockResolvedValueOnce(new Response("OpenRouter error", { status: 502 }))
      .mockResolvedValueOnce(new Response("Gateway error", { status: 503 }));

    await expect(
      ImageClientFactory.executeWithFallback(config, (client) =>
        client.generateImage({ prompt: "cinema still" })
      )
    ).rejects.toMatchObject({
      provider: "gemini",
      errorCode: "api_error",
      statusCode: 500,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    errorSpy.mockRestore();
  });
});
