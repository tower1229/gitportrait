/**
 * OpenRouter Client - Dependency Injection Version
 *
 * OpenRouter API client with proper c.env dependency injection.
 * NO process.env - all configuration injected via constructor.
 *
 * Features:
 * - 300+ models support
 * - Smart routing for cost optimization
 * - Automatic failover
 * - SSE streaming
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
 * OpenRouter API request format
 */
interface OpenRouterRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  response_format?: { type: "json_object" | "text" };
  route?: string;
  user?: string;
}

/**
 * OpenRouter Client with Dependency Injection
 *
 * Usage:
 * ```typescript
 * const config: LLMConfig = {
 *   provider: "openrouter",
 *   apiKey: c.env.OPENROUTER_API_KEY,
 *   model: "openai/gpt-4.1-mini",
 * };
 * const client = new OpenRouterClient(config);
 * const response = await client.chat({ messages: [...] });
 * ```
 */
export class OpenRouterClient implements ILLMClient {
  private readonly config: LLMConfig;
  private readonly baseURL: string;

  constructor(config: LLMConfig) {
    // Validate config - fail fast
    if (!config.apiKey) {
      throw new LLMClientError(
        "OpenRouter API key is required",
        "openrouter",
        "missing_api_key",
        false
      );
    }

    this.config = config;
    this.baseURL = config.baseURL || DEFAULT_CONFIG.OPENROUTER_BASE_URL;
  }

  getProviderType(): LLMProviderType {
    return "openrouter";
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

    console.log(
      `[OpenRouter] Starting chat request to model: ${
        options.model || this.config.model
      }`
    );
    console.log(
      `[OpenRouter] Timeout: ${timeout}ms, Max tokens: ${options.max_tokens}, External signal: ${hasExternalSignal}`
    );

    const maxRetries = 3;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const request = this.buildRequest(options);

        console.log(
          `[OpenRouter] Sending request to ${this.baseURL}/chat/completions (attempt ${attempt + 1}/${maxRetries + 1})`
        );
        const response = await fetch(`${this.baseURL}/chat/completions`, {
          method: "POST",
          headers: this.buildHeaders(),
          body: JSON.stringify(request),
          signal: signal,
        });

        if (timeoutId) clearTimeout(timeoutId);
        console.log(`[OpenRouter] Response status: ${response.status}`);

        // Handle 429 rate limit errors with retry
        if (response.status === 429) {
          const retryAfter = response.headers.get("Retry-After");
          const timestamp = new Date().toISOString();
          let delayMs: number;
          let delaySource: string;

          if (retryAfter) {
            // Parse Retry-After header (seconds)
            const retryAfterSeconds = parseInt(retryAfter, 10);
            if (!isNaN(retryAfterSeconds) && retryAfterSeconds > 0) {
              delayMs = Math.min(retryAfterSeconds * 1000, 60000); // Max 60 seconds
              delaySource = `Retry-After header (${retryAfterSeconds}s)`;
            } else {
              // Invalid Retry-After, use exponential backoff
              delayMs = Math.min(1000 * Math.pow(2, attempt), 60000);
              delaySource = `exponential backoff (invalid Retry-After: ${retryAfter})`;
            }
          } else {
            // No Retry-After header, use exponential backoff (1s, 2s, 4s)
            delayMs = Math.min(1000 * Math.pow(2, attempt), 60000);
            delaySource = "exponential backoff (no Retry-After header)";
          }

          if (attempt < maxRetries) {
            console.log(
              `[OpenRouter] Rate limited (429) at ${timestamp}, ` +
                `retrying after ${delayMs}ms (${delaySource}), ` +
                `attempt ${attempt + 1}/${maxRetries + 1}`
            );
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue; // Retry
          } else {
            // Max retries reached
            const errorText = await response.text();
            const finalTimestamp = new Date().toISOString();
            console.error(
              `[OpenRouter] Rate limited (429) after ${maxRetries + 1} attempts, ` +
                `final attempt at ${finalTimestamp}, ` +
                `delay used: ${delayMs}ms (${delaySource})`
            );
            throw new LLMClientError(
              `OpenRouter API rate limited: ${response.status} - ${errorText}`,
              "openrouter",
              "rate_limited",
              true,
              response.status
            );
          }
        }

        if (!response.ok) {
          const errorText = await response.text();
          console.error(
            `[OpenRouter] API error: ${response.status} - ${errorText}`
          );
          throw new LLMClientError(
            `OpenRouter API error: ${response.status} - ${errorText}`,
            "openrouter",
            "api_error",
            this.isRetryableStatus(response.status),
            response.status
          );
        }

        const result = (await response.json()) as RawAPIResponse;
        console.log(`[OpenRouter] Request successful, model: ${result.model}`);
        return this.transformResponse(result);
      } catch (error) {
        if (timeoutId) clearTimeout(timeoutId);

        if ((error as Error).name === "AbortError") {
          throw new LLMClientError(
            `OpenRouter API timeout after ${timeout}ms`,
            "openrouter",
            "timeout",
            true
          );
        }

        if (error instanceof LLMClientError) {
          // If it's a 429 error and we haven't exhausted retries, continue retrying
          if (error.statusCode === 429 && attempt < maxRetries) {
            lastError = error;
            // Calculate delay for retry
            const delayMs = Math.min(1000 * Math.pow(2, attempt), 60000);
            console.log(
              `[OpenRouter] Retrying after ${delayMs}ms (attempt ${attempt + 1}/${maxRetries + 1})`
            );
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          throw error;
        }

        // For other errors, throw immediately
        throw new LLMClientError(
          `OpenRouter request failed: ${(error as Error).message}`,
          "openrouter",
          "network_error",
          true
        );
      }
    }

    // This should never be reached, but TypeScript needs it
    if (lastError) {
      throw lastError;
    }
    throw new LLMClientError(
      "OpenRouter request failed: Max retries exceeded",
      "openrouter",
      "max_retries_exceeded",
      true
    );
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
          `OpenRouter streaming error: ${response.status}`,
          "openrouter",
          "api_error",
          false,
          response.status
        );
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new LLMClientError(
          "Failed to get response stream reader",
          "openrouter",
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
              `OpenRouter streaming timeout after ${timeout}ms`,
              "openrouter",
              "timeout",
              true
            );
          }

          // 检查是否超过超时时间（额外保护，防止 AbortController 未触发）
          const elapsed = Date.now() - streamStartTime;
          if (elapsed > timeout) {
            controller.abort();
            throw new LLMClientError(
              `OpenRouter streaming timeout after ${elapsed}ms (limit: ${timeout}ms)`,
              "openrouter",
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
        `OpenRouter streaming failed: ${(error as Error).message}`,
        "openrouter",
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
   * Build OpenRouter request
   */
  private buildRequest(options: ChatOptions): OpenRouterRequest {
    const request: OpenRouterRequest = {
      model: options.model || this.config.model,
      messages: options.messages,
      temperature: options.temperature ?? DEFAULT_CONFIG.TEMPERATURE,
      max_tokens: options.max_tokens ?? DEFAULT_CONFIG.MAX_TOKENS,
      stream: options.stream ?? false,
      user: `${this.config.appName || DEFAULT_CONFIG.APP_NAME}-user`,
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
      "HTTP-Referer": "https://gitportrait.refined-x.workers.dev",
      "X-Title": this.config.appName || DEFAULT_CONFIG.APP_NAME,
    };
  }

  /**
   * Transform OpenRouter response to standard format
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
