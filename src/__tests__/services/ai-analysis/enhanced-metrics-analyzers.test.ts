/**
 * Unit Tests: AI Analysis Enhanced Metrics Analyzers
 *
 * Test suite for the 7 new algorithm analyzers:
 * - max_consecutive_days (commits-based)
 * - top_repositories (commits-based)
 * - longest_break (commits-based)
 * - total_lines_of_code (timeStats-based)
 * - weekly_code_trend (timeStats-based)
 * - monthly_code_stats (timeStats-based)
 * - busiest_day (timeStats-based)
 *
 * @see docs/prd/2025-12-31-ai-analysis-enhanced-metrics-prd.md
 * @see docs/test-cases/ai-analysis-enhanced-metrics-test-cases.md
 */

import { describe, it, expect } from "vitest";
import {
  analyzeMaxConsecutiveDays,
  analyzeTopRepositories,
  analyzeLongestBreak,
  analyzeTotalLinesOfCode,
  analyzeWeeklyCodeTrend,
  analyzeMonthlyCodeStats,
  analyzeBusiestDay,
} from "@/services/ai-analysis/analyzers/algorithm-analyzers";
import type { UserData, GitHubExtendedData } from "@/shared/types/core";

// ============================================================================
// Test Fixtures
// ============================================================================

const createMockUserData = (): UserData => ({
  login: "testuser",
  avatarUrl: "https://example.com/avatar.png",
  name: "Test User",
  bio: "Test bio",
  company: null,
  location: null,
  email: null,
  blog: null,
  publicRepos: 10,
  followers: 100,
  following: 50,
  createdAt: "2020-01-01T00:00:00Z",
  commits: 500,
  pullRequests: 50,
  issues: 30,
  totalStars: 200,
  languageStats: {},
  calculatedScore: 0,
});

const createMockExtendedData = (
  overrides: Partial<GitHubExtendedData> = {}
): GitHubExtendedData => ({
  recentRepositories: [],
  popularRepositories: [],
  recentActivities: [],
  commits: [],
  timeStats: [],
  ...overrides,
});

// ============================================================================
// analyzeMaxConsecutiveDays Tests
// ============================================================================

describe("analyzeMaxConsecutiveDays", () => {
  it("EM-ALGO-001: returns correct consecutive days count", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-02T10:00:00Z" },
        },
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-03T10:00:00Z" },
        },
        {
          sha: "4",
          repository: "test/repo",
          author: { date: "2024-01-05T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert
    expect(result).toBe("3");
  });

  it("EM-ALGO-002: returns '1' for single day commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-01T14:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert
    expect(result).toBe("1");
  });

  it("EM-ALGO-003: returns 'insufficient_data' for empty commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ commits: [] });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert
    expect(result).toBe("insufficient_data");
  });

  it("EM-ALGO-004: uses UTC for date calculation (timezone handling)", () => {
    // Arrange
    const userData = createMockUserData();
    // Both dates are 2024-01-01 in UTC (23:59 and 16:01 UTC respectively)
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T23:59:00+00:00" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-01T16:01:00+00:00" },
        },
      ],
    });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert - Both are same UTC day, so consecutive count is 1
    expect(result).toBe("1");
  });

  it("handles commits without author date gracefully", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        { sha: "2", repository: "test/repo", author: {} as any },
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-02T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert
    expect(result).toBe("2");
  });

  it("EM-EDGE-003: same day multiple commits count as 1 day", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T08:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-01T16:00:00Z" },
        },
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-01T20:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert
    expect(result).toBe("1");
  });

  it("handles long consecutive streaks correctly", () => {
    // Arrange
    const userData = createMockUserData();
    const commits = [];
    for (let i = 0; i < 30; i++) {
      const date = new Date(2024, 0, i + 1);
      commits.push({
        sha: `sha-${i}`,
        repository: "test/repo",
        author: { date: date.toISOString() },
      });
    }
    const extendedData = createMockExtendedData({ commits });

    // Act
    const result = analyzeMaxConsecutiveDays(userData, extendedData);

    // Assert
    expect(result).toBe("30");
  });
});

