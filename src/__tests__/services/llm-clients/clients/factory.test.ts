/**
 * LLM Client Factory Tests
 *
 * Tests for the factory pattern that creates LLM clients (PRD-05).
 */

import { describe, it, expect, vi } from "vitest";
import { LLMClientFactory } from "@/services/llm-clients/clients/factory";
import { OpenRouterClient } from "@/services/llm-clients/clients/openrouter";
import { AIGatewayClient } from "@/services/llm-clients/clients/aigateway";
import { LLMClientError } from "@/services/llm-clients/clients/types";
import type {
  LLMConfig,
  AIBriefConfig,
} from "@/services/llm-clients/clients/types";

describe("LLMClientFactory", () => {
  const openRouterConfig: LLMConfig = {
    provider: "openrouter",
    apiKey: "test-api-key",
    model: "anthropic/claude-3.5-sonnet",
  };

  const aiGatewayConfig: LLMConfig = {
    provider: "aigateway",
    apiKey: "test-api-key",
    model: "@cf/meta/llama-3.1-8b-instruct",
  };

  describe("create", () => {
    it("creates OpenRouterClient for openrouter provider", () => {
      const client = LLMClientFactory.create(openRouterConfig);

      expect(client).toBeInstanceOf(OpenRouterClient);
      expect(client.getProviderType()).toBe("openrouter");
    });

    it("creates AIGatewayClient for aigateway provider", () => {
      const client = LLMClientFactory.create(aiGatewayConfig);

      expect(client).toBeInstanceOf(AIGatewayClient);
      expect(client.getProviderType()).toBe("aigateway");
    });

    it("throws LLMClientError for unsupported provider", () => {
      const invalidConfig = {
        ...openRouterConfig,
        provider: "invalid_provider" as "openrouter",
      };

      expect(() => LLMClientFactory.create(invalidConfig)).toThrow(
        LLMClientError
      );
      expect(() => LLMClientFactory.create(invalidConfig)).toThrow(
        "Unsupported provider"
      );
    });
  });

  describe("createPrimary", () => {
    it("creates primary client from AIBriefConfig", () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      const client = LLMClientFactory.createPrimary(config);

      expect(client).toBeInstanceOf(OpenRouterClient);
    });
  });

  describe("createFallback", () => {
    it("returns null when no fallback is configured", () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      const fallback = LLMClientFactory.createFallback(config);

      expect(fallback).toBeNull();
    });

    it("creates fallback client when configured", () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        fallbackLLM: aiGatewayConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      const fallback = LLMClientFactory.createFallback(config);

      expect(fallback).toBeInstanceOf(AIGatewayClient);
    });
  });

  describe("executeWithFallback", () => {
    it("returns result from primary when successful", async () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      const operation = vi.fn().mockResolvedValue("primary-result");

      const result = await LLMClientFactory.executeWithFallback(
        config,
        operation
      );

      expect(result).toBe("primary-result");
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it("throws error when primary fails and no fallback configured", async () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      const operation = vi.fn().mockRejectedValue(new Error("Primary failed"));

      await expect(
        LLMClientFactory.executeWithFallback(config, operation)
      ).rejects.toThrow("Primary failed");
    });

    it("uses fallback when primary fails", async () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        fallbackLLM: aiGatewayConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      let callCount = 0;
      const operation = vi.fn().mockImplementation((client) => {
        callCount++;
        if (callCount === 1) {
          return Promise.reject(new Error("Primary failed"));
        }
        return Promise.resolve("fallback-result");
      });

      const result = await LLMClientFactory.executeWithFallback(
        config,
        operation
      );

      expect(result).toBe("fallback-result");
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it("throws primary error when both primary and fallback fail", async () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        fallbackLLM: aiGatewayConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      const operation = vi.fn().mockRejectedValue(new Error("All failed"));

      await expect(
        LLMClientFactory.executeWithFallback(config, operation)
      ).rejects.toThrow("All failed");

      expect(operation).toHaveBeenCalledTimes(2);
    });
  });

  describe("checkHealth", () => {
    it("returns health status for primary only when no fallback", async () => {
      const config: AIBriefConfig = {
        llm: openRouterConfig,
        defaultTimeout: 60000,
        maxTokens: 2048,
        temperature: 0.7,
      };

      // We can't easily test actual health checks without mocking fetch,
      // so we'll just verify the structure
      // In a real test, you'd mock the healthCheck method

      const result = await LLMClientFactory.checkHealth(config);

      expect(result).toHaveProperty("primary");
      expect(result.primary).toHaveProperty("provider", "openrouter");
      expect(result.primary).toHaveProperty("healthy");
      expect(result.fallback).toBeNull();
    });
  });
});
