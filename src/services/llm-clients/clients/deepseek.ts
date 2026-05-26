/**
 * DeepSeek Client - Dependency Injection Version
 *
 * OpenAI-compatible DeepSeek API client.
 * Supports thinking mode and JSON output.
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

interface DeepSeekRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  response_format?: { type: "json_object" | "text" };
  thinking?: { type: "enabled" | "disabled" };
  reasoning_effort?: string;
}

export class DeepSeekClient implements ILLMClient {
  private readonly config: LLMConfig;
  private readonly baseURL: string;

  constructor(config: LLMConfig) {
    if (!config.apiKey) {
      throw new LLMClientError(
        "DeepSeek API key is required",
        "deepseek",
        "missing_api_key",
        false
      );
    }

    this.config = config;
    this.baseURL = config.baseURL || DEFAULT_CONFIG.DEEPSEEK_BASE_URL;
  }

  getProviderType(): LLMProviderType {
    return "deepseek";
  }

  async chat(options: ChatOptions): Promise<ChatResponse> {
    const hasExternalSignal = !!options.signal;
    const internalController = hasExternalSignal ? null : new AbortController();
    const signal = options.signal || internalController!.signal;

    const timeout =
      options.timeout || this.config.timeout || DEFAULT_CONFIG.TIMEOUT;
    const timeoutId = internalController
      ? setTimeout(() => internalController.abort(), timeout)
      : undefined;

    const maxRetries = 3;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const request = this.buildRequest(options);

        const response = await fetch(`${this.baseURL}/chat/completions`, {
          method: "POST",
          headers: this.buildHeaders(),
          body: JSON.stringify(request),
          signal,
        });

        if (timeoutId) clearTimeout(timeoutId);

        if (response.status === 429 && attempt < maxRetries) {
          const retryAfter = response.headers.get("Retry-After");
          const delayMs = retryAfter
            ? Math.min(parseInt(retryAfter, 10) * 1000, 60000)
            : Math.min(1000 * Math.pow(2, attempt), 60000);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        if (!response.ok) {
          const errorText = await response.text();
          throw new LLMClientError(
            `DeepSeek API error: ${response.status} - ${errorText}`,
            "deepseek",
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
          if (hasExternalSignal) {
            throw new LLMClientError(
              "DeepSeek request aborted",
              "deepseek",
              "aborted",
              false
            );
          }
          throw new LLMClientError(
            `DeepSeek API timeout after ${timeout}ms`,
            "deepseek",
            "timeout",
            true
          );
        }

        if (error instanceof LLMClientError) {
          if (
            error.retryable &&
            error.statusCode !== 401 &&
            attempt < maxRetries
          ) {
            const delayMs = Math.min(1000 * Math.pow(2, attempt), 60000);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          throw error;
        }

        throw new LLMClientError(
          `DeepSeek request failed: ${(error as Error).message}`,
          "deepseek",
          "network_error",
          true
        );
      }
    }

    throw new LLMClientError(
      "DeepSeek request failed: Max retries exceeded",
      "deepseek",
      "max_retries_exceeded",
      true
    );
  }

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

      if (!response.ok) {
        throw new LLMClientError(
          `DeepSeek streaming error: ${response.status}`,
          "deepseek",
          "api_error",
          false,
          response.status
        );
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new LLMClientError(
          "Failed to get response stream reader",
          "deepseek",
          "stream_error",
          false
        );
      }

      const decoder = new TextDecoder();
      let buffer = "";

      try {
        while (true) {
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
        `DeepSeek streaming failed: ${(error as Error).message}`,
        "deepseek",
        "stream_error",
        false
      );
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.chat({
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 5,
        timeout: 5000,
        thinking: { type: "disabled" },
      });
      return true;
    } catch {
      return false;
    }
  }

  private buildRequest(options: ChatOptions): DeepSeekRequest {
    const request: DeepSeekRequest = {
      model: options.model || this.config.model,
      messages: options.messages,
      temperature: options.temperature ?? DEFAULT_CONFIG.TEMPERATURE,
      max_tokens: options.max_tokens ?? DEFAULT_CONFIG.MAX_TOKENS,
      stream: options.stream ?? false,
    };

    if (options.response_format) {
      request.response_format = options.response_format;
    }

    if (options.thinking) {
      request.thinking = options.thinking;
    }

    if (options.reasoning_effort) {
      request.reasoning_effort = options.reasoning_effort;
    }

    return request;
  }

  private buildHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.apiKey}`,
      "Content-Type": "application/json",
    };
  }

  private extractMessageContent(message: RawChoice["message"]): string {
    const content = message.content?.trim() ?? "";
    if (content) {
      return content;
    }

    // Thinking mode may leave content empty when max_tokens is exhausted by reasoning.
    const reasoning = message.reasoning_content?.trim() ?? "";
    return reasoning;
  }

  private transformResponse(response: RawAPIResponse): ChatResponse {
    return {
      choices: response.choices.map((choice: RawChoice) => ({
        message: {
          content: this.extractMessageContent(choice.message),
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

  private transformStreamChunk(chunk: RawStreamChunk): StreamChunk {
    return {
      choices: chunk.choices.map((choice: RawStreamChoice) => ({
        delta: {
          content:
            choice.delta?.content || choice.delta?.reasoning_content || undefined,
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

  private isRetryableStatus(status: number): boolean {
    return [408, 429, 500, 502, 503, 504].includes(status);
  }
}