// ============================================================================
// analyzeTopRepositories Tests
// ============================================================================

describe("analyzeTopRepositories", () => {
  it("EM-ALGO-005: returns top 3 repositories sorted by commit count", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "owner/repo-a",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "owner/repo-a",
          author: { date: "2024-01-02T10:00:00Z" },
        },
        {
          sha: "3",
          repository: "owner/repo-a",
          author: { date: "2024-01-03T10:00:00Z" },
        },
        {
          sha: "4",
          repository: "owner/repo-b",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "5",
          repository: "owner/repo-b",
          author: { date: "2024-01-02T10:00:00Z" },
        },
        {
          sha: "6",
          repository: "owner/repo-c",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "7",
          repository: "owner/repo-d",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "8",
          repository: "owner/repo-d",
          author: { date: "2024-01-02T10:00:00Z" },
        },
        {
          sha: "9",
          repository: "owner/repo-d",
          author: { date: "2024-01-03T10:00:00Z" },
        },
        {
          sha: "10",
          repository: "owner/repo-d",
          author: { date: "2024-01-04T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeTopRepositories(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toEqual({ repository: "owner/repo-d", commits: 4 });
    expect(parsed[1]).toEqual({ repository: "owner/repo-a", commits: 3 });
    expect(parsed[2]).toEqual({ repository: "owner/repo-b", commits: 2 });
  });

  it("EM-ALGO-006: returns all repos when less than 3", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "owner/repo-a",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "owner/repo-a",
          author: { date: "2024-01-02T10:00:00Z" },
        },
        {
          sha: "3",
          repository: "owner/repo-b",
          author: { date: "2024-01-01T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeTopRepositories(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ repository: "owner/repo-a", commits: 2 });
    expect(parsed[1]).toEqual({ repository: "owner/repo-b", commits: 1 });
  });

  it("EM-ALGO-007: returns empty array for empty commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ commits: [] });

    // Act
    const result = analyzeTopRepositories(userData, extendedData);

    // Assert
    expect(result).toBe("[]");
  });

  it("EM-ALGO-008: repository name format is owner/repo", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "my-org/my-repo-name",
          author: { date: "2024-01-01T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeTopRepositories(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed[0].repository).toBe("my-org/my-repo-name");
  });

  it("handles commits without repository field", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "owner/repo-a",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: undefined as any,
          author: { date: "2024-01-02T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeTopRepositories(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({ repository: "owner/repo-a", commits: 1 });
  });
});

// ============================================================================
// analyzeLongestBreak Tests
// ============================================================================

describe("analyzeLongestBreak", () => {
  it("EM-ALGO-009: returns correct max gap in days", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-05T10:00:00Z" },
        },
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-20T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeLongestBreak(userData, extendedData);

    // Assert
    expect(result).toBe("15");
  });

  it("EM-ALGO-010: returns gap for consecutive days", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-02T10:00:00Z" },
        },
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-03T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeLongestBreak(userData, extendedData);

    // Assert
    expect(result).toBe("1");
  });

  it("EM-ALGO-011: returns 'insufficient_data' for single commit", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeLongestBreak(userData, extendedData);

    // Assert
    expect(result).toBe("insufficient_data");
  });

  it("EM-ALGO-012: returns 'insufficient_data' for empty commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ commits: [] });

    // Act
    const result = analyzeLongestBreak(userData, extendedData);

    // Assert
    expect(result).toBe("insufficient_data");
  });

  it("EM-EDGE-002: same day commits result in 0 gap", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T08:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-01T16:00:00Z" },
        },
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-02T08:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeLongestBreak(userData, extendedData);

    // Assert
    expect(result).toBe("1");
  });

  it("handles out-of-order commit dates", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "3",
          repository: "test/repo",
          author: { date: "2024-01-20T10:00:00Z" },
        },
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-01T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-10T10:00:00Z" },
        },
      ],
    });

    // Act
    const result = analyzeLongestBreak(userData, extendedData);

    // Assert - Should still find the correct max gap (10 days between Jan 10 and Jan 20)
    expect(result).toBe("10");
  });
});

