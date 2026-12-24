/**
 * Image Client Factory Tests
 *
 * Tests for the factory pattern that creates Image clients (PRD-06).
 */

import { describe, it, expect, vi } from "vitest";
import {
  ImageClientFactory,
  ImageConfigFactory,
} from "@/services/portrait/image-clients/image-factory";
import { OpenRouterImageClient } from "@/services/portrait/image-clients/openrouter-image";
import { AIGatewayImageClient } from "@/services/portrait/image-clients/aigateway-image";
import { ImageClientError } from "@/services/portrait/image-clients/image-types";
import type {
  ImageConfig,
  AIImageConfig,
} from "@/services/portrait/image-clients/image-types";

describe("ImageClientFactory", () => {
  const openRouterConfig: ImageConfig = {
    provider: "openrouter",
    apiKey: "test-api-key",
    model: "google/gemini-3-pro-image-preview",
  };

  const aiGatewayConfig: ImageConfig = {
    provider: "aigateway",
    apiKey: "test-api-key",
    model: "google/gemini-3-pro-image-preview",
  };

  describe("create", () => {
    it("creates OpenRouterImageClient for openrouter provider", () => {
      const client = ImageClientFactory.create(openRouterConfig);

      expect(client).toBeInstanceOf(OpenRouterImageClient);
      expect(client.getProviderType()).toBe("openrouter");
    });

    it("creates AIGatewayImageClient for aigateway provider", () => {
      const client = ImageClientFactory.create(aiGatewayConfig);

      expect(client).toBeInstanceOf(AIGatewayImageClient);
      expect(client.getProviderType()).toBe("aigateway");
    });

    it("throws ImageClientError for unsupported provider", () => {
      const invalidConfig = {
        ...openRouterConfig,
        provider: "invalid_provider" as "openrouter",
      };

      expect(() => ImageClientFactory.create(invalidConfig)).toThrow(
        ImageClientError
      );
      expect(() => ImageClientFactory.create(invalidConfig)).toThrow(
        "Unsupported provider"
      );
    });
  });

  describe("createPrimary", () => {
    it("creates primary client from AIImageConfig", () => {
      const config: AIImageConfig = {
        image: openRouterConfig,
        defaultTimeout: 60000,
      };

      const client = ImageClientFactory.createPrimary(config);

      expect(client).toBeInstanceOf(OpenRouterImageClient);
    });
  });

  describe("createFallback", () => {
    it("returns null when no fallback is configured", () => {
      const config: AIImageConfig = {
        image: openRouterConfig,
        defaultTimeout: 60000,
      };

      const fallback = ImageClientFactory.createFallback(config);

      expect(fallback).toBeNull();
    });

    it("creates fallback client when configured", () => {
      const config: AIImageConfig = {
        image: openRouterConfig,
        fallbackImage: aiGatewayConfig,
        defaultTimeout: 60000,
      };

      const fallback = ImageClientFactory.createFallback(config);

      expect(fallback).toBeInstanceOf(AIGatewayImageClient);
    });
  });

  describe("executeWithFallback", () => {
    it("returns result from primary when successful", async () => {
      const config: AIImageConfig = {
        image: openRouterConfig,
        defaultTimeout: 60000,
      };

      const operation = vi.fn().mockResolvedValue({
        base64: "test-base64",
        mimeType: "image/png",
      });

      const result = await ImageClientFactory.executeWithFallback(
        config,
        operation
      );

      expect(result).toEqual({ base64: "test-base64", mimeType: "image/png" });
      expect(operation).toHaveBeenCalledTimes(1);
    });

    it("throws error when primary fails and no fallback configured", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const config: AIImageConfig = {
        image: openRouterConfig,
        defaultTimeout: 60000,
      };

      const operation = vi.fn().mockRejectedValue(new Error("Primary failed"));

      await expect(
        ImageClientFactory.executeWithFallback(config, operation)
      ).rejects.toThrow("Primary failed");
      errorSpy.mockRestore();
    });

    it("uses fallback when primary fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const config: AIImageConfig = {
        image: openRouterConfig,
        fallbackImage: aiGatewayConfig,
        defaultTimeout: 60000,
      };

      let callCount = 0;
      const operation = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.reject(new Error("Primary failed"));
        }
        return Promise.resolve({
          base64: "fallback-base64",
          mimeType: "image/png",
        });
      });

      const result = await ImageClientFactory.executeWithFallback(
        config,
        operation
      );

      expect(result).toEqual({
        base64: "fallback-base64",
        mimeType: "image/png",
      });
      expect(operation).toHaveBeenCalledTimes(2);
      errorSpy.mockRestore();
    });

    it("throws primary error when both primary and fallback fail", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const config: AIImageConfig = {
        image: openRouterConfig,
        fallbackImage: aiGatewayConfig,
        defaultTimeout: 60000,
      };

      const operation = vi.fn().mockRejectedValue(new Error("All failed"));

      await expect(
        ImageClientFactory.executeWithFallback(config, operation)
      ).rejects.toThrow("All failed");

      expect(operation).toHaveBeenCalledTimes(2);
      errorSpy.mockRestore();
    });
  });

  describe("checkHealth", () => {
    it("returns health status for primary only when no fallback", async () => {
      const config: AIImageConfig = {
        image: openRouterConfig,
        defaultTimeout: 60000,
      };

      const result = await ImageClientFactory.checkHealth(config);

      expect(result).toHaveProperty("primary");
      expect(result.primary).toHaveProperty("provider", "openrouter");
      expect(result.primary).toHaveProperty("healthy");
      expect(result.fallback).toBeNull();
    });

    it("returns health status for both primary and fallback", async () => {
      const config: AIImageConfig = {
        image: openRouterConfig,
        fallbackImage: aiGatewayConfig,
        defaultTimeout: 60000,
      };

      const result = await ImageClientFactory.checkHealth(config);

      expect(result.primary.provider).toBe("openrouter");
      expect(result.fallback).not.toBeNull();
      expect(result.fallback?.provider).toBe("aigateway");
    });
  });
});

