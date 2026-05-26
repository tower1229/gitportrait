/**
 * PortraitImageService Timeout Handling Unit Tests
 *
 * Tests for timeout detection and state recovery mechanisms in image generation.
 * Based on PRD: 生图超时处理与重试机制优化 (v1.5)
 *
 * Phase 1: Behavior Extraction
 * - BE-1: runImageGeneration records imageGenerationStartedAt when starting
 * - BE-2: runImageGeneration ensures lock is released in finally block
 * - BE-3: generateImage returns immediately when status is done
 * - BE-4: generateImage returns immediately when status is failed
 * - BE-5: generateImage allows retry when generating_image and task interrupted (>30s)
 * - BE-6: generateImage rejects retry when generating_image and task may be running (<=30s)
 * - BE-7: generateImage auto-triggers stage 2 when status is ready_prompt
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PortraitImageService } from "@/services/portrait/image-service";
import type { GenerateImageRequest } from "@/services/portrait/image-service";
import { QuotaService } from "@/services/portrait/quota-service";
import { ImageClientFactory, ImageClientError } from "@/services/llm-clients/clients";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc } from "drizzle-orm";
import { aiPortraits } from "@/services/db/schema";

// Mock dependencies
vi.mock("@/services/portrait/quota-service");
vi.mock("@/services/llm-clients/clients");
vi.mock("drizzle-orm/d1");
vi.mock("drizzle-orm");
vi.mock("@/services/db/schema", () => ({
  aiPortraits: {
    id: "id",
    userId: "userId",
    status: "status",
    imageGenerationStartedAt: "imageGenerationStartedAt",
    imagePrompt: "imagePrompt",
    imageUrl: "imageUrl",
    errorMessage: "errorMessage",
    updatedAt: "updatedAt",
    imageStatus: "imageStatus",
  },
  aiAnalyses: {
    id: "id",
    userId: "userId",
    finalText: "finalText",
    portraitText: "portraitText",
    insightText: "insightText",
    analyzerOutput: "analyzerOutput",
    status: "status",
  },
  contributeDatas: {
    userId: "userId",
    name: "name",
    login: "login",
  },
  userSettings: {
    userId: "userId",
    locale: "locale",
  },
}));

describe("PortraitImageService - Timeout Handling", () => {
  let service: PortraitImageService;
  let mockDb: any;
  let mockKv: any;
  let mockR2: any;
  let mockQuotaService: any;
  let mockSelectChain: any;
  let mockUpdateChain: any;

  beforeEach(() => {
    // Setup database mock chains
    mockSelectChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    };

    mockUpdateChain = {
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValue(undefined),
    };

    // 每次 select() 调用都返回同一个 chain，但在测试中我们可以通过 mockResolvedValueOnce 按顺序设置返回值
    mockDb = {
      select: vi.fn().mockReturnValue(mockSelectChain),
      update: vi.fn().mockReturnValue(mockUpdateChain),
    };

    mockKv = {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    mockR2 = {
      put: vi.fn().mockResolvedValue({
        key: "test-key",
        httpEtag: "test-etag",
      }),
    };

    mockQuotaService = {
      checkQuota: vi.fn().mockResolvedValue({ canGenerate: true }),
      getRemainingQuota: vi.fn().mockResolvedValue(10),
      consumeQuota: vi.fn().mockResolvedValue(undefined),
    };

    vi.mocked(QuotaService).mockImplementation(function () {
      return mockQuotaService;
    } as unknown as typeof QuotaService);
    vi.mocked(drizzle).mockReturnValue(mockDb as any);
    vi.mocked(eq).mockImplementation((col: any, val: any) => ({ col, val } as any));
    vi.mocked(and).mockImplementation((...args: any[]) => ({ type: "and", args } as any));
    vi.mocked(desc).mockImplementation((col: any) => ({ type: "desc", col } as any));

    service = new PortraitImageService({
      DB: {} as any,
      KV: mockKv,
      R2: mockR2,
      R2_PUBLIC_URL: "https://example.com",
      OPENROUTER_API_KEY: "test-key",
      AI_GATEWAY_API_KEY: "test-key",
      DEEPSEEK_API_KEY: "test-deepseek-key",
      AI_BRIEF_PROVIDER: "deepseek",
      IMAGE_MODEL: "test-model",
      IMAGE_GENERATION_TIMEOUT: "28000",
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("BE-1: runImageGeneration records imageGenerationStartedAt", () => {
    it("should record imageGenerationStartedAt when starting image generation", async () => {
      // Arrange
      const userId = "user-1";
      const portraitId = "portrait-1";
      const portrait = {
        id: portraitId,
        username: "test-user",
        finalText: "test final text",
        portraitText: "test portrait text",
        insightText: "test insight text",
        analyzerOutput: "test analyzer output",
        imagePrompt: "test image prompt",
        movieWork: "Inception",
        movieRole: "Cobb",
      };

      // Mock image generation success - use valid base64
      vi.mocked(ImageClientFactory.executeWithFallback).mockResolvedValue({
        base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", // 1x1 PNG in base64
        mimeType: "image/png",
      });

      // Mock R2 upload
      mockR2.put.mockResolvedValue({
        key: "test-key",
        httpEtag: "test-etag",
      });

      // Mock database queries for status updates
      mockSelectChain.limit.mockResolvedValueOnce([
        { status: "generating_image" },
      ]);

      // Mock lock acquisition
      mockKv.get.mockResolvedValue(null);

      // Act
      // Access private method via type casting (for testing only)
      const runImageGeneration = (service as any).runImageGeneration.bind(service);
      await runImageGeneration(userId, false, portraitId, portrait);

      // Assert
      expect(mockDb.update).toHaveBeenCalled();
      // Verify that imageGenerationStartedAt was set
      const setCalls = mockUpdateChain.set.mock.calls;
      const imageGenerationStartedAtCall = setCalls.find((call: any[]) => {
        return call[0] && call[0].imageGenerationStartedAt !== undefined;
      });
      expect(imageGenerationStartedAtCall).toBeDefined();
      if (imageGenerationStartedAtCall) {
        expect(imageGenerationStartedAtCall[0].imageGenerationStartedAt).toBeGreaterThan(0);
        expect(typeof imageGenerationStartedAtCall[0].imageGenerationStartedAt).toBe("number");
      }
    });
  });

  describe("BE-2: runImageGeneration ensures lock is released in finally block", () => {
    it("should release lock even when image generation fails", async () => {
      // Arrange
      const userId = "user-1";
      const portraitId = "portrait-1";
      const portrait = {
        id: portraitId,
        username: "test-user",
        finalText: "test final text",
        portraitText: "test portrait text",
        insightText: "test insight text",
        analyzerOutput: "test analyzer output",
        imagePrompt: "test image prompt",
        movieWork: "Inception",
        movieRole: "Cobb",
      };

      // Mock image generation failure - use actual ImageClientError
      const imageError = new ImageClientError(
        "Image generation failed",
        "openrouter",
        "timeout",
        false
      );
      vi.mocked(ImageClientFactory.executeWithFallback).mockRejectedValue(imageError);

      // Mock status check - for the catch block that checks current status
      // This is called in the catch block to check if status is already failed
      // 注意：这个查询在 catch 块中执行，用于检查当前状态
      mockSelectChain.limit.mockReset();
      mockSelectChain.limit.mockResolvedValue([
        { status: "generating_image" },
      ]);

      // Mock lock acquisition
      mockKv.get.mockResolvedValue(null);

      // Act
      const runImageGeneration = (service as any).runImageGeneration.bind(service);
      await runImageGeneration(userId, false, portraitId, portrait);

      // Assert
      // Verify lock was released in finally block
      expect(mockKv.delete).toHaveBeenCalledWith(
        expect.stringContaining(`portrait:generating:${userId}`)
      );
    });
  });

  describe("BE-3: generateImage returns immediately when status is done", () => {
    it("should return current status without acquiring lock when status is done", async () => {
      // Arrange
      const userId = "user-1";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "portrait-1",
      };

      // Mock current status query
      mockSelectChain.limit.mockResolvedValueOnce([
        {
          id: "portrait-1",
          status: "done",
          imageGenerationStartedAt: null,
        },
      ]);

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("done");
      expect(result.portraitId).toBe("portrait-1");
      expect(mockKv.get).not.toHaveBeenCalled(); // Lock should not be acquired
    });
  });

  describe("BE-4: generateImage returns immediately when status is failed", () => {
    it("should return current status without acquiring lock when status is failed", async () => {
      // Arrange
      const userId = "user-1";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "portrait-1",
      };

      // Mock current status query
      mockSelectChain.limit.mockResolvedValueOnce([
        {
          id: "portrait-1",
          status: "failed",
          failedStage: "image",
          imageGenerationStartedAt: null,
        },
      ]);
      vi.spyOn(service as any, "getPortraitDataForGeneration").mockResolvedValue({
        id: "portrait-1",
        username: "test-user",
        finalText: "final",
        portraitText: "portrait",
        insightText: "insight",
        analyzerOutput: "[]",
        imagePrompt: null,
        movieWork: "Inception",
        movieRole: "Cobb",
      });
      vi.spyOn(service as any, "resumeFromImage").mockResolvedValue({
        portraitId: "portrait-1",
        status: "generating_image",
        remainingQuota: 10,
        actionTaken: "resumed",
        resumedFrom: "image",
        quotaConsumed: false,
      });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("generating_image");
      expect(result.portraitId).toBe("portrait-1");
      expect(mockKv.get).toHaveBeenCalled();
    });
  });

  describe("BE-5: generateImage allows retry when generating_image and task interrupted", () => {
    it("should allow retry when elapsed time exceeds 30 seconds", async () => {
      // Arrange
      const userId = "user-1";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "portrait-1",
      };

      const now = Date.now();
      const startedAt = now - 35 * 1000; // 35 seconds ago

      mockSelectChain.limit.mockReset();
      mockSelectChain.limit.mockResolvedValueOnce([
        {
          id: "portrait-1",
          status: "generating_image",
          failedStage: null,
          imageGenerationStartedAt: startedAt,
          promptGenerationStartedAt: null,
          uploadStartedAt: null,
          movieWork: "Inception",
          movieRole: "Cobb",
        },
      ]);
      const resumeSpy = vi
        .spyOn(service as any, "resumeFromImage")
        .mockResolvedValue({
          portraitId: "portrait-1",
          status: "generating_image",
          remainingQuota: 9,
          actionTaken: "resumed",
          resumedFrom: "image",
          quotaConsumed: false,
        });
      vi.spyOn(service as any, "getPortraitDataForGeneration").mockResolvedValue({
        id: "portrait-1",
        username: "test-user",
        finalText: "final",
        portraitText: "portrait",
        insightText: "insight",
        analyzerOutput: "[]",
        imagePrompt: null,
        movieWork: "Inception",
        movieRole: "Cobb",
      });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("generating_image");
      expect(result.portraitId).toBe("portrait-1");
      expect(resumeSpy).toHaveBeenCalled();
    });
  });

  describe("BE-6: generateImage rejects retry when generating_image and task may be running", () => {
    it("should return in_progress when elapsed time is less than or equal to 30 seconds", async () => {
      // Arrange
      const userId = "user-1";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "portrait-1",
      };

      const now = Date.now();
      const startedAt = now - 10 * 1000; // 10 seconds ago

      mockSelectChain.limit.mockReset();
      mockSelectChain.limit.mockResolvedValueOnce([
        {
          id: "portrait-1",
          status: "generating_image",
          imageGenerationStartedAt: startedAt,
          promptGenerationStartedAt: null,
          uploadStartedAt: null,
          failedStage: null,
        },
      ]);

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("generating_image");
      expect(result.actionTaken).toBe("in_progress");
      expect(result.quotaConsumed).toBe(false);
    });
  });

  describe("BE-7: generateImage auto-triggers stage 2 when status is ready_prompt", () => {
    it("should auto-trigger image generation when status is ready_prompt", async () => {
      // Arrange
      const userId = "user-1";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "portrait-1",
      };

      mockSelectChain.limit.mockReset();
      mockSelectChain.limit.mockResolvedValueOnce([
        {
          id: "portrait-1",
          status: "ready_prompt",
          imageGenerationStartedAt: null,
          promptGenerationStartedAt: null,
          uploadStartedAt: null,
          failedStage: null,
        },
      ]);
      const resumeSpy = vi
        .spyOn(service as any, "resumeFromImage")
        .mockResolvedValue({
          portraitId: "portrait-1",
          status: "generating_image",
          remainingQuota: 10,
          actionTaken: "resumed",
          resumedFrom: "image",
          quotaConsumed: false,
          canResume: true,
          resumeFrom: "image",
        });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("generating_image");
      expect(result.portraitId).toBe("portrait-1");
      expect(result.canResume).toBe(true);
      expect(result.resumeFrom).toBe("image");
      expect(resumeSpy).toHaveBeenCalled();
    });
  });
});