// ============================================================================
// analyzeTotalLinesOfCode Tests
// ============================================================================

describe("analyzeTotalLinesOfCode", () => {
  it("EM-ALGO-013: returns correct totals from timeStats", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          contributors: [
            {
              weeks: [
                { w: 1704672000, a: 100, d: 20, c: 5 },
                { w: 1705276800, a: 50, d: 10, c: 3 },
              ],
            },
          ],
        },
        {
          contributors: [{ weeks: [{ w: 1704672000, a: 200, d: 50, c: 10 }] }],
        },
      ],
    });

    // Act
    const result = analyzeTotalLinesOfCode(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toEqual({ added: 350, deleted: 80, net: 270 });
  });

  it("prefers codeFrequency over legacy contributors when both are present", () => {
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          codeFrequency: [[1704672000, 1000, 100]],
          contributors: [{ weeks: [{ w: 1704672000, a: 1, d: 1, c: 1 }] }],
        },
      ],
    });

    const result = analyzeTotalLinesOfCode(userData, extendedData);
    const parsed = JSON.parse(result);

    expect(parsed).toEqual({ added: 1000, deleted: 100, net: 900 });
  });

  it("EM-ALGO-014: returns 'requires_time_stats' for undefined timeStats", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ timeStats: undefined });

    // Act
    const result = analyzeTotalLinesOfCode(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("EM-ALGO-015: returns 'requires_time_stats' for empty timeStats", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ timeStats: [] });

    // Act
    const result = analyzeTotalLinesOfCode(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("EM-EDGE-006: handles zero values correctly", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { codeFrequency: [[1704672000, 0, 0]] },
      ],
    });

    // Act
    const result = analyzeTotalLinesOfCode(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toEqual({ added: 0, deleted: 0, net: 0 });
  });

  it("handles missing line stats gracefully", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [{ codeFrequency: [] }],
    });

    // Act
    const result = analyzeTotalLinesOfCode(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("handles multiple contributors correctly", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          contributors: [
            { weeks: [{ w: 1704672000, a: 100, d: 20, c: 5 }] },
            { weeks: [{ w: 1704672000, a: 50, d: 10, c: 3 }] },
          ],
        },
      ],
    });

    // Act
    const result = analyzeTotalLinesOfCode(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toEqual({ added: 150, deleted: 30, net: 120 });
  });
});

// ============================================================================
// analyzeWeeklyCodeTrend Tests
// ============================================================================

