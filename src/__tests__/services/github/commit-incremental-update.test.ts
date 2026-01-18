/**
 * Commit 增量更新功能 - 单元测试
 *
 * 本文件按照三个阶段完成：
 * Phase 1: 行为提取
 * Phase 2: 测试规范
 * Phase 3: 测试实现
 */

// ==================== PHASE 1: 行为提取 ====================
//
// 从 PRD 和测试用例中提取的适合单元测试的行为：
//
// 1. shouldPerformFullSync: 判断是否需要全量同步
//    - 无同步状态时返回 true
//    - 同步状态无效时返回 true
//    - 超过 30 天未同步时返回 true
//    - 30 天内同步时返回 false
//
// 2. fetchNewCommits: 增量获取新 Commits
//    - 从 GitHub API 获取新 Commits，直到遇到 lastSyncedSha
//    - 遇到 lastSyncedSha 时停止并返回 hitLastSynced = true
//    - 获取超过 300 条仍未遇到时停止并返回 hitLastSynced = false
//    - API 请求失败时返回空数组
//
// 3. mergeCommits: 合并和去重 Commits
//    - 按 SHA 去重，保留新数据
//    - 按 author.date 降序排序
//    - 保留最新的 200 条（MAX_COMMITS_TOTAL）
//
// 4. updateSyncHistory: 更新同步历史
//    - 添加新的历史记录
//    - 最多保留最近 5 条记录
//
// 5. fetchCommitsIncremental: 增量同步主流程
//    - 首次同步（syncState = null）执行全量同步
//    - 增量同步时调用 fetchNewCommits 并合并数据
//    - 未遇到 lastSyncedSha 且获取超过 300 条时触发全量同步
//    - API 失败时返回现有数据并记录错误

// ==================== PHASE 2: 测试规范 ====================
//
// 测试规范 JSON（用于生成测试用例）：
//
// [
//   {
//     "behavior": "shouldPerformFullSync - 无同步状态时返回 true",
//     "inputs": { "syncState": null },
//     "expectedOutput": true,
//     "edgeCases": []
//   },
//   {
//     "behavior": "shouldPerformFullSync - 同步状态无效时返回 true",
//     "inputs": { "syncState": { lastSyncedSha: "", lastSyncedAt: 0 } },
//     "expectedOutput": true,
//     "edgeCases": []
//   },
//   {
//     "behavior": "shouldPerformFullSync - 超过 30 天未同步时返回 true",
//     "inputs": { "syncState": { lastSyncedSha: "abc123", lastSyncedAt: Date.now() - 31 * 24 * 60 * 60 * 1000 } },
//     "expectedOutput": true,
//     "edgeCases": []
//   },
//   {
//     "behavior": "shouldPerformFullSync - 30 天内同步时返回 false",
//     "inputs": { "syncState": { lastSyncedSha: "abc123", lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000 } },
//     "expectedOutput": false,
//     "edgeCases": []
//   },
//   {
//     "behavior": "mergeCommits - 按 SHA 去重",
//     "inputs": {
//       "existingCommits": [{ sha: "abc123", author: { date: "2024-01-01" } }],
//       "newCommits": [{ sha: "def456", author: { date: "2024-01-02" } }, { sha: "abc123", author: { date: "2024-01-01" } }]
//     },
//     "expectedOutput": { "length": 2, "hasSha": ["abc123", "def456"] },
//     "edgeCases": []
//   },
//   {
//     "behavior": "mergeCommits - 按时间降序排序",
//     "inputs": {
//       "existingCommits": [{ sha: "old1", author: { date: "2024-01-01" } }, { sha: "old2", author: { date: "2024-01-02" } }],
//       "newCommits": [{ sha: "new1", author: { date: "2024-01-03" } }, { sha: "new2", author: { date: "2024-01-04" } }]
//     },
//     "expectedOutput": { "sorted": true, "firstSha": "new2", "lastSha": "old1" },
//     "edgeCases": []
//   },
//   {
//     "behavior": "mergeCommits - 保留最新 200 条",
//     "inputs": {
//       "existingCommits": Array(150).fill(null).map((_, i) => ({ sha: `old${i}`, author: { date: `2024-01-${String(i + 1).padStart(2, "0")}` } })),
//       "newCommits": Array(100).fill(null).map((_, i) => ({ sha: `new${i}`, author: { date: `2024-02-${String(i + 1).padStart(2, "0")}` } }))
//     },
//     "expectedOutput": { "length": 200 },
//     "edgeCases": []
//   },
//   {
//     "behavior": "updateSyncHistory - 添加新记录并保留最近 5 条",
//     "inputs": {
//       "syncHistory": Array(5).fill(null).map((_, i) => ({ syncedAt: i, newCommits: 0, mode: "full" })),
//       "newEntry": { syncedAt: 5, newCommits: 10, mode: "incremental" }
//     },
//     "expectedOutput": { "length": 5, "lastEntry": { syncedAt: 5, newCommits: 10, mode: "incremental" } },
//     "edgeCases": []
//   }
// ]

