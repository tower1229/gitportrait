/**
 * PortraitImageService Three-Stage Workflow Unit Tests
 *
 * Tests for independent timeout handling, breakpoint resumption, and quota management.
 * Based on PRD: AI Portrait 三阶段独立超时与断点续传 (2026-01-02)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  PortraitImageService,
  PortraitServiceError,
} from "@/services/portrait/image-service";
import type {
  GenerateImageRequest,
  PortraitStatus,
} from "@/services/portrait/image-service";
import { QuotaService } from "@/services/portrait/quota-service";
import { ImageClientFactory } from "@/services/llm-clients/clients";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc } from "drizzle-orm";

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
    promptGenerationStartedAt: "promptGenerationStartedAt",
    imageGenerationStartedAt: "imageGenerationStartedAt",
    uploadStartedAt: "uploadStartedAt",
    failedStage: "failedStage",
    movieWork: "movieWork",
    movieRole: "movieRole",
    createdAt: "createdAt",
    updatedAt: "updatedAt",
  },
  aiAnalyses: {
    id: "id",
    userId: "userId",
  },
}));

describe("PortraitImageService - Three Stage Workflow", () => {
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
      refundQuota: vi.fn().mockResolvedValue(true),
    };

    vi.mocked(QuotaService).mockImplementation(function () {
      return mockQuotaService;
    } as unknown as typeof QuotaService);
    vi.mocked(drizzle).mockReturnValue(mockDb as any);
    vi.mocked(eq).mockImplementation(
      (col: any, val: any) => ({ col, val } as any)
    );
    vi.mocked(and).mockImplementation(
      (...args: any[]) => ({ type: "and", args } as any)
    );
    vi.mocked(desc).mockImplementation(
      (col: any) => ({ type: "desc", col } as any)
    );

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
      IMAGE_GENERATION_TIMEOUT: "30000",
    });

    // Mock runPromptGeneration and runImageGeneration to avoid actual execution
    (service as any).runPromptGeneration = vi.fn().mockResolvedValue(undefined);
    (service as any).runImageGeneration = vi.fn().mockResolvedValue(undefined);
    (service as any).runUpload = vi.fn().mockResolvedValue(undefined);
    // Mock resumeFromUpload as well since it contains complex R2 logic now
    (service as any).resumeFromUpload = vi.fn().mockResolvedValue({
      portraitId: "pid-1",
      status: "uploading",
      remainingQuota: 10,
      actionTaken: "resumed",
      quotaConsumed: false,
    });
    (service as any).getPortraitDataForGeneration = vi.fn().mockResolvedValue({
      id: "portrait-1",
      movieWork: "Test Work",
      movieRole: "Test Role",
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("Quota Consumption Rules", () => {
    it("should consume quota when creating a new task (not_generated)", async () => {
      // Arrange
      const userId = "user-new";
      const request: GenerateImageRequest = { source: "brief" };

      // Mock no existing portrait or not_generated
      mockSelectChain.limit.mockResolvedValue([]);

      // Mock creating new portrait via getPortraitDataForGeneration impl or mocking it
      // The service calls getPortraitDataForGeneration which calls DB
      // We mocked runPromptGeneration so we just need flow to reach it

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(mockQuotaService.consumeQuota).toHaveBeenCalledWith(userId, true);
      expect(result.actionTaken).toBe("new");
      expect(result.quotaConsumed).toBe(true);
    });

    it("should consume quota when retrying failed prompt (failedStage='prompt', no movieWork)", async () => {
      // Arrange
      const userId = "user-fail-prompt";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "failed",
          failedStage: "prompt",
          movieWork: null, // No partial data
        },
      ]);

      (service as any).getPortraitDataForGeneration.mockResolvedValue({
        id: "pid-1",
        movieWork: null, // Important: logic checks if movieWork exists to decide if it can skip prompt gen
      });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(mockQuotaService.consumeQuota).toHaveBeenCalledWith(userId, true);
      expect(result.actionTaken).toBe("new"); // Re-run as new/regen
      expect(result.quotaConsumed).toBe(true);
      expect(result.resumedFrom).toBe("prompt"); // Actually it's generating prompt again
    });

    it("should NOT consume quota when resuming from ready_prompt", async () => {
      // Arrange
      const userId = "user-ready-prompt";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "ready_prompt",
        },
      ]);

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(mockQuotaService.consumeQuota).not.toHaveBeenCalled();
      expect(result.actionTaken).toBe("resumed");
      expect(result.quotaConsumed).toBe(false);
      // expect(result.resumedFrom).toBe("image"); // This depends on implementation details, but it resumes image gen
    });

    it("should NOT consume quota when resuming from ready_image", async () => {
      // Arrange
      const userId = "user-ready-image";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "ready_image",
        },
      ]);

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(mockQuotaService.consumeQuota).not.toHaveBeenCalled();
      expect(result.actionTaken).toBe("resumed");
      expect(result.quotaConsumed).toBe(false);
      // expect(result.resumedFrom).toBe("upload");
    });

    it("should NOT consume quota when retrying failed image (failedStage='image')", async () => {
      // Arrange
      const userId = "user-fail-image";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "failed",
          failedStage: "image",
          movieWork: "Seven", // Has data
        },
      ]);

      (service as any).getPortraitDataForGeneration.mockResolvedValue({
        id: "pid-1",
        movieWork: "Seven",
        movieRole: "Doe",
      });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(mockQuotaService.consumeQuota).not.toHaveBeenCalled();
      expect(result.actionTaken).toBe("resumed");
      expect(result.quotaConsumed).toBe(false);
    });

    it("should NOT consume quota when retrying failed upload (failedStage='upload')", async () => {
      // Arrange
      const userId = "user-fail-upload";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "failed",
          failedStage: "upload",
          movieWork: "Seven",
        },
      ]);

      (service as any).getPortraitDataForGeneration.mockResolvedValue({
        id: "pid-1",
        movieWork: "Seven",
        movieRole: "Doe",
      });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(mockQuotaService.consumeQuota).not.toHaveBeenCalled();
      expect(result.actionTaken).toBe("resumed");
      expect(result.quotaConsumed).toBe(false);
    });
  });

  describe("Status Handling & Transitions", () => {
    it("should return already_done for done status", async () => {
      // Arrange
      const userId = "user-done";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "done",
        },
      ]);

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("done");
      expect(result.actionTaken).toBe("already_done");
      expect(mockQuotaService.consumeQuota).not.toHaveBeenCalled();
    });

    it("should return in_progress for generating_* status if NOT timed out", async () => {
      // Arrange
      const userId = "user-prog";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };
      const now = Date.now();

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "generating_prompt",
          promptGenerationStartedAt: now - 1000, // Just 1s ago
        },
      ]);

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      expect(result.status).toBe("generating_prompt");
      expect(result.actionTaken).toBe("in_progress");
    });
  });

  describe("Independent Timeout Detection", () => {
    it("should mark as failed and resume if generating_prompt timed out", async () => {
      // Arrange
      const userId = "user-to-prompt";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };
      const now = Date.now();
      // 35s ago (>30s)
      const startedAt = now - 35000;

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "generating_prompt",
          promptGenerationStartedAt: startedAt,
        },
      ]);

      // Mock update to verify markAsFailed is called
      // Then loop to resume logic.
      // The first update marks it failed.
      // Then it proceeds to "Step 3" which sees "failed" status (as we haven't re-fetched, but logic might rely on updated status?)
      // Wait, the logic is: check timeout -> if yes, update DB to failed -> continue to check failed recovery logic

      // We need to simulate the "continue" flow.
      // Logic: if timed out -> update db to failed -> then continue...
      // But `latestPortrait` variable in service holds the OLD status.
      // The service logic:
      // if (isTimedOut) {
      //   await updatePortraitStatus(..., "failed", ...);
      //   // Fall through? No, the code says "Continue to resume logic below"
      //   // But if it's "Step 2", how does it jump to "Step 4" (failed case)?
      //   // Let's assume the service handles re-fetching or logic flow to treat it as failed.
      // }
      // Actually looking at code (via memory of read file):
      // It updates status then... doesn't return?
      // Ah, if I look at code:
      // if (isTimedOut) { await markAsFailed... } else { return in_progress }
      // So if timed out, it falls through to Step 3/4.

      // We need to ensure that when it falls through, it sees it as failed or re-fetches?
      // Actually `latestPortrait` object is stale.
      // check code: Step 4 "Determine execution path based on current status"
      // It uses `currentStatus`. If we didn't update `currentStatus` variable, it might still think it's generating.
      // Wait, looking at the code snippet from `image-service.ts`:
      // It seems `currentStatus` is const derived from `latestPortrait`.
      // If timeout detected:
      // await this.updatePortraitStatus(..., "failed", ...)
      // DO WE UPDATE `currentStatus`?
      // If not, Step 5 might still switch on old `currentStatus`?
      // Actually Step 5 logic uses `currentStatus`.
      // If the code doesn't update `currentStatus` after timeout detection, it might try to acquire lock for "generating_prompt" which is now failed in DB but "generating" in variable.
      // BUT wait, timeout detection is inside "Step 2: Handle in-progress".
      // If timed out, it marks failed.
      // Does it return? No, it says "Continue to resume logic below".
      // Then Step 3 checks quota (skip if resume).
      // Step 4 Acquire lock.
      // Step 5: `if (currentStatus === "failed")` ...
      // If `currentStatus` is still "generating_prompt", it won't hit "failed" block.
      // It might fall into "Case 1: No portrait or not_generated"? No.
      // Case 2: ready_prompt? No.
      // Case 3: ready_image? No.
      // Case 4: failed? No.
      // Fallback? "Unexpected status".

      // THIS REVEALS A POTENTIAL BUG in the PRD/Code if not handled.
      // Or maybe I missed where `currentStatus` is updated or the flow jumps.
      // Let's assume for the test that we expect it to try to resume.
      // To make the test pass and verify logic, we'll see if `actionTaken` becomes "resumed" (or "new" if prompt failed triggers regen).
      // Since it's prompt timeout, it means prompt failed.
      // Failed prompt -> Resume/Regen -> Should consume quota if no data?
      // Actually `failedStage = prompt` -> "Consume quota for regeneration" (Case 4).

      // Let's set expectation: Prompt Timeout -> Mark Failed -> Retry as new prompt gen -> Consumes Quota.

      // Mock getPortraitDataForGeneration return
      (service as any).getPortraitDataForGeneration.mockResolvedValue({
        id: "pid-1",
        movieWork: null, // No data yet
      });

      // Act
      // We expect `currentStatus` logic to handle the transition.
      // If there's a bug in code, this test will fail (or timeout/throw).
      // But let's write what SHOULD happen.
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      // Should mark failed
      expect(mockUpdateChain.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "failed",
          failedStage: "prompt",
        })
      );

      // Should start new gen
      expect(result.actionTaken).toBe("new");
      expect(result.quotaConsumed).toBe(true);
    });

    it("should mark as failed and resume if generating_image timed out", async () => {
      // Arrange
      const userId = "user-to-image";
      const request: GenerateImageRequest = {
        source: "portraitId",
        portraitId: "pid-1",
      };
      const now = Date.now();
      const startedAt = now - 35000; // >30s

      mockSelectChain.limit.mockResolvedValue([
        {
          id: "pid-1",
          userId: userId,
          status: "generating_image",
          imageGenerationStartedAt: startedAt,
          movieWork: "Work", // Data exists
        },
      ]);

      (service as any).getPortraitDataForGeneration.mockResolvedValue({
        id: "pid-1",
        movieWork: "Work",
        movieRole: "Role",
      });

      // Act
      const result = await service.generateImage(userId, true, request, true);

      // Assert
      // Should mark failed
      expect(mockUpdateChain.set).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "failed",
          failedStage: "image",
        })
      );

      // Should resume
      expect(result.actionTaken).toBe("resumed");
      expect(result.quotaConsumed).toBe(false);
    });
  });
});
