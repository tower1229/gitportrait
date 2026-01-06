/**
 * Dynamic Cover Rendering Service Unit Tests
 *
 * Tests for createRenderingService function.
 * Based on PRD: 动态封面功能 (2026-01-06-dynamic-cover-image-prd.md)
 *
 * Behaviors tested:
 * - BE-21: Render URL includes hideBanner parameter
 * - BE-22: Viewport set to 1080x1600 with deviceScaleFactor 2
 * - BE-23: Navigation uses networkidle0 with 25s timeout
 * - BE-24: Wait 500ms after navigation
 * - BE-25: Screenshot uses fullPage and png type
 * - BE-26: R2 upload path format
 * - BE-27: Image URL includes version parameter
 * - BE-28: Navigation error returns failure
 * - BE-29: Browser cleanup in finally block
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRenderingService } from "@/services/dynamic-cover/rendering-service";
import type { Browser, Page } from "@/shared/types/platform/bindings";

// Mock types
interface MockPage {
  setViewport: ReturnType<typeof vi.fn>;
  goto: ReturnType<typeof vi.fn>;
  waitForTimeout: ReturnType<typeof vi.fn>;
  screenshot: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

interface MockBrowserInstance {
  newPage: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

interface MockBrowser {
  launch: ReturnType<typeof vi.fn>;
}

interface MockR2 {
  put: ReturnType<typeof vi.fn>;
}

describe("createRenderingService", () => {
  let mockBrowser: MockBrowser;
  let mockBrowserInstance: MockBrowserInstance;
  let mockPage: MockPage;
  let mockR2: MockR2;
  let config: { appUrl: string; r2PublicUrl: string };

  beforeEach(() => {
    // Setup mock page
    mockPage = {
      setViewport: vi.fn().mockResolvedValue(undefined),
      goto: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      screenshot: vi.fn().mockResolvedValue(new ArrayBuffer(100)),
      close: vi.fn().mockResolvedValue(undefined),
    };

    // Setup mock browser instance
    mockBrowserInstance = {
      newPage: vi.fn().mockResolvedValue(mockPage),
      close: vi.fn().mockResolvedValue(undefined),
    };

    // Setup mock browser
    mockBrowser = {
      launch: vi.fn().mockResolvedValue(mockBrowserInstance),
    };

    // Setup mock R2
    mockR2 = {
      put: vi.fn().mockResolvedValue(undefined),
    };

    // Setup config
    config = {
      appUrl: "https://gitportrait.example.com",
      r2PublicUrl: "https://r2.example.com",
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("BE-21: Render URL includes hideBanner parameter", () => {
    it("should build share URL with hideBanner=true", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );
      const linkToken = "test-token-123";
      const userId = "user-1";

      // Act
      await service.renderShareLink(linkToken, userId);

      // Assert
      expect(mockPage.goto).toHaveBeenCalledWith(
        `${config.appUrl}/shared/${linkToken}?hideBanner=true`,
        expect.any(Object)
      );
    });
  });

  describe("BE-22: Viewport set to 1080x1600 with deviceScaleFactor 2", () => {
    it("should set viewport with correct dimensions", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      await service.renderShareLink("token", "user-1");

      // Assert
      expect(mockPage.setViewport).toHaveBeenCalledWith({
        width: 1080,
        height: 1600,
        deviceScaleFactor: 2,
      });
    });
  });

  describe("BE-23: Navigation uses networkidle0 with 25s timeout", () => {
    it("should navigate with correct options", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      await service.renderShareLink("token", "user-1");

      // Assert
      expect(mockPage.goto).toHaveBeenCalledWith(
        expect.any(String),
        {
          waitUntil: "networkidle0",
          timeout: 25000,
        }
      );
    });
  });

  describe("BE-24: Wait 500ms after navigation", () => {
    it("should wait 500ms after page load", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      await service.renderShareLink("token", "user-1");

      // Assert
      expect(mockPage.waitForTimeout).toHaveBeenCalledWith(500);
    });
  });

  describe("BE-25: Screenshot uses fullPage and png type", () => {
    it("should take screenshot with correct options", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      await service.renderShareLink("token", "user-1");

      // Assert
      expect(mockPage.screenshot).toHaveBeenCalledWith({
        type: "png",
        fullPage: true,
      });
    });
  });

  describe("BE-26: R2 upload path format", () => {
    it("should upload to correct R2 path", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );
      const userId = "user-abc-123";

      // Act
      await service.renderShareLink("token", userId);

      // Assert
      expect(mockR2.put).toHaveBeenCalledWith(
        `dynamic-covers/${userId}/cover.png`,
        expect.any(ArrayBuffer),
        expect.objectContaining({
          httpMetadata: {
            contentType: "image/png",
            cacheControl: "public, max-age=3600",
          },
        })
      );
    });
  });

  describe("BE-27: Image URL includes version parameter", () => {
    it("should return URL with version timestamp", async () => {
      // Arrange
      vi.useFakeTimers();
      const fixedTime = 1704510600000;
      vi.setSystemTime(fixedTime);

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );
      const userId = "user-1";

      // Act
      const result = await service.renderShareLink("token", userId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.imageUrl).toMatch(
        new RegExp(`${config.r2PublicUrl}/dynamic-covers/${userId}/cover.png\\?v=\\d+`)
      );
      expect(result.imageUrl).toContain(`?v=${fixedTime}`);
    });
  });

  describe("BE-28: Navigation error returns failure", () => {
    it("should return failure result on navigation error", async () => {
      // Arrange
      const errorMessage = "Navigation timeout exceeded 25000ms";
      mockPage.goto.mockRejectedValue(new Error(errorMessage));

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      const result = await service.renderShareLink("token", "user-1");

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe(errorMessage);
      expect(result.imageUrl).toBeUndefined();
    });

    it("should return failure result on screenshot error", async () => {
      // Arrange
      const errorMessage = "Screenshot failed";
      mockPage.screenshot.mockRejectedValue(new Error(errorMessage));

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      const result = await service.renderShareLink("token", "user-1");

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe(errorMessage);
    });

    it("should return failure result on R2 upload error", async () => {
      // Arrange
      const errorMessage = "R2 upload failed";
      mockR2.put.mockRejectedValue(new Error(errorMessage));

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      const result = await service.renderShareLink("token", "user-1");

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe(errorMessage);
    });

    it("should handle non-Error exceptions", async () => {
      // Arrange
      mockPage.goto.mockRejectedValue("String error message");

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      const result = await service.renderShareLink("token", "user-1");

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe("String error message");
    });
  });

  describe("BE-29: Browser cleanup in finally block", () => {
    it("should close page and browser on success", async () => {
      // Arrange
      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      await service.renderShareLink("token", "user-1");

      // Assert
      expect(mockPage.close).toHaveBeenCalled();
      expect(mockBrowserInstance.close).toHaveBeenCalled();
    });

    it("should close page and browser on error", async () => {
      // Arrange
      mockPage.goto.mockRejectedValue(new Error("Navigation failed"));

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act
      await service.renderShareLink("token", "user-1");

      // Assert
      expect(mockPage.close).toHaveBeenCalled();
      expect(mockBrowserInstance.close).toHaveBeenCalled();
    });

    it("should handle cleanup errors gracefully", async () => {
      // Arrange
      mockPage.close.mockRejectedValue(new Error("Close failed"));

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );

      // Act & Assert - should not throw
      const result = await service.renderShareLink("token", "user-1");
      expect(result.success).toBe(true);
    });
  });

  describe("Successful rendering flow", () => {
    it("should return success with imageUrl on successful render", async () => {
      // Arrange
      vi.useFakeTimers();
      vi.setSystemTime(1704510600000);

      const service = createRenderingService(
        mockBrowser as unknown as Browser,
        mockR2 as unknown as Parameters<typeof createRenderingService>[1],
        config
      );
      const userId = "user-123";
      const linkToken = "valid-token";

      // Act
      const result = await service.renderShareLink(linkToken, userId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.imageUrl).toBe(
        `${config.r2PublicUrl}/dynamic-covers/${userId}/cover.png?v=1704510600000`
      );
      expect(result.error).toBeUndefined();

      // Verify call order
      expect(mockBrowser.launch).toHaveBeenCalled();
      expect(mockBrowserInstance.newPage).toHaveBeenCalled();
      expect(mockPage.setViewport).toHaveBeenCalled();
      expect(mockPage.goto).toHaveBeenCalled();
      expect(mockPage.waitForTimeout).toHaveBeenCalled();
      expect(mockPage.screenshot).toHaveBeenCalled();
      expect(mockR2.put).toHaveBeenCalled();
    });
  });
});