describe("analyzeWeeklyCodeTrend", () => {
  it("EM-ALGO-016: returns aggregated weekly data sorted by week", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          contributors: [
            {
              weeks: [
                { w: 1704672000, a: 100, d: 20, c: 5 }, // 2024-01-08
                { w: 1705276800, a: 50, d: 10, c: 3 }, // 2024-01-15
              ],
            },
          ],
        },
      ],
    });

    // Act
    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(2);
    expect(parsed[0].week).toBe("2024-01-08");
    expect(parsed[0].added).toBe(100);
    expect(parsed[0].deleted).toBe(20);
    expect(parsed[1].week).toBe("2024-01-15");
  });

  it("EM-ALGO-017: week format is YYYY-MM-DD", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { contributors: [{ weeks: [{ w: 1704672000, a: 10, d: 5, c: 2 }] }] },
      ],
    });

    // Act
    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed[0].week).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("EM-ALGO-018: returns 'requires_time_stats' when no timeStats and no commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ timeStats: [] });

    // Act
    const result = analyzeWeeklyCodeTrend(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("falls back to commits when timeStats is empty but commits exist", () => {
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-01-07T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-01-08T10:00:00Z" },
        },
      ],
      timeStats: [],
    });

    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result) as Array<{ week: string; commits: number }>;

    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0]).toHaveProperty("commits");
    expect(parsed[0]).not.toHaveProperty("added");
  });

  it("returns 'requires_time_stats' when timeStats repos have empty contributors", () => {
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { contributors: [], commitActivity: [] },
        { contributors: [], commitActivity: [] },
      ],
    });

    const result = analyzeWeeklyCodeTrend(userData, extendedData);

    expect(result).toBe("requires_time_stats");
  });

  it("aggregates data from multiple repos for same week", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { contributors: [{ weeks: [{ w: 1704672000, a: 100, d: 20, c: 5 }] }] },
        { contributors: [{ weeks: [{ w: 1704672000, a: 50, d: 10, c: 3 }] }] },
      ],
    });

    // Act
    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(1);
    expect(parsed[0].added).toBe(150);
    expect(parsed[0].deleted).toBe(30);
  });

  it("sorts weeks in ascending order", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          contributors: [
            {
              weeks: [
                { w: 1706486400, a: 30, d: 5, c: 2 }, // 2024-01-29 (later)
                { w: 1704672000, a: 100, d: 20, c: 5 }, // 2024-01-08 (earlier)
              ],
            },
          ],
        },
      ],
    });

    // Act
    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed[0].week).toBe("2024-01-08");
    expect(parsed[1].week).toBe("2024-01-29");
  });

  it("truncates to the most recent 52 weeks when more data exists", () => {
    const userData = createMockUserData();
    const baseWeek = 1704672000;
    const weekSeconds = 7 * 24 * 60 * 60;
    const weeks = Array.from({ length: 53 }, (_, index) => ({
      w: baseWeek + index * weekSeconds,
      a: index + 1,
      d: 1,
      c: 1,
    }));

    const extendedData = createMockExtendedData({
      timeStats: [{ contributors: [{ weeks }] }],
    });

    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result);

    expect(parsed).toHaveLength(52);
    expect(parsed[0].week).toBe("2024-01-15");
    expect(parsed[51].added).toBe(53);
  });
});

// ============================================================================
// analyzeMonthlyCodeStats Tests
// ============================================================================

describe("analyzeMonthlyCodeStats", () => {
  it("EM-ALGO-019: returns monthly aggregated data", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          contributors: [
            {
              weeks: [
                { w: 1704672000, a: 100, d: 20, c: 5 }, // Jan 2024
                { w: 1705276800, a: 50, d: 10, c: 3 }, // Jan 2024
                { w: 1707264000, a: 200, d: 40, c: 10 }, // Feb 2024
              ],
            },
          ],
        },
      ],
    });

    // Act
    const result = analyzeMonthlyCodeStats(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(2);
    expect(parsed[0].month).toBe("2024-01");
    expect(parsed[0].added).toBe(150); // 100 + 50
    expect(parsed[1].month).toBe("2024-02");
    expect(parsed[1].added).toBe(200);
  });

  it("EM-ALGO-020: returns only actual months when less than 12", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { contributors: [{ weeks: [{ w: 1704672000, a: 100, d: 20, c: 5 }] }] },
      ],
    });

    // Act
    const result = analyzeMonthlyCodeStats(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed).toHaveLength(1);
  });

  it("EM-ALGO-021: month format is YYYY-MM", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { contributors: [{ weeks: [{ w: 1704672000, a: 100, d: 20, c: 5 }] }] },
      ],
    });

    // Act
    const result = analyzeMonthlyCodeStats(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed[0].month).toMatch(/^\d{4}-\d{2}$/);
  });

  it("EM-ALGO-022: returns 'requires_time_stats' when no timeStats", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ timeStats: [] });

    // Act
    const result = analyzeMonthlyCodeStats(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("returns 'requires_time_stats' when timeStats repos have empty contributors", () => {
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        { contributors: [], commitActivity: [] },
        { contributors: [], commitActivity: [] },
      ],
    });

    const result = analyzeMonthlyCodeStats(userData, extendedData);

    expect(result).toBe("requires_time_stats");
  });

  it("limits to last 12 months", () => {
    // Arrange - Create data for 15 months
    const userData = createMockUserData();
    const weeks = [];
    for (let i = 0; i < 15; i++) {
      const date = new Date(2023, i, 8); // Different months
      weeks.push({ w: Math.floor(date.getTime() / 1000), a: 100, d: 20, c: 5 });
    }
    const extendedData = createMockExtendedData({
      timeStats: [{ contributors: [{ weeks }] }],
    });

    // Act
    const result = analyzeMonthlyCodeStats(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed.length).toBeLessThanOrEqual(12);
  });

  it("sorts months in ascending order", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          contributors: [
            {
              weeks: [
                { w: 1709251200, a: 50, d: 10, c: 3 }, // Mar 2024
                { w: 1704672000, a: 100, d: 20, c: 5 }, // Jan 2024
                { w: 1707264000, a: 200, d: 40, c: 10 }, // Feb 2024
              ],
            },
          ],
        },
      ],
    });

    // Act
    const result = analyzeMonthlyCodeStats(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed[0].month).toBe("2024-01");
    expect(parsed[1].month).toBe("2024-02");
    expect(parsed[2].month).toBe("2024-03");
  });
});