describe("ImageConfigFactory", () => {
  describe("createConfig", () => {
    it("creates config with OpenRouter as primary when available", () => {
      const bindings = {
        OPENROUTER_API_KEY: "openrouter-key",
        AI_GATEWAY_API_KEY: "gateway-key",
      };

      const config = ImageConfigFactory.createConfig(bindings);

      expect(config.image.provider).toBe("openrouter");
      expect(config.image.apiKey).toBe("openrouter-key");
      expect(config.fallbackImage?.provider).toBe("aigateway");
      expect(config.fallbackImage?.apiKey).toBe("gateway-key");
    });

    it("creates config with AI Gateway as primary when OpenRouter not available", () => {
      const bindings = {
        AI_GATEWAY_API_KEY: "gateway-key",
      };

      const config = ImageConfigFactory.createConfig(bindings);

      expect(config.image.provider).toBe("aigateway");
      expect(config.image.apiKey).toBe("gateway-key");
      expect(config.fallbackImage).toBeUndefined();
    });

    it("throws error when no API key is configured", () => {
      const bindings = {};

      expect(() => ImageConfigFactory.createConfig(bindings)).toThrow(
        ImageClientError
      );
      expect(() => ImageConfigFactory.createConfig(bindings)).toThrow(
        "No image generation API key configured"
      );
    });

    it("uses custom model when provided", () => {
      const bindings = {
        OPENROUTER_API_KEY: "openrouter-key",
        IMAGE_MODEL: "custom-model",
      };

      const config = ImageConfigFactory.createConfig(bindings);

      expect(config.image.model).toBe("custom-model");
    });

    it("uses custom timeout when provided", () => {
      const bindings = {
        OPENROUTER_API_KEY: "openrouter-key",
        IMAGE_GENERATION_TIMEOUT: "90000",
      };

      const config = ImageConfigFactory.createConfig(bindings);

      expect(config.defaultTimeout).toBe(90000);
      expect(config.image.timeout).toBe(90000);
    });

    it("passes APP_URL as appReferer for OpenRouter config", () => {
      const config = ImageConfigFactory.createConfig({
        OPENROUTER_API_KEY: "openrouter-key",
        APP_URL: "https://gitportrait.example.com",
      });

      expect(config.image.appReferer).toBe("https://gitportrait.example.com");
    });
  });
});

