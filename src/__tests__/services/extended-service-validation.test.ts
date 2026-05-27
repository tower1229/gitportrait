/**
 * GitHubExtendedService Data Validation Tests
 *
 * Unit tests for extended data integrity validation methods (PRD: data-refresh-and-validation-enhancement).
 * Tests the checkExtendedDataStatus method with various data completeness scenarios.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { drizzle } from "drizzle-orm/d1";
import { GitHubExtendedService } from "@/services/github/extended-service";
import { eq } from "drizzle-orm";
import { githubExtendedDatas } from "@/services/db/schema";

// Mock drizzle so the service's this.db is our mockDb (service calls drizzle(d1Binding) in constructor)
vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(),
}));

// Mock dependencies
const mockDb = {
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  delete: vi.fn(),
};

const mockKv = {};
const mockGithubTokens = "test-token";

describe("GitHubExtendedService.checkExtendedDataStatus", () => {
  let service: GitHubExtendedService;
  let mockSelectQuery: any;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(drizzle).mockReturnValue(mockDb as any);
    service = new GitHubExtendedService(mockDb as any, mockKv as any, mockGithubTokens);
    mockSelectQuery = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockDb.select.mockReturnValue(mockSelectQuery);
  });

  describe("B9: Extended data does not exist", () => {
    it("should return exists: false, valid: false, and '数据不存在' issue when no record found", async () => {
      // Arrange
      mockSelectQuery.get.mockResolvedValue(undefined);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(false);
      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(["数据不存在"]);
      expect(result.expired).toBe(true);
      expect(result.needsUpdate).toBe(true);
    });
  });

  describe("B10: Extended data exists with completed status and all fields valid", () => {
    it("should return valid: true and empty issues when all fields are not null", async () => {
      // Arrange
      const validRecord = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(validRecord);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
      expect(result.updateStatus).toBe("completed");
    });

    it("should return timeStatsFetchedAt when record has timeStats valid and timeStatsFetchedAt set", async () => {
      // Arrange: timeStats 有效且有获取时间戳
      const ts = Date.now() - 5000;
      const validRecord = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '[{"repository":"a/b","punchCard":[],"commitActivity":[],"contributors":[{"author":{"login":"dev","id":1,"avatar_url":"https://example.com/a.png"},"total":1,"weeks":[{"w":1700000000,"a":1,"d":0,"c":1}]}],"fetchStatus":"ok"}]',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
        timeStatsFetchedAt: ts,
      };
      mockSelectQuery.get.mockResolvedValue(validRecord);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.timeStatsValid).toBe(true);
      expect(result.timeStatsExists).toBe(true);
      expect(result.timeStatsFetchedAt).toBe(ts);
    });
  });

  describe("B11: Extended data exists but updateStatus is not 'completed'", () => {
    it("should return valid: false when updateStatus is 'failed'", async () => {
      // Arrange
      const failedRecord = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "failed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(failedRecord);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(false);
      expect(result.updateStatus).toBe("failed");
    });

    it("should return valid: false when updateStatus is 'updating'", async () => {
      // Arrange
      const updatingRecord = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "updating",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(updatingRecord);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(false);
      expect(result.updateStatus).toBe("updating");
    });

    it("should return valid: false when updateStatus is 'pending'", async () => {
      // Arrange
      const pendingRecord = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "pending",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(pendingRecord);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(false);
      expect(result.updateStatus).toBe("pending");
    });
  });

  describe("B12: Key fields null validation", () => {
    it("should return issue when recentRepositoriesData is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: null,
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("recentRepositoriesData 字段无效");
    });

    it("should return issue when popularRepositoriesData is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: null,
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("popularRepositoriesData 字段无效");
    });

    it("should return issue when commitsData is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: null,
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("commitsData 字段无效");
    });

    it("should return issue when readmeData is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: null,
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("readmeData 字段无效");
    });

    it("should return issue when techStackFilesData is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: null,
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("techStackFilesData 字段无效");
    });

    it("should return issue when timeStatsData is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: null,
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert: time stats are optional; core stays valid, timeStats reported as missing
      expect(result.valid).toBe(true);
      expect(result.coreDataValid).toBe(true);
      expect(result.timeStatsExists).toBe(false);
      expect(result.timeStatsValid).toBe(false);
    });

    it("should accumulate multiple field issues", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: null,
        popularRepositoriesData: null,
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("recentRepositoriesData 字段无效");
      expect(result.issues).toContain("popularRepositoriesData 字段无效");
      expect(result.issues?.length).toBe(2);
    });
  });

  describe("B13: Valid calculation", () => {
    it("should return valid: true only when exists, updateStatus is 'completed', and all fields are not null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        recentRepositoriesData: '{"repos": []}',
        popularRepositoriesData: '{"repos": []}',
        commitsData: '{"commits": []}',
        readmeData: '{"readmes": []}',
        techStackFilesData: '{"files": []}',
        timeStatsData: '{"stats": []}',
        updateStatus: "completed",
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.updateStatus).toBe("completed");
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
    });
  });

  describe("B14: Database query error handling", () => {
    it("should return error state when database query fails", async () => {
      // Arrange
      mockSelectQuery.get.mockRejectedValue(new Error("Database connection failed"));

      // Act
      const result = await service.checkExtendedDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(false);
      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(["数据状态检查失败"]);
      expect(result.expired).toBe(true);
      expect(result.needsUpdate).toBe(true);
    });
  });
});