// ============================================================================
// analyzeBusiestDay Tests
// ============================================================================

describe("analyzeBusiestDay", () => {
  it("EM-ALGO-023: returns date with most commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          commitActivity: [
            // Week starting 2024-01-07 (Sunday)
            { week: 1704585600, days: [0, 5, 12, 8, 3, 7, 0], total: 35 },
          ],
        },
      ],
    });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed.commits).toBe(12);
    expect(parsed.date).toBe("2024-01-09"); // Tuesday has 12 commits
  });

  it("EM-ALGO-024: date format is YYYY-MM-DD", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          commitActivity: [
            { week: 1704585600, days: [0, 5, 0, 0, 0, 0, 0], total: 5 },
          ],
        },
      ],
    });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert
    expect(parsed.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("EM-ALGO-025: returns 'requires_time_stats' when no timeStats and no commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({ timeStats: [] });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("falls back to commits when commitActivity is empty but commits exist", () => {
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      commits: [
        {
          sha: "1",
          repository: "test/repo",
          author: { date: "2024-03-15T10:00:00Z" },
        },
        {
          sha: "2",
          repository: "test/repo",
          author: { date: "2024-03-15T12:00:00Z" },
        },
      ],
      timeStats: [
        {
          commitActivity: [],
          contributors: [],
        },
      ],
    });

    const result = analyzeBusiestDay(userData, extendedData);
    expect(JSON.parse(result)).toEqual({
      date: "2024-03-15",
      commits: 2,
    });
  });

  it("EM-ALGO-026: returns 'requires_time_stats' when all days have zero commits", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          commitActivity: [
            { week: 1704585600, days: [0, 0, 0, 0, 0, 0, 0], total: 0 },
          ],
        },
      ],
    });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("aggregates commits across multiple weeks and repos", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          commitActivity: [
            { week: 1704585600, days: [0, 5, 0, 0, 0, 0, 0], total: 5 }, // Monday: 5
            { week: 1705190400, days: [0, 10, 0, 0, 0, 0, 0], total: 10 }, // Monday another week: 10
          ],
        },
        {
          commitActivity: [
            { week: 1704585600, days: [0, 3, 0, 0, 0, 0, 0], total: 3 }, // Same Monday: 3
          ],
        },
      ],
    });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);
    const parsed = JSON.parse(result);

    // Assert - The second Monday (10 commits) should be busiest, or first if aggregated on same date
    expect(parsed.commits).toBeGreaterThanOrEqual(8); // Either 8 (5+3) or 10
  });

  it("handles missing commitActivity gracefully", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [{ commitActivity: undefined as any }],
    });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });

  it("handles invalid days array gracefully", () => {
    // Arrange
    const userData = createMockUserData();
    const extendedData = createMockExtendedData({
      timeStats: [
        {
          commitActivity: [
            { week: 1704585600, days: [1, 2, 3], total: 6 }, // Invalid: only 3 days
          ],
        },
      ],
    });

    // Act
    const result = analyzeBusiestDay(userData, extendedData);

    // Assert
    expect(result).toBe("requires_time_stats");
  });
});