// ==================== PHASE 3: 测试实现 ====================

import { describe, it, expect, vi, beforeEach } from "vitest";
import { ExtendedFetchService } from "@/services/github/extended-fetch";
import type {
  CommitSyncState,
  CommitDetailData,
  CommitSyncHistoryEntry,
} from "@/shared/types";

describe("ExtendedFetchService - Commit 增量更新", () => {
  let service: ExtendedFetchService;
  const mockGithubTokens = "test-token";

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ExtendedFetchService(mockGithubTokens);
  });

  describe("shouldPerformFullSync", () => {
    it("无同步状态时返回 true", () => {
      // Arrange
      const syncState: CommitSyncState | null = null;

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      expect(result).toBe(true);
    });

    it("同步状态无效（lastSyncedSha 为空）时返回 true", () => {
      // Arrange
      const syncState: CommitSyncState = {
        lastSyncedSha: "",
        lastSyncedAt: Date.now(),
        totalCount: 100,
        syncHistory: [],
      };

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      expect(result).toBe(true);
    });

    it("同步状态无效（lastSyncedAt 为 0）时返回 true", () => {
      // Arrange
      const syncState: CommitSyncState = {
        lastSyncedSha: "abc123",
        lastSyncedAt: 0,
        totalCount: 100,
        syncHistory: [],
      };

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      expect(result).toBe(true);
    });

    it("超过 30 天未同步时返回 true", () => {
      // Arrange
      const syncState: CommitSyncState = {
        lastSyncedSha: "abc123",
        lastSyncedAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      expect(result).toBe(true);
    });

    it("正好 30 天未同步时返回 false（代码使用 < 而非 <=）", () => {
      // Arrange
      const syncState: CommitSyncState = {
        lastSyncedSha: "abc123",
        lastSyncedAt: Date.now() - 30 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      // 代码实现使用 < 而非 <=，所以正好 30 天时不触发全量同步
      expect(result).toBe(false);
    });

    it("30 天内同步时返回 false", () => {
      // Arrange
      const syncState: CommitSyncState = {
        lastSyncedSha: "abc123",
        lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      expect(result).toBe(false);
    });

    it("29 天前同步时返回 false", () => {
      // Arrange
      const syncState: CommitSyncState = {
        lastSyncedSha: "abc123",
        lastSyncedAt: Date.now() - 29 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      // Act
      const result = (service as any).shouldPerformFullSync(syncState);

      // Assert
      expect(result).toBe(false);
    });
  });

  describe("mergeCommits", () => {
    it("按 SHA 去重，保留新数据", () => {
      // Arrange
      const existingCommits: CommitDetailData[] = [
        {
          sha: "abc123",
          message: "Old commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          repository: "user/repo",
        },
        {
          sha: "def456",
          message: "Another commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      const newCommits: CommitDetailData[] = [
        {
          sha: "def456",
          message: "Updated commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          repository: "user/repo",
        },
        {
          sha: "ghi789",
          message: "New commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-03T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-03T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      // Act
      const result = (service as any).mergeCommits(existingCommits, newCommits);

      // Assert
      expect(result).toHaveLength(3);
      expect(result.map((c: CommitDetailData) => c.sha)).toEqual(
        expect.arrayContaining(["abc123", "def456", "ghi789"])
      );
      const def456Commit = result.find((c: CommitDetailData) => c.sha === "def456");
      expect(def456Commit?.message).toBe("Updated commit"); // 保留新数据
    });

    it("按 author.date 降序排序", () => {
      // Arrange
      const existingCommits: CommitDetailData[] = [
        {
          sha: "old1",
          message: "Old commit 1",
          author: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          repository: "user/repo",
        },
        {
          sha: "old2",
          message: "Old commit 2",
          author: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      const newCommits: CommitDetailData[] = [
        {
          sha: "new1",
          message: "New commit 1",
          author: { name: "User", email: "user@example.com", date: "2024-01-03T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-03T00:00:00Z" },
          repository: "user/repo",
        },
        {
          sha: "new2",
          message: "New commit 2",
          author: { name: "User", email: "user@example.com", date: "2024-01-04T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-04T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      // Act
      const result = (service as any).mergeCommits(existingCommits, newCommits);

      // Assert
      expect(result).toHaveLength(4);
      expect(result[0].sha).toBe("new2"); // 最新的在前
      expect(result[result.length - 1].sha).toBe("old1"); // 最旧的在后
      expect(result[0].author.date).toBe("2024-01-04T00:00:00Z");
      expect(result[result.length - 1].author.date).toBe("2024-01-01T00:00:00Z");
    });

    it("保留最新的 200 条", () => {
      // Arrange
      const existingCommits: CommitDetailData[] = Array.from({ length: 150 }, (_, i) => ({
        sha: `old${i}`,
        message: `Old commit ${i}`,
        author: {
          name: "User",
          email: "user@example.com",
          date: `2024-01-${String(Math.floor(i / 5) + 1).padStart(2, "0")}T00:00:00Z`,
        },
        committer: {
          name: "User",
          email: "user@example.com",
          date: `2024-01-${String(Math.floor(i / 5) + 1).padStart(2, "0")}T00:00:00Z`,
        },
        repository: "user/repo",
      }));

      const newCommits: CommitDetailData[] = Array.from({ length: 100 }, (_, i) => ({
        sha: `new${i}`,
        message: `New commit ${i}`,
        author: {
          name: "User",
          email: "user@example.com",
          date: `2024-02-${String(Math.floor(i / 5) + 1).padStart(2, "0")}T00:00:00Z`,
        },
        committer: {
          name: "User",
          email: "user@example.com",
          date: `2024-02-${String(Math.floor(i / 5) + 1).padStart(2, "0")}T00:00:00Z`,
        },
        repository: "user/repo",
      }));

      // Act
      const result = (service as any).mergeCommits(existingCommits, newCommits);

      // Assert
      expect(result).toHaveLength(200);
      // 应该保留最新的 200 条（所有 new commits + 部分 old commits）
      const newCommitsInResult = result.filter((c: CommitDetailData) =>
        c.sha.startsWith("new")
      );
      expect(newCommitsInResult.length).toBe(100); // 所有新 commits 都应该保留
    });

    it("空数组合并返回空数组", () => {
      // Arrange
      const existingCommits: CommitDetailData[] = [];
      const newCommits: CommitDetailData[] = [];

      // Act
      const result = (service as any).mergeCommits(existingCommits, newCommits);

      // Assert
      expect(result).toHaveLength(0);
    });

    it("仅新 Commits 时返回新 Commits（最多 200 条）", () => {
      // Arrange
      const existingCommits: CommitDetailData[] = [];
      const newCommits: CommitDetailData[] = Array.from({ length: 50 }, (_, i) => ({
        sha: `new${i}`,
        message: `New commit ${i}`,
        author: {
          name: "User",
          email: "user@example.com",
          date: `2024-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
        },
        committer: {
          name: "User",
          email: "user@example.com",
          date: `2024-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
        },
        repository: "user/repo",
      }));

      // Act
      const result = (service as any).mergeCommits(existingCommits, newCommits);

      // Assert
      expect(result).toHaveLength(50);
    });
  });

  describe("updateSyncHistory", () => {
    it("添加新记录并保留最近 5 条", () => {
      // Arrange
      const syncHistory: CommitSyncHistoryEntry[] = Array.from({ length: 5 }, (_, i) => ({
        syncedAt: i * 1000,
        newCommits: i * 10,
        mode: "full" as const,
      }));

      const newEntry: CommitSyncHistoryEntry = {
        syncedAt: 5000,
        newCommits: 10,
        mode: "incremental",
      };

      // Act
      const result = (service as any).updateSyncHistory(syncHistory, newEntry);

      // Assert
      expect(result).toHaveLength(5);
      expect(result[result.length - 1]).toEqual(newEntry);
      expect(result[0].syncedAt).toBe(1000); // 第一条记录被移除
    });

    it("历史记录少于 5 条时添加新记录", () => {
      // Arrange
      const syncHistory: CommitSyncHistoryEntry[] = [
        { syncedAt: 1000, newCommits: 10, mode: "full" },
        { syncedAt: 2000, newCommits: 20, mode: "incremental" },
      ];

      const newEntry: CommitSyncHistoryEntry = {
        syncedAt: 3000,
        newCommits: 30,
        mode: "incremental",
      };

      // Act
      const result = (service as any).updateSyncHistory(syncHistory, newEntry);

      // Assert
      expect(result).toHaveLength(3);
      expect(result[result.length - 1]).toEqual(newEntry);
    });

    it("空历史记录时添加第一条记录", () => {
      // Arrange
      const syncHistory: CommitSyncHistoryEntry[] = [];
      const newEntry: CommitSyncHistoryEntry = {
        syncedAt: 1000,
        newCommits: 10,
        mode: "full",
      };

      // Act
      const result = (service as any).updateSyncHistory(syncHistory, newEntry);

      // Assert
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(newEntry);
    });
  });

  describe("fetchNewCommits", () => {
    it("遇到 lastSyncedSha 时停止并返回 hitLastSynced = true", async () => {
      // Arrange
      const username = "testuser";
      const lastSyncedSha = "abc123";

      const mockCommits = [
        {
          sha: "new1",
          commit: {
            message: "New commit 1",
            author: { name: "User", email: "user@example.com", date: "2024-01-03T00:00:00Z" },
            committer: { name: "User", email: "user@example.com", date: "2024-01-03T00:00:00Z" },
          },
          repository: { full_name: "user/repo" },
        },
        {
          sha: "abc123", // lastSyncedSha
          commit: {
            message: "Last synced commit",
            author: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
            committer: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          },
          repository: { full_name: "user/repo" },
        },
      ];

      vi.spyOn(service, "fetchWithAuth").mockResolvedValue({
        ok: true,
        json: async () => ({
          total_count: 2,
          items: mockCommits,
        }),
      } as Response);

      // Act
      const result = await (service as any).fetchNewCommits(username, lastSyncedSha);

      // Assert
      expect(result.hitLastSynced).toBe(true);
      expect(result.newCommits).toHaveLength(1);
      expect(result.newCommits[0].sha).toBe("new1");
    });

    it("获取超过 300 条仍未遇到 lastSyncedSha 时停止并返回 hitLastSynced = false", async () => {
      // Arrange
      const username = "testuser";
      const lastSyncedSha = "not-found-sha";

      // Mock 返回 4 页数据，每页 100 条，总共 400 条
      let pageCount = 0;
      vi.spyOn(service, "fetchWithAuth").mockImplementation(async () => {
        pageCount++;
        const items = Array.from({ length: 100 }, (_, i) => ({
          sha: `commit-${pageCount}-${i}`,
          commit: {
            message: `Commit ${pageCount}-${i}`,
            author: {
              name: "User",
              email: "user@example.com",
              date: `2024-01-${String(pageCount).padStart(2, "0")}T00:00:00Z`,
            },
            committer: {
              name: "User",
              email: "user@example.com",
              date: `2024-01-${String(pageCount).padStart(2, "0")}T00:00:00Z`,
            },
          },
          repository: { full_name: "user/repo" },
        }));

        return {
          ok: true,
          json: async () => ({
            total_count: 400,
            items,
          }),
        } as Response;
      });

      // Act
      const result = await (service as any).fetchNewCommits(username, lastSyncedSha);

      // Assert
      expect(result.hitLastSynced).toBe(false);
      expect(result.newCommits.length).toBeGreaterThanOrEqual(300);
    });

    it("API 请求失败时返回空数组", async () => {
      // Arrange
      const username = "testuser";
      const lastSyncedSha = "abc123";

      vi.spyOn(service, "fetchWithAuth").mockResolvedValue({
        ok: false,
        status: 500,
      } as Response);

      // Act
      const result = await (service as any).fetchNewCommits(username, lastSyncedSha);

      // Assert
      expect(result.hitLastSynced).toBe(false);
      expect(result.newCommits).toHaveLength(0);
    });

    it("API 抛出异常时返回空数组", async () => {
      // Arrange
      const username = "testuser";
      const lastSyncedSha = "abc123";

      vi.spyOn(service, "fetchWithAuth").mockRejectedValue(new Error("Network error"));

      // Act
      const result = await (service as any).fetchNewCommits(username, lastSyncedSha);

      // Assert
      expect(result.hitLastSynced).toBe(false);
      expect(result.newCommits).toHaveLength(0);
    });
  });

  describe("fetchCommitsIncremental", () => {
    it("首次同步（syncState = null）时执行全量同步", async () => {
      // Arrange
      const username = "testuser";
      const syncState: CommitSyncState | null = null;
      const existingCommits: CommitDetailData[] = [];

      const mockCommits: CommitDetailData[] = [
        {
          sha: "commit1",
          message: "Commit 1",
          author: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      vi.spyOn(service as any, "fetchCommitsBySearch").mockResolvedValue(mockCommits);

      // Act
      const result = await service.fetchCommitsIncremental(
        username,
        syncState,
        existingCommits
      );

      // Assert
      expect(result.updateResult.mode).toBe("full");
      expect(result.updateResult.success).toBe(true);
      expect(result.commits).toEqual(mockCommits);
      expect(result.newSyncState.lastSyncedSha).toBe("commit1");
      expect(result.newSyncState.syncHistory).toHaveLength(1);
      expect(result.newSyncState.syncHistory[0].mode).toBe("full");
    });

    it("增量同步时调用 fetchNewCommits 并合并数据", async () => {
      // Arrange
      const username = "testuser";
      const syncState: CommitSyncState = {
        lastSyncedSha: "old1",
        lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      const existingCommits: CommitDetailData[] = [
        {
          sha: "old1",
          message: "Old commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      const newCommits: CommitDetailData[] = [
        {
          sha: "new1",
          message: "New commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-02T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      vi.spyOn(service as any, "fetchNewCommits").mockResolvedValue({
        newCommits,
        hitLastSynced: true,
      });

      // Act
      const result = await service.fetchCommitsIncremental(
        username,
        syncState,
        existingCommits
      );

      // Assert
      expect(result.updateResult.mode).toBe("incremental");
      expect(result.updateResult.success).toBe(true);
      expect(result.updateResult.hitLastSynced).toBe(true);
      expect(result.commits).toHaveLength(2);
      expect(result.commits[0].sha).toBe("new1"); // 最新的在前
      expect(result.newSyncState.lastSyncedSha).toBe("new1");
      expect(result.newSyncState.syncHistory).toHaveLength(1);
      expect(result.newSyncState.syncHistory[0].mode).toBe("incremental");
    });

    it("未遇到 lastSyncedSha 且获取超过 300 条时触发全量同步", async () => {
      // Arrange
      const username = "testuser";
      const syncState: CommitSyncState = {
        lastSyncedSha: "not-found",
        lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      const existingCommits: CommitDetailData[] = [];

      const manyNewCommits: CommitDetailData[] = Array.from({ length: 300 }, (_, i) => ({
        sha: `new${i}`,
        message: `New commit ${i}`,
        author: {
          name: "User",
          email: "user@example.com",
          date: `2024-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
        },
        committer: {
          name: "User",
          email: "user@example.com",
          date: `2024-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
        },
        repository: "user/repo",
      }));

      vi.spyOn(service as any, "fetchNewCommits").mockResolvedValue({
        newCommits: manyNewCommits,
        hitLastSynced: false,
      });

      vi.spyOn(service as any, "fetchCommitsBySearch").mockResolvedValue(manyNewCommits);

      // Act
      const result = await service.fetchCommitsIncremental(
        username,
        syncState,
        existingCommits
      );

      // Assert
      expect(result.updateResult.mode).toBe("full");
      expect(result.updateResult.success).toBe(true);
    });

    it("API 失败时返回现有数据并记录错误", async () => {
      // Arrange
      const username = "testuser";
      const syncState: CommitSyncState = {
        lastSyncedSha: "old1",
        lastSyncedAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      const existingCommits: CommitDetailData[] = [
        {
          sha: "old1",
          message: "Old commit",
          author: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      vi.spyOn(service as any, "fetchNewCommits").mockRejectedValue(
        new Error("API error")
      );

      // Act
      const result = await service.fetchCommitsIncremental(
        username,
        syncState,
        existingCommits
      );

      // Assert
      expect(result.updateResult.success).toBe(false);
      expect(result.updateResult.error).toBeDefined();
      expect(result.commits).toEqual(existingCommits); // 返回现有数据
      expect(result.newSyncState.syncHistory[0].error).toBeDefined();
    });

    it("超过 30 天未同步时自动执行全量同步", async () => {
      // Arrange
      const username = "testuser";
      const syncState: CommitSyncState = {
        lastSyncedSha: "old1",
        lastSyncedAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
        totalCount: 100,
        syncHistory: [],
      };

      const existingCommits: CommitDetailData[] = [];
      const mockCommits: CommitDetailData[] = [
        {
          sha: "commit1",
          message: "Commit 1",
          author: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          committer: { name: "User", email: "user@example.com", date: "2024-01-01T00:00:00Z" },
          repository: "user/repo",
        },
      ];

      vi.spyOn(service as any, "fetchCommitsBySearch").mockResolvedValue(mockCommits);

      // Act
      const result = await service.fetchCommitsIncremental(
        username,
        syncState,
        existingCommits
      );

      // Assert
      expect(result.updateResult.mode).toBe("full");
      expect(result.updateResult.success).toBe(true);
    });
  });
});

