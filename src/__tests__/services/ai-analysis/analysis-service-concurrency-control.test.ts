/**
 * AnalysisService Concurrency Control Unit Tests
 *
 * Tests for distributed lock implementation and error handling.
 * Based on PRD: AI 分析并发控制改进 (2026-01-05)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AnalysisService } from "@/services/ai-analysis/analysis-service";
import type { AnalysisPipelineInput } from "@/shared/types/ai/analysis";
import type { UserData, GitHubExtendedData } from "@/shared/types";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc, sql } from "drizzle-orm";

// Mock dependencies
vi.mock("@/services/portrait/analysis-quota-service");
vi.mock("@/services/data-version-service");
vi.mock("@/services/github/architecture/repository-analysis-service");
vi.mock("@/services/github/architecture/analysis-cache-service");
vi.mock("@/services/github/architecture/analysis-computation-service");
vi.mock("@/services/llm-clients/clients/factory");
vi.mock("@/services/llm-clients/config");
vi.mock("drizzle-orm/d1");
vi.mock("drizzle-orm");
vi.mock("@/services/db/schema", () => ({
  aiAnalyses: {
    id: "id",
    userId: "userId",
    status: "status",
    stage: "stage",
    createdAt: "createdAt",
    updatedAt: "updatedAt",
  },
}));

describe("AnalysisService - Concurrency Control", () => {
  let service: AnalysisService;
  let mockDb: any;
  let mockKv: any;
  let mockBindings: any;
  let mockSelectChain: any;
  let mockUpdateChain: any;
  let mockInsertChain: any;
  let mockDeleteChain: any;

  const userId = "user123";
  const mockInput: AnalysisPipelineInput = {
    userData: {} as UserData,
    extendedData: {} as GitHubExtendedData,
    locale: "en",
  };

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

    mockInsertChain = {
      values: vi.fn().mockResolvedValue(undefined),
    };

    mockDeleteChain = {
      where: vi.fn().mockResolvedValue(undefined),
    };

    mockDb = {
      select: vi.fn().mockReturnValue(mockSelectChain),
      update: vi.fn().mockReturnValue(mockUpdateChain),
      insert: vi.fn().mockReturnValue(mockInsertChain),
      delete: vi.fn().mockReturnValue(mockDeleteChain),
    };

    mockKv = {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    mockBindings = {
      KV: mockKv,
      DEEPSEEK_API_KEY: "test-deepseek-key",
      AI_BRIEF_PROVIDER: "deepseek",
      AI_MODEL_PRO: "deepseek-v4-pro",
      AI_MODEL_FLASH: "deepseek-v4-flash",
    };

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
    vi.mocked(sql).mockImplementation(
      (strings: any, ...args: any[]) => ({ type: "sql", strings, args } as any)
    );

    // Mock AnalysisQuotaService
    const mockQuotaService = {
      checkQuota: vi.fn().mockResolvedValue({ canAnalyze: true }),
      consumeQuota: vi.fn().mockResolvedValue(undefined),
    };
    vi.doMock("@/services/portrait/analysis-quota-service", () => ({
      AnalysisQuotaService: vi.fn().mockImplementation(() => mockQuotaService),
    }));

    // Mock DataVersionService
    const mockDataVersionService = {
      getCurrentVersionLabel: vi.fn().mockResolvedValue("v1.0.0"),
    };
    vi.doMock("@/services/data-version-service", () => ({
      DataVersionService: vi.fn().mockImplementation(
        () => mockDataVersionService
      ),
    }));

    service = new AnalysisService({} as any, mockBindings);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("Distributed Lock - acquireLock", () => {
    it("should acquire lock when no lock exists", async () => {
      // Arrange
      mockKv.get.mockResolvedValue(null);

      // Act - We need to test the private method indirectly via trigger
      // Since acquireLock is private, we test it through trigger method
      mockSelectChain.limit.mockResolvedValueOnce([]); // No in-progress analyses
      mockSelectChain.limit.mockResolvedValueOnce([]); // No failed analyses

      // Mock crypto.randomUUID
      const mockUUID = "test-analysis-id";
      vi.spyOn(crypto, "randomUUID").mockReturnValue(mockUUID);

      // Mock runPipeline to avoid actual execution
      const runPipelineSpy = vi.spyOn(service as any, "runPipeline");
      runPipelineSpy.mockResolvedValue(undefined);

      try {
        await (service as any).trigger(userId, mockInput, "manual", true);
      } catch {
        // Expected to fail at runPipeline, but lock should be acquired
      }

      // Assert
      expect(mockKv.get).toHaveBeenCalledWith("analysis:generating:user123");
      expect(mockKv.put).toHaveBeenCalledWith(
        "analysis:generating:user123",
        expect.any(String),
        { expirationTtl: 300 }
      );
    });

    it("should return false when lock already exists and is valid", async () => {
      // Arrange
      const lockTimestamp = Date.now().toString();
      mockKv.get.mockResolvedValue(lockTimestamp);

      // Act
      const result = await (service as any).acquireLock(userId);

      // Assert
      expect(result).toBe(false);
      expect(mockKv.get).toHaveBeenCalledWith("analysis:generating:user123");
      expect(mockKv.put).not.toHaveBeenCalled();
    });

    it("should force release and acquire new lock when lock is stale", async () => {
      // Arrange
      const staleTimestamp = (Date.now() - 400000).toString(); // 400 seconds ago (> 300s TTL)
      mockKv.get.mockResolvedValue(staleTimestamp);

      // Act
      const result = await (service as any).acquireLock(userId);

      // Assert
      expect(result).toBe(true);
      expect(mockKv.get).toHaveBeenCalledWith("analysis:generating:user123");
      expect(mockKv.delete).toHaveBeenCalledWith("analysis:generating:user123");
      expect(mockKv.put).toHaveBeenCalledWith(
        "analysis:generating:user123",
        expect.any(String),
        { expirationTtl: 300 }
      );
    });

    it("should throw error when KV is not available", async () => {
      // Arrange
      const serviceWithoutKV = new AnalysisService({} as any, {} as any);

      // Act & Assert
      await expect(
        (serviceWithoutKV as any).acquireLock(userId)
      ).rejects.toThrow("KV storage not available for distributed lock");
    });

    it("should use correct lock key format", async () => {
      // Arrange
      mockKv.get.mockResolvedValue(null);

      // Act
      await (service as any).acquireLock(userId);

      // Assert
      expect(mockKv.get).toHaveBeenCalledWith("analysis:generating:user123");
    });

    it("should set lock TTL to 300 seconds", async () => {
      // Arrange
      mockKv.get.mockResolvedValue(null);

      // Act
      await (service as any).acquireLock(userId);

      // Assert
      expect(mockKv.put).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        { expirationTtl: 300 }
      );
    });
  });

  describe("Distributed Lock - releaseLock", () => {
    it("should release lock when KV is available", async () => {
      // Act
      await (service as any).releaseLock(userId);

      // Assert
      expect(mockKv.delete).toHaveBeenCalledWith("analysis:generating:user123");
    });

    it("should handle KV unavailability gracefully in releaseLock", async () => {
      // Arrange
      const serviceWithoutKV = new AnalysisService({} as any, {} as any);

      // Act - should not throw
      await expect(
        (serviceWithoutKV as any).releaseLock(userId)
      ).resolves.toBeUndefined();
    });

    it("should use correct lock key format in releaseLock", async () => {
      // Act
      await (service as any).releaseLock(userId);

      // Assert
      expect(mockKv.delete).toHaveBeenCalledWith("analysis:generating:user123");
    });
  });

  describe("Trigger Method - Lock Integration", () => {
    it("should throw Error when lock acquisition fails", async () => {
      // Arrange
      mockKv.get.mockResolvedValue(Date.now().toString()); // Lock exists

      // Act & Assert
      await expect(
        service.trigger(userId, mockInput, "manual", true)
      ).rejects.toThrow("Analysis already running");
    });

    it("should acquire lock before checking database status", async () => {
      // Arrange
      mockKv.get.mockResolvedValue(null); // No lock
      mockSelectChain.limit.mockResolvedValueOnce([]); // No in-progress
      mockSelectChain.limit.mockResolvedValueOnce([]); // No failed

      // Mock runPipeline
      const runPipelineSpy = vi.spyOn(service as any, "runPipeline");
      runPipelineSpy.mockResolvedValue(undefined);

      vi.spyOn(crypto, "randomUUID").mockReturnValue("test-id");

      try {
        await service.trigger(userId, mockInput, "manual", true);
      } catch {
        // Ignore pipeline errors
      }

      // Assert - lock should be acquired before database queries
      const kvGetCallOrder = mockKv.get.mock.invocationCallOrder[0];
      const dbSelectCallOrder = mockDb.select.mock.invocationCallOrder[0];
      expect(kvGetCallOrder).toBeLessThan(dbSelectCallOrder);
    });

    it("should release lock in trigger catch block if synchronous error occurs", async () => {
      // Arrange
      mockKv.get.mockResolvedValue(null); // Lock acquired
      mockDb.select.mockImplementation(() => {
        throw new Error("Database error");
      });

      // Act
      await expect(
        service.trigger(userId, mockInput, "manual", true)
      ).rejects.toThrow("Database error");

      // Assert - lock should be released
      expect(mockKv.delete).toHaveBeenCalledWith("analysis:generating:user123");
    });
  });

  describe("Lock Release Behavior", () => {
    it("should release lock correctly", async () => {
      // Arrange
      mockKv.delete.mockResolvedValue(undefined);

      // Act - release lock directly
      await (service as any).releaseLock(userId);

      // Assert - lock should be released
      expect(mockKv.delete).toHaveBeenCalledWith("analysis:generating:user123");
    });

    it("should handle KV unavailability in releaseLock gracefully", async () => {
      // Arrange
      const serviceWithoutKV = new AnalysisService({} as any, {} as any);

      // Act - should not throw
      await expect(
        (serviceWithoutKV as any).releaseLock(userId)
      ).resolves.toBeUndefined();
    });
  });
});

