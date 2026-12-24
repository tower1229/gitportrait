/**
 * UserDataService Data Validation Tests
 *
 * Unit tests for data integrity validation methods (PRD: data-refresh-and-validation-enhancement).
 * Tests the checkDataStatus method with various data completeness scenarios.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { drizzle } from "drizzle-orm/d1";
import { UserDataService } from "@/services/user-data-service";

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

describe("UserDataService.checkDataStatus", () => {
  let service: UserDataService;
  let mockSelectQuery: any;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(drizzle).mockReturnValue(mockDb as any);
    service = new UserDataService({} as D1Database, mockKv as any, mockGithubTokens);
    mockSelectQuery = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockDb.select.mockReturnValue(mockSelectQuery);
  });

  describe("B1: Data does not exist", () => {
    it("should return exists: false, valid: false, and '数据不存在' issue when no record found", async () => {
      // Arrange
      mockSelectQuery.get.mockResolvedValue(undefined);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(false);
      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(["数据不存在"]);
      expect(result.expired).toBe(true);
      expect(result.needsUpdate).toBe(true);
    });
  });

  describe("B2: Data exists with completed status and all fields valid", () => {
    it("should return valid: true and empty issues array when all fields are complete", async () => {
      // Arrange
      const validRecord = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(validRecord);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
      expect(result.updateStatus).toBe("completed");
    });
  });

  describe("B3: Data exists but updateStatus is not 'completed'", () => {
    it("should return valid: false when updateStatus is 'failed'", async () => {
      // Arrange
      const failedRecord = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "failed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(failedRecord);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(false);
      expect(result.updateStatus).toBe("failed");
    });

    it("should return valid: false when updateStatus is 'updating'", async () => {
      // Arrange
      const updatingRecord = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "updating",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(updatingRecord);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.valid).toBe(false);
      expect(result.updateStatus).toBe("updating");
    });
  });

  describe("B4: Login field validation", () => {
    it("should return issue when login is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: null,
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("login 字段为空");
    });

    it("should return issue when login is empty string", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("login 字段为空");
    });

    it("should return issue when login is whitespace only", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "   ",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("login 字段为空");
    });
  });

  describe("B5: Numeric fields validation", () => {
    it("should return issue when commits is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: null,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("commits 字段为 null");
    });

    it("should return issue when commits is undefined", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: undefined,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("commits 字段为 null");
    });

    it("should return issue when pullRequests is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: null,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("pullRequests 字段为 null");
    });

    it("should return issue when issues field is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: null,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("issues 字段为 null");
    });

    it("should return issue when reviews is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: null,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("reviews 字段为 null");
    });

    it("should accumulate multiple field issues", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "",
        commits: null,
        pullRequests: null,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("login 字段为空");
      expect(result.issues).toContain("commits 字段为 null");
      expect(result.issues).toContain("pullRequests 字段为 null");
      expect(result.issues?.length).toBe(3);
    });
  });

  describe("B6: languageStats JSON validation", () => {
    it("should return issue when languageStats is invalid JSON", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: "{ invalid json }",
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(false);
      expect(result.issues).toContain("languageStats JSON 解析失败");
    });

    it("should not return issue when languageStats is null", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: null,
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
    });

    it("should not return issue when languageStats is undefined", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: undefined,
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
    });

    it("should not return issue when languageStats is valid JSON", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100, "TypeScript": 50}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
    });
  });

  describe("B7: Valid calculation", () => {
    it("should return valid: true only when exists, updateStatus is 'completed', and all issues are resolved", async () => {
      // Arrange
      const record = {
        userId: "user-123",
        login: "testuser",
        commits: 100,
        pullRequests: 50,
        issues: 20,
        reviews: 30,
        languageStats: '{"JavaScript": 100}',
        updateStatus: "completed",
        lastUpdated: Date.now() - 1000,
      };
      mockSelectQuery.get.mockResolvedValue(record);

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(true);
      expect(result.updateStatus).toBe("completed");
      expect(result.valid).toBe(true);
      expect(result.issues).toBeUndefined();
    });
  });

  describe("B8: Database query error handling", () => {
    it("should return error state when database query fails", async () => {
      // Arrange
      mockSelectQuery.get.mockRejectedValue(new Error("Database connection failed"));

      // Act
      const result = await service.checkDataStatus("user-123");

      // Assert
      expect(result.exists).toBe(false);
      expect(result.valid).toBe(false);
      expect(result.issues).toEqual(["数据状态检查失败"]);
      expect(result.expired).toBe(true);
      expect(result.needsUpdate).toBe(true);
    });
  });
});

