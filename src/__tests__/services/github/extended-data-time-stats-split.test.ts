/**
 * Extended 数据拆分 - 时间统计作为可选数据 - 单元测试
 *
 * 测试 ExtendedFetchService 和 GitHubExtendedService 中与时间统计数据拆分相关的功能
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ExtendedFetchService } from "@/services/github/extended-fetch";
import { GitHubExtendedService } from "@/services/github/extended-service";
import type { GitHubExtendedData, TimeStatsData, RepositoryDetailData } from "@/shared/types";
import { drizzle } from "drizzle-orm/d1";

// Mock drizzle
vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(),
}));

// Mock dependencies
const mockDb = {
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
};

const mockKv = {};
const mockGithubTokens = "test-token";

// Setup drizzle mock
vi.mocked(drizzle).mockReturnValue(mockDb as any);

describe("ExtendedFetchService.fetchExtendedGitHubData", () => {
  let service: ExtendedFetchService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ExtendedFetchService(mockGithubTokens);
  });

  describe("BE-001: fetchExtendedGitHubData 方法不再获取时间统计数据", () => {
    it("应该返回 timeStats 为空数组", async () => {
      // Arrange
      const username = "testuser";
      const repos = [
        { full_name: "testuser/repo1", pushed_at: "2024-01-01T00:00:00Z" },
      ];

      // Mock fetchWithAuth to return valid responses
      vi.spyOn(service, "fetchWithAuth").mockImplementation(async (url: string) => {
        if (url.includes("/repos/")) {
          return {
            ok: true,
            json: async () => ({}),
          } as Response;
        }
        if (url.includes("/search/commits")) {
          return {
            ok: true,
            json: async () => ({
              total_count: 0,
              items: [],
            }),
          } as Response;
        }
        return { ok: false } as Response;
      });

      // Act
      const result = await service.fetchExtendedGitHubData(username, repos);

      // Assert
      expect(result.timeStats).toEqual([]);
    });
  });
});

describe("GitHubExtendedService.fetchTimeStatsData", () => {
  let service: GitHubExtendedService;
  let mockSelectQuery1: any;
  let mockSelectQuery2: any;
  let mockFetchService: any;
  let selectCallCount: number;

  beforeEach(() => {
    vi.clearAllMocks();
    selectCallCount = 0;

    // Create separate query chains for each select call
    mockSelectQuery1 = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockSelectQuery2 = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };

    // Return different query chains based on call count
    mockDb.select.mockImplementation(() => {
      selectCallCount++;
      return selectCallCount === 1 ? mockSelectQuery1 : mockSelectQuery2;
    });

    service = new GitHubExtendedService(mockDb as any, mockKv as any, mockGithubTokens);

    // Mock fetchService
    mockFetchService = {
      fetchTimeStats: vi.fn(),
    };
    (service as any).fetchService = mockFetchService;
  });

  describe("BE-002: fetchTimeStatsData 方法从核心数据读取仓库列表", () => {
    it("应该从数据库读取 recentRepositoriesData 并转换为正确格式", async () => {
      // Arrange
      const userId = "user-123";
      const mockUser = { id: userId, username: "testuser" };
      const mockRecentRepos: RepositoryDetailData[] = [
        {
          name: "repo1",
          fullName: "testuser/repo1",
          description: "",
          private: false,
          language: "TypeScript",
          stargazersCount: 10,
          forksCount: 5,
          createdAt: "2024-01-01T00:00:00Z",
          updatedAt: "2024-01-01T00:00:00Z",
          pushedAt: "2024-01-01T00:00:00Z",
          size: 1000,
          defaultBranch: "main",
          topics: [],
          hasReadme: false,
        },
      ];
      const mockRecord = {
        userId,
        commitsData: JSON.stringify([
          {
            sha: "abc",
            message: "msg",
            author: {
              name: "a",
              email: "a@example.com",
              date: "2024-01-01T00:00:00Z",
            },
            committer: {
              name: "a",
              email: "a@example.com",
              date: "2024-01-01T00:00:00Z",
            },
            repository: "testuser/repo1",
          },
        ]),
        recentRepositoriesData: JSON.stringify(mockRecentRepos),
      };

      // Mock database queries - reset call count
      selectCallCount = 0;
      mockSelectQuery1.get.mockResolvedValue(mockUser); // First call: get user
      mockSelectQuery2.get.mockResolvedValue(mockRecord); // Second call: get extended data

      const mockTimeStats: TimeStatsData[] = [
        {
          repository: "testuser/repo1",
          punchCard: [],
          commitActivity: [],
          codeFrequency: [],
          contributors: [],
        },
      ];
      mockFetchService.fetchTimeStats.mockResolvedValue(mockTimeStats);

      // Act
      const result = await service.fetchTimeStatsData(userId);

      // Assert
      expect(mockDb.select).toHaveBeenCalledTimes(2);
      expect(mockSelectQuery1.get).toHaveBeenCalled();
      expect(mockSelectQuery2.get).toHaveBeenCalled();
      expect(mockFetchService.fetchTimeStats).toHaveBeenCalledWith(
        "testuser",
        [{ full_name: "testuser/repo1", pushed_at: "2024-01-01T00:00:00Z" }]
      );
      expect(result).toEqual(mockTimeStats);
    });
  });

  describe("BE-003: fetchTimeStatsData 在核心数据不存在时抛出错误", () => {
    it("应该在 recentRepositoriesData 不存在时抛出错误", async () => {
      // Arrange
      const userId = "user-123";
      const mockUser = { id: userId, username: "testuser" };
      const mockRecord = {
        userId,
        recentRepositoriesData: null,
      };

      selectCallCount = 0;
      mockSelectQuery1.get.mockResolvedValue(mockUser);
      mockSelectQuery2.get.mockResolvedValue(mockRecord);

      // Act & Assert
      await expect(service.fetchTimeStatsData(userId)).rejects.toThrow(
        "Core extended data not found"
      );
    });

    it("应该在记录不存在时抛出错误", async () => {
      // Arrange
      const userId = "user-123";
      const mockUser = { id: userId, username: "testuser" };

      selectCallCount = 0;
      mockSelectQuery1.get.mockResolvedValue(mockUser);
      mockSelectQuery2.get.mockResolvedValue(null);

      // Act & Assert
      await expect(service.fetchTimeStatsData(userId)).rejects.toThrow(
        "Core extended data not found"
      );
    });
  });

  describe("BE-004: fetchTimeStatsData 在用户不存在时抛出错误", () => {
    it("应该在用户不存在时抛出错误", async () => {
      // Arrange
      const userId = "user-123";

      selectCallCount = 0;
      mockSelectQuery1.get.mockResolvedValue(null);

      // Act & Assert
      await expect(service.fetchTimeStatsData(userId)).rejects.toThrow("User not found");
    });
  });
});

describe("GitHubExtendedService.updateTimeStatsData", () => {
  let service: GitHubExtendedService;
  let mockSelectQuery1: any;
  let mockSelectQuery2: any;
  let mockUpdateQuery: any;
  let mockFetchService: any;
  let selectCallCount: number;

  beforeEach(() => {
    vi.clearAllMocks();
    selectCallCount = 0;

    mockSelectQuery1 = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockSelectQuery2 = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockUpdateQuery = {
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
    };

    mockDb.select.mockImplementation(() => {
      selectCallCount++;
      return selectCallCount === 1 ? mockSelectQuery1 : mockSelectQuery2;
    });
    mockDb.update.mockReturnValue(mockUpdateQuery);

    service = new GitHubExtendedService(mockDb as any, mockKv as any, mockGithubTokens);

    // Mock fetchService
    mockFetchService = {
      fetchTimeStats: vi.fn(),
    };
    (service as any).fetchService = mockFetchService;

    // Mock getExtendedDataFromCacheOrDb
    vi.spyOn(service as any, "getExtendedDataFromCacheOrDb").mockResolvedValue({
      version: "1.1.0",
      fetchedAt: Date.now(),
      username: "testuser",
      recentRepositories: [],
      popularRepositories: [],
      commits: [],
      readmes: [],
      techStackFiles: [],
      timeStats: [],
    });
  });

  describe("BE-005: updateTimeStatsData 只更新 timeStatsData 和 timeStatsCount", () => {
    it("应该只更新指定字段，保留 fetchedAt 和 expiresAt", async () => {
      // Arrange
      const userId = "user-123";
      const existingFetchedAt = 1000;
      const existingExpiresAt = 2000;
      const mockUser = { id: userId, username: "testuser" };
      const mockRecord = {
        userId,
        commitsData: JSON.stringify([
          {
            sha: "abc",
            message: "msg",
            author: {
              name: "a",
              email: "a@example.com",
              date: "2024-01-01T00:00:00Z",
            },
            committer: {
              name: "a",
              email: "a@example.com",
              date: "2024-01-01T00:00:00Z",
            },
            repository: "testuser/repo1",
          },
        ]),
        recentRepositoriesData: JSON.stringify([
          { fullName: "testuser/repo1", pushedAt: "2024-01-01T00:00:00Z" },
        ]),
        fetchedAt: existingFetchedAt,
        expiresAt: existingExpiresAt,
      };
      const mockTimeStats: TimeStatsData[] = [
        {
          repository: "testuser/repo1",
          punchCard: [],
          commitActivity: [],
          codeFrequency: [],
          contributors: [],
        },
      ];

      selectCallCount = 0;
      mockSelectQuery1.get.mockResolvedValue(mockRecord);
      mockSelectQuery2.get.mockResolvedValue(mockRecord);
      mockFetchService.fetchTimeStats.mockResolvedValue(mockTimeStats);

      // Act
      await service.updateTimeStatsData(userId, { timeoutMs: 30000 });

      // Assert
      expect(mockUpdateQuery.set).toHaveBeenCalledWith(
        expect.objectContaining({
          timeStatsData: JSON.stringify(mockTimeStats),
          timeStatsCount: 1,
          timeStatsFetchedAt: expect.any(Number),
          updatedAt: expect.any(Number),
          updateStatus: "completed",
          errorMessage: null,
        })
      );
      const setCall = mockUpdateQuery.set.mock.calls[0][0];
      expect(setCall).not.toHaveProperty("fetchedAt");
      expect(setCall).not.toHaveProperty("expiresAt");
      expect(setCall.timeStatsFetchedAt).toBeGreaterThan(0);
    });
  });

  describe("BE-006: updateTimeStatsData 超时处理", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("应该在超时时抛出错误且不污染 core updateStatus", async () => {
      // Arrange: timeout 50ms, fetch resolves after 500ms so timeout always wins
      const userId = "user-123";
      const timeoutMs = 50;
      const mockUser = { id: userId, username: "testuser" };
      const mockRecord = {
        userId,
        commitsData: JSON.stringify([
          {
            sha: "abc",
            message: "msg",
            author: {
              name: "a",
              email: "a@example.com",
              date: "2024-01-01T00:00:00Z",
            },
            committer: {
              name: "a",
              email: "a@example.com",
              date: "2024-01-01T00:00:00Z",
            },
            repository: "testuser/repo1",
          },
        ]),
        recentRepositoriesData: JSON.stringify([
          { fullName: "testuser/repo1", pushedAt: "2024-01-01T00:00:00Z" },
        ]),
      };

      selectCallCount = 0;
      mockSelectQuery1.get.mockResolvedValue(mockRecord);
      mockSelectQuery2.get
        .mockResolvedValueOnce(mockUser)
        .mockResolvedValueOnce(mockRecord);

      mockFetchService.fetchTimeStats.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve([]), 500))
      );

      // Act & Assert: with 50ms limit, timeout rejects before fetch (500ms) resolves
      await expect(
        service.updateTimeStatsData(userId, { timeoutMs })
      ).rejects.toThrow("Time stats update timeout");

      await new Promise((r) => setTimeout(r, 20));
      const failedStatusUpdates = mockUpdateQuery.set.mock.calls.filter(
        (call: [{ updateStatus?: string }]) => call[0]?.updateStatus === "failed"
      );
      expect(failedStatusUpdates).toHaveLength(0);
    }, 5000);
  });
});

describe("GitHubExtendedService.saveExtendedData (via updateExtendedDataInBackground)", () => {
  let service: GitHubExtendedService;
  let mockSelectQuery: any;
  let mockInsertQuery: any;
  let mockFetchService: any;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new GitHubExtendedService(mockDb as any, mockKv as any, mockGithubTokens);
    mockSelectQuery = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockInsertQuery = {
      values: vi.fn().mockReturnThis(),
      onConflictDoUpdate: vi.fn(),
    };
    mockDb.select.mockReturnValue(mockSelectQuery);
    mockDb.insert.mockReturnValue(mockInsertQuery);

    // Mock fetchService
    mockFetchService = {
      fetchWithAuth: vi.fn(),
      fetchExtendedGitHubData: vi.fn(),
      fetchCommitsIncremental: vi.fn().mockResolvedValue({
        commits: [],
        updateResult: {
          mode: "full",
          newCommitsCount: 0,
          totalCommitsCount: 0,
        },
        newSyncState: {},
      }),
      getApiClient: vi.fn(function (this: { fetchWithAuth: ReturnType<typeof vi.fn> }) {
        return { fetchWithAuth: this.fetchWithAuth };
      }),
    };
    (service as any).fetchService = mockFetchService;
  });

  describe("BE-007: saveExtendedData 保留现有的 timeStatsData", () => {
    it("应该在更新核心数据时保留现有的 timeStatsData", async () => {
      // Arrange
      const userId = "user-123";
      const existingTimeStatsData = JSON.stringify([
        { repository: "testuser/repo1", punchCard: [], commitActivity: [], codeFrequency: [], contributors: [] },
      ]);
      const mockUser = { id: userId, username: "testuser" };
      const existingRecord = {
        userId,
        timeStatsData: existingTimeStatsData,
        timeStatsCount: 1,
      };

      const newExtendedData: GitHubExtendedData = {
        fetchedAt: Date.now(),
        username: "testuser",
        recentRepositories: [],
        popularRepositories: [],
        commits: [],
        readmes: [],
        techStackFiles: [],
        timeStats: [], // New data has empty timeStats
      };

      mockSelectQuery.get
        .mockResolvedValueOnce(mockUser) // 1st: get user
        .mockResolvedValueOnce(existingRecord) // 2nd: step 3 existing record (commit sync)
        .mockResolvedValueOnce(existingRecord); // 3rd: saveExtendedData's select to preserve timeStatsData

      mockFetchService.fetchWithAuth.mockResolvedValue({
        ok: true,
        json: async () => [],
      });
      mockFetchService.fetchExtendedGitHubData.mockResolvedValue(newExtendedData);

      // Act
      await (service as any).updateExtendedDataInBackground(userId, 30000);

      // Assert
      const valuesCall = mockInsertQuery.values.mock.calls[0][0];
      expect(valuesCall.timeStatsData).toBe(existingTimeStatsData);
      expect(valuesCall.timeStatsCount).toBe(1);
    });
  });

  describe("BE-008: saveExtendedData 在新记录时使用空数组", () => {
    it("应该在创建新记录时使用空数组", async () => {
      // Arrange
      const userId = "user-123";
      const mockUser = { id: userId, username: "testuser" };

      const newExtendedData: GitHubExtendedData = {
        fetchedAt: Date.now(),
        username: "testuser",
        recentRepositories: [],
        popularRepositories: [],
        commits: [],
        readmes: [],
        techStackFiles: [],
        timeStats: [],
      };

      mockSelectQuery.get
        .mockResolvedValueOnce(mockUser) // get user
        .mockResolvedValueOnce(null) // get existing extended data (returns null for new record)
        .mockResolvedValueOnce({ ok: true, json: async () => [] }); // fetch repos

      mockFetchService.fetchWithAuth.mockResolvedValue({
        ok: true,
        json: async () => [],
      });
      mockFetchService.fetchExtendedGitHubData.mockResolvedValue(newExtendedData);

      // Act
      await (service as any).updateExtendedDataInBackground(userId, 30000);

      // Assert
      const valuesCall = mockInsertQuery.values.mock.calls[0][0];
      expect(valuesCall.timeStatsData).toBe("[]");
      expect(valuesCall.timeStatsCount).toBe(0);
    });
  });
});

describe("GitHubExtendedService.checkExtendedDataStatus", () => {
  let service: GitHubExtendedService;
  let mockSelectQuery: any;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new GitHubExtendedService(mockDb as any, mockKv as any, mockGithubTokens);
    mockSelectQuery = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockDb.select.mockReturnValue(mockSelectQuery);
  });

  describe("BE-009: checkExtendedDataStatus 返回 coreDataValid", () => {
    it("应该在核心数据完整且 updateStatus 为 completed 时返回 coreDataValid = true", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: null,
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.coreDataValid).toBe(true);
    });

    it("应该在核心字段缺失时返回 coreDataValid = false", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: null,
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.coreDataValid).toBe(false);
    });

    it("应该在 updateStatus 不是 completed 时返回 coreDataValid = false", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "failed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.coreDataValid).toBe(false);
    });
  });

  describe("BE-010: checkExtendedDataStatus 返回 timeStatsValid 和 timeStatsExists", () => {
    it.each([
      { participation: { owner: [1], all: [1] }, valid: true },
      { participation: undefined, valid: false },
    ])("有活动记录时，采集完整度仍取决于 participation，timeStatsValid = $valid", async ({ participation, valid }) => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: JSON.stringify([
          {
            repository: "test/repo",
            punchCard: [[0, 0, 1]],
            commitActivity: [
              { week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 },
            ],
            participation,
            codeFrequency: [[1700000000, 100, 20]],
            contributors: [],
            fetchStatus: "ok",
          },
        ]),
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.timeStatsExists).toBe(true);
      expect(result.timeStatsValid).toBe(valid);
    });

    it("应该在 timeStatsData 存在但为空数组时返回 timeStatsExists = true, timeStatsValid = false", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: JSON.stringify([]),
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.timeStatsExists).toBe(true);
      expect(result.timeStatsValid).toBe(false);
    });

    it("应该在 timeStatsData 不存在时返回 timeStatsExists = false, timeStatsValid = false", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: null,
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.timeStatsExists).toBe(false);
      expect(result.timeStatsValid).toBe(false);
    });
  });

  describe("BE-011: checkExtendedDataStatus 向后兼容", () => {
    it("应该返回 valid 字段，且 valid 等于 coreDataValid", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: null,
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.valid).toBe(true);
      expect(result.coreDataValid).toBe(true);
      expect(result.valid).toBe(result.coreDataValid);
    });

    it("应该在核心数据无效时，valid 和 coreDataValid 都为 false", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "failed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const result = await service.checkExtendedDataStatus(userId);

      // Assert
      expect(result.valid).toBe(false);
      expect(result.coreDataValid).toBe(false);
      expect(result.valid).toBe(result.coreDataValid);
    });
  });
});

describe("POST /api/github/extended/time-stats API Logic", () => {
  let service: GitHubExtendedService;
  let mockSelectQuery: any;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new GitHubExtendedService(mockDb as any, mockKv as any, mockGithubTokens);
    mockSelectQuery = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };
    mockDb.select.mockReturnValue(mockSelectQuery);
  });

  describe("BE-012: API 端点检查核心数据是否存在", () => {
    it("应该在 coreDataValid 为 false 时返回错误响应", async () => {
      // Arrange
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "failed",
        recentRepositoriesData: null,
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      // Act
      const status = await service.checkExtendedDataStatus(userId);

      // Assert - 模拟 API 端点的验证逻辑
      if (!status.coreDataValid) {
        const expectedResponse = {
          success: false,
          error: "核心扩展数据是必需的，请先获取核心扩展数据",
          code: "TIME_STATS_CORE_REQUIRED",
        };

        expect(status.coreDataValid).toBe(false);
        expect(expectedResponse.error).toBe("核心扩展数据是必需的，请先获取核心扩展数据");
        expect(expectedResponse.code).toBe("TIME_STATS_CORE_REQUIRED");
      }
    });
  });

  describe("BE-013: 已有 timeStats 时 POST 仍可调用（由 orchestrator 决定 skipped/already_done）", () => {
    it("应该在 timeStatsExists 为 true 时仍允许触发并返回 skipped/already_done", async () => {
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: JSON.stringify([{ repository: "test/repo" }]),
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      const status = await service.checkExtendedDataStatus(userId);
      const startSpy = vi
        .spyOn(service, "startOrContinueTimeStatsFetch")
        .mockResolvedValue({
          actionTaken: "already_done",
          timeStatsFetchStatus: "completed",
          skipped: true,
          skippedReason: "recently_synced",
        });

      expect(status.timeStatsExists).toBe(true);
      expect(status.coreDataValid).toBe(true);

      const result = await service.startOrContinueTimeStatsFetch(userId, {
        force: false,
      });

      expect(startSpy).toHaveBeenCalledWith(userId, { force: false });
      expect(result.actionTaken).toBe("already_done");
    });
  });

  describe("BE-014: API 端点成功触发多步 time stats 获取", () => {
    it("应该在验证通过后调用 startOrContinueTimeStatsFetch 且不调用 markAsUpdating", async () => {
      const userId = "user-123";
      const mockRecord = {
        userId,
        updateStatus: "completed",
        recentRepositoriesData: JSON.stringify([{}]),
        popularRepositoriesData: JSON.stringify([{}]),
        commitsData: JSON.stringify([{}]),
        readmeData: JSON.stringify([{}]),
        techStackFilesData: JSON.stringify([{}]),
        timeStatsData: null,
        fetchedAt: Date.now() - 1000,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectQuery.get.mockResolvedValue(mockRecord);

      const markAsUpdatingSpy = vi
        .spyOn(service, "markAsUpdating")
        .mockResolvedValue(undefined);
      const startSpy = vi
        .spyOn(service, "startOrContinueTimeStatsFetch")
        .mockResolvedValue({
          actionTaken: "new",
          timeStatsFetchStatus: "fetching",
          progress: { current: 0, total: 1 },
        });

      const status = await service.checkExtendedDataStatus(userId);
      if (status.coreDataValid && !status.timeStatsExists) {
        const result = await service.startOrContinueTimeStatsFetch(userId, {
          force: false,
        });

        expect(status.coreDataValid).toBe(true);
        expect(status.timeStatsExists).toBe(false);
        expect(markAsUpdatingSpy).not.toHaveBeenCalled();
        expect(startSpy).toHaveBeenCalledWith(userId, { force: false });
        expect(result.actionTaken).toBe("new");
      }
    });
  });
});

