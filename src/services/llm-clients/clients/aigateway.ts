/**
 * AI Gateway Client - Dependency Injection Version
 *
 * Vercel AI Gateway client with proper c.env dependency injection.
 * OpenAI-compatible interface for multiple model providers.
 * NO process.env - all configuration injected via constructor.
 */

import type {
  ILLMClient,
  LLMConfig,
  ChatOptions,
  ChatResponse,
  StreamChunk,
  LLMProviderType,
  RawAPIResponse,
  RawStreamChunk,
  RawChoice,
  RawStreamChoice,
} from "./types";
import { DEFAULT_CONFIG, LLMClientError } from "./types";

/**
 * AI Gateway Client with Dependency Injection
 *
 * Usage:
 * ```typescript
 * const config: LLMConfig = {
 *   provider: "aigateway",
 *   apiKey: c.env.AI_GATEWAY_API_KEY,
 *   model: "openai/gpt-4.1-mini",
 * };
 * const client = new AIGatewayClient(config);
 * const response = await client.chat({ messages: [...] });
 * ```
 */
export class AIGatewayClient implements ILLMClient {
  private readonly config: LLMConfig;
  private readonly baseURL: string;

  constructor(config: LLMConfig) {
    // Validate config - fail fast
    if (!config.apiKey) {
      throw new LLMClientError(
        "AI Gateway API key is required",
        "aigateway",
        "missing_api_key",
        false
      );
    }

    this.config = config;
    this.baseURL = config.baseURL || DEFAULT_CONFIG.AIGATEWAY_BASE_URL;
  }

  getProviderType(): LLMProviderType {
    return "aigateway";
  }

  /**
   * Execute chat completion
   */
  async chat(options: ChatOptions): Promise<ChatResponse> {
    // 优先使用外部 signal，如果没有则创建内部 signal
    const hasExternalSignal = !!options.signal;
    const internalController = hasExternalSignal ? null : new AbortController();
    const signal = options.signal || internalController!.signal;

    const timeout =
      options.timeout || this.config.timeout || DEFAULT_CONFIG.TIMEOUT;
    // 只在没有外部 signal 时设置内部超时
    const timeoutId = internalController
      ? setTimeout(() => internalController.abort(), timeout)
      : undefined;

    try {
      const request = this.buildRequest(options);

      const response = await fetch(`${this.baseURL}/chat/completions`, {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify(request),
        signal: signal,
      });

      if (timeoutId) clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new LLMClientError(
          `AI Gateway API error: ${response.status} - ${errorText}`,
          "aigateway",
          "api_error",
          this.isRetryableStatus(response.status),
          response.status
        );
      }

      const result = (await response.json()) as RawAPIResponse;
      return this.transformResponse(result);
    } catch (error) {
      if (timeoutId) clearTimeout(timeoutId);

      if ((error as Error).name === "AbortError") {
        throw new LLMClientError(
          `AI Gateway API timeout after ${timeout}ms`,
          "aigateway",
          "timeout",
          true
        );
      }

      if (error instanceof LLMClientError) {
        throw error;
      }

      throw new LLMClientError(
        `AI Gateway request failed: ${(error as Error).message}`,
        "aigateway",
        "network_error",
        true
      );
    }
  }

  /**
   * Execute streaming chat completion
   */
  async *chatStream(
    options: ChatOptions
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const controller = new AbortController();
    const timeout =
      options.timeout || this.config.timeout || DEFAULT_CONFIG.TIMEOUT;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const request = this.buildRequest({ ...options, stream: true });

      const response = await fetch(`${this.baseURL}/chat/completions`, {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify(request),
        signal: controller.signal,
      });

      // 不清除超时定时器，让它在流式读取过程中继续工作
      // clearTimeout(timeoutId);

      if (!response.ok) {
        throw new LLMClientError(
          `AI Gateway streaming error: ${response.status}`,
          "aigateway",
          "api_error",
          false,
          response.status
        );
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new LLMClientError(
          "Failed to get response stream reader",
          "aigateway",
          "stream_error",
          false
        );
      }

      const decoder = new TextDecoder();
      let buffer = "";
      const streamStartTime = Date.now();

      try {
        while (true) {
          // 检查超时（在流式读取过程中也要检查）
          if (controller.signal.aborted) {
            throw new LLMClientError(
              `AI Gateway streaming timeout after ${timeout}ms`,
              "aigateway",
              "timeout",
              true
            );
          }

          // 检查是否超过超时时间（额外保护，防止 AbortController 未触发）
          const elapsed = Date.now() - streamStartTime;
          if (elapsed > timeout) {
            controller.abort();
            throw new LLMClientError(
              `AI Gateway streaming timeout after ${elapsed}ms (limit: ${timeout}ms)`,
              "aigateway",
              "timeout",
              true
            );
          }

          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const data = line.slice(6).trim();
              if (data === "[DONE]") {
                return;
              }

              try {
                const parsed = JSON.parse(data);
                yield this.transformStreamChunk(parsed);
              } catch {
                // Skip malformed chunks
                continue;
              }
            }
          }
        }
      } finally {
        reader.releaseLock();
        clearTimeout(timeoutId);
      }
    } catch (error) {
      clearTimeout(timeoutId);

      if (error instanceof LLMClientError) {
        throw error;
      }

      throw new LLMClientError(
        `AI Gateway streaming failed: ${(error as Error).message}`,
        "aigateway",
        "stream_error",
        false
      );
    }
  }

  /**
   * Health check - verify API connectivity
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.chat({
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 5,
        timeout: 5000,
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Build request body
   */
  private buildRequest(options: ChatOptions): Record<string, unknown> {
    const request: Record<string, unknown> = {
      model: options.model || this.config.model,
      messages: options.messages,
      temperature: options.temperature ?? DEFAULT_CONFIG.TEMPERATURE,
      max_tokens: options.max_tokens ?? DEFAULT_CONFIG.MAX_TOKENS,
      stream: options.stream ?? false,
    };

    if (options.response_format) {
      request.response_format = options.response_format;
    }

    return request;
  }

  /**
   * Build request headers
   */
  private buildHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.apiKey}`,
      "Content-Type": "application/json",
    };
  }

  /**
   * Transform response to standard format
   */
  private transformResponse(response: RawAPIResponse): ChatResponse {
    return {
      choices: response.choices.map((choice: RawChoice) => ({
        message: {
          content: choice.message.content,
          role: choice.message.role,
        },
        finish_reason: choice.finish_reason,
      })),
      usage: {
        prompt_tokens: response.usage?.prompt_tokens || 0,
        completion_tokens: response.usage?.completion_tokens || 0,
        total_tokens: response.usage?.total_tokens || 0,
      },
      model: response.model,
      created: response.created || 0,
    };
  }

  /**
   * Transform stream chunk to standard format
   */
  private transformStreamChunk(chunk: RawStreamChunk): StreamChunk {
    return {
      choices: chunk.choices.map((choice: RawStreamChoice) => ({
        delta: {
          content: choice.delta?.content,
          role: choice.delta?.role,
        },
        finish_reason: choice.finish_reason,
      })),
      usage: chunk.usage
        ? {
            prompt_tokens: chunk.usage.prompt_tokens,
            completion_tokens: chunk.usage.completion_tokens,
            total_tokens: chunk.usage.total_tokens,
          }
        : undefined,
      model: chunk.model,
    };
  }

  /**
   * Check if status code is retryable
   */
  private isRetryableStatus(status: number): boolean {
    return [408, 429, 500, 502, 503, 504].includes(status);
  }
}
