/**
 * Unit tests for analyzer-formatter utilities - UX Optimization Features
 * Tests the new display modes and formatting behaviors for enhanced metrics
 *
 * Based on PRD: 2025-12-31-ai-analysis-enhanced-metrics-ux-optimization-prd.md
 * Test Cases: ai-analysis-enhanced-metrics-ux-optimization-test-cases.md
 */

import {
  getDisplayText,
  isDataMissing,
} from "@/client/lib/utils/analyzer-formatter";
import type { AnalysisItem } from "@/shared/types/ai/core";

describe("analyzer-formatter - UX Optimization Features", () => {
  // Helper function to create AnalysisItem
  const createItem = (
    name: string,
    value: string,
    source: AnalysisItem["source"] = "events"
  ): AnalysisItem => ({
    name,
    value,
    source,
    usedLLM: false,
  });

  describe("getDisplayText with total_commit_output", () => {
    const validJsonValue = JSON.stringify({
      totalCommits: 116276,
      activeWeeks: 42,
      peakWeekCommits: 120,
      source: "participation",
    });

    describe("overview mode", () => {
      it("should return total commits", () => {
        const item = createItem(
          "total_commit_output",
          validJsonValue,
          "time_stats"
        );

        const result = getDisplayText(item, "overview");

        expect(result.display).toBe("116,276 次提交");
        expect(result.raw).toBe(validJsonValue);
      });

      it("should handle zero total commits", () => {
        const zeroValue = JSON.stringify({
          totalCommits: 0,
          activeWeeks: 0,
          peakWeekCommits: 0,
          source: "activity",
        });
        const item = createItem("total_commit_output", zeroValue, "time_stats");

        const result = getDisplayText(item, "overview");

        expect(result.display).toBe("0 次提交");
      });
    });

    describe("detail mode", () => {
      it("should return total commits and active weeks", () => {
        const item = createItem(
          "total_commit_output",
          validJsonValue,
          "time_stats"
        );

        const result = getDisplayText(item, "detail");

        expect(result.display).toBe("总提交 116,276，活跃 42 周");
        expect(result.raw).toBe(validJsonValue);
      });
    });

    describe("error handling", () => {
      it("should not throw error with invalid JSON", () => {
        const item = createItem(
          "total_commit_output",
          "{invalid json",
          "time_stats"
        );

        expect(() => getDisplayText(item, "overview")).not.toThrow();
      });
    });
  });

  describe("getDisplayText with top_repositories", () => {
    const threeReposValue = JSON.stringify([
      { repository: "owner/repo1", commits: 123 },
      { repository: "owner/repo2", commits: 456 },
      { repository: "owner/repo3", commits: 789 },
    ]);

    describe("overview mode", () => {
      it("should return only the first repository", () => {
        // Arrange
        const item = createItem("top_repositories", threeReposValue);

        // Act
        const result = getDisplayText(item, "overview");

        // Assert
        expect(result.display).toBe("owner/repo1 (123 次提交)");
        expect(result.raw).toBe(threeReposValue);
      });

      it("should return '暂无仓库数据' for empty array", () => {
        // Arrange
        const item = createItem("top_repositories", "[]");

        // Act
        const result = getDisplayText(item, "overview");

        // Assert
        expect(result.display).toBe("暂无仓库数据");
        expect(result.raw).toBe("[]");
      });

      it("should return '暂无仓库数据' for empty array in Chinese", () => {
        // Arrange
        const item = createItem("top_repositories", "[]");

        // Act
        const result = getDisplayText(item, "overview");

        // Assert
        expect(result.display).toBe("暂无仓库数据");
      });
    });

    describe("detail mode", () => {
      it("should return all repositories as comma-separated list", () => {
        // Arrange
        const item = createItem("top_repositories", threeReposValue);

        // Act
        const result = getDisplayText(item, "detail");

        // Assert
        expect(result.display).toBe(
          "owner/repo1 (123), owner/repo2 (456), owner/repo3 (789)"
        );
        expect(result.raw).toBe(threeReposValue);
      });

      it("should handle single repository", () => {
        // Arrange
        const singleRepo = JSON.stringify([
          { repository: "single/repo", commits: 100 },
        ]);
        const item = createItem("top_repositories", singleRepo);

        // Act
        const result = getDisplayText(item, "detail");

        // Assert
        expect(result.display).toBe("single/repo (100)");
      });
    });

    describe("error handling", () => {
      it("should not throw error with invalid JSON", () => {
        // Arrange
        const item = createItem("top_repositories", "[invalid");

        // Act & Assert
        expect(() => getDisplayText(item, "overview")).not.toThrow();
      });
    });
  });

  describe("getDisplayText with weekly_commit_trend", () => {
    it("should return summary with week count", () => {
      // Arrange
      const value = JSON.stringify([
        { week_start: "2024-01-01", added: 1234, deleted: 567, net: 667 },
      ]);
      const item = createItem("weekly_commit_trend", value, "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("1 周");
      expect(result.raw).toBe(value);
    });

    it("should return summary with week count in Chinese", () => {
      // Arrange
      const value = JSON.stringify([
        { week_start: "2024-01-01", added: 1234, deleted: 567, net: 667 },
        { week_start: "2024-01-08", added: 2345, deleted: 890, net: 1455 },
      ]);
      const item = createItem("weekly_commit_trend", value, "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("2 周");
    });

    it("should handle 52 weeks of data", () => {
      // Arrange
      const weeks = Array.from({ length: 52 }, (_, i) => ({
        week_start: `2024-01-${String(i + 1).padStart(2, "0")}`,
        added: 100,
        deleted: 50,
        net: 50,
      }));
      const value = JSON.stringify(weeks);
      const item = createItem("weekly_commit_trend", value, "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("52 周");
    });

    it("should handle empty array gracefully", () => {
      // Arrange
      const item = createItem("weekly_commit_trend", "[]", "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("0 周");
    });
  });

  describe("getDisplayText with monthly_commit_stats", () => {
    it("should return summary with month count", () => {
      // Arrange
      const value = JSON.stringify([
        { month: "2024-01", added: 5678, deleted: 1234, net: 4444 },
      ]);
      const item = createItem("monthly_commit_stats", value, "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("1 个月");
      expect(result.raw).toBe(value);
    });

    it("should return summary with month count in Chinese", () => {
      // Arrange
      const months = Array.from({ length: 12 }, (_, i) => ({
        month: `2024-${String(i + 1).padStart(2, "0")}`,
        added: 1000,
        deleted: 500,
        net: 500,
      }));
      const value = JSON.stringify(months);
      const item = createItem("monthly_commit_stats", value, "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("12 个月");
    });

    it("should handle empty array gracefully", () => {
      // Arrange
      const item = createItem("monthly_commit_stats", "[]", "time_stats");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("0 个月");
    });
  });

  describe("getDisplayText with busiest_day", () => {
    it("should return formatted date and commits count", () => {
      // Arrange
      const value = JSON.stringify({ date: "2024-03-15", commits: 45 });
      const item = createItem("busiest_day", value);

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("2024-03-15 (45 次提交)");
      expect(result.raw).toBe(value);
    });

    it("should handle single commit", () => {
      // Arrange
      const value = JSON.stringify({ date: "2024-01-01", commits: 1 });
      const item = createItem("busiest_day", value);

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("2024-01-01 (1 次提交)");
    });
  });

  describe("getDisplayText backward compatibility", () => {
    it("should default to detail mode when mode parameter is not provided", () => {
      const value = JSON.stringify({
        totalCommits: 500,
        activeWeeks: 10,
        peakWeekCommits: 20,
        source: "participation",
      });
      const item = createItem("total_commit_output", value, "time_stats");

      const result = getDisplayText(item);

      expect(result.display).toBe("总提交 500，活跃 10 周");
      expect(result.raw).toBe(value);
    });

    it("should maintain existing behavior for non-mode-aware fields", () => {
      // Arrange
      const item = createItem("commit_density", "3.2 PerDay");

      // Act
      const resultWithMode = getDisplayText(item, "detail");
      const resultWithoutMode = getDisplayText(item);

      // Assert
      expect(resultWithMode.display).toBe(resultWithoutMode.display);
    });
  });

  describe("getDisplayText with requires_time_stats", () => {
    it("should return formatted special value message", () => {
      // Arrange
      const item = createItem(
        "total_commit_output",
        "requires_time_stats",
        "time_stats"
      );

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("需要活跃时间统计数据");
      expect(result.raw).toBe("requires_time_stats");
    });

    it("should handle requires_time_stats for any field", () => {
      // Arrange
      const item = createItem(
        "weekly_commit_trend",
        "requires_time_stats",
        "time_stats"
      );

      // Act
      const result = getDisplayText(item, "overview");

      // Assert
      expect(result.display).toBe("需要活跃时间统计数据");
    });
  });

  describe("getDisplayText with max_consecutive_days", () => {
    it("should return numeric value with '天' suffix", () => {
      // Arrange
      const item = createItem("max_consecutive_days", "15");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("15 天");
      expect(result.raw).toBe("15");
    });

    it("should handle insufficient_data value", () => {
      // Arrange
      const item = createItem("max_consecutive_days", "insufficient_data");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("数据不足");
      expect(result.raw).toBe("insufficient_data");
    });
  });

  describe("getDisplayText with longest_break", () => {
    it("should return numeric value with '天' suffix", () => {
      // Arrange
      const item = createItem("longest_break", "30");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("30 天");
      expect(result.raw).toBe("30");
    });

    it("should handle single day", () => {
      // Arrange
      const item = createItem("longest_break", "1");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("1 天");
    });

    it("should handle insufficient_data value", () => {
      // Arrange
      const item = createItem("longest_break", "insufficient_data");

      // Act
      const result = getDisplayText(item, "detail");

      // Assert
      expect(result.display).toBe("数据不足");
    });
  });

  describe("isDataMissing", () => {
    it("should return true for requires_time_stats", () => {
      // Act & Assert
      expect(isDataMissing("requires_time_stats")).toBe(true);
    });

    it("should return true for insufficient_data", () => {
      // Act & Assert
      expect(isDataMissing("insufficient_data")).toBe(true);
    });

    it("should return true for analysis_failed", () => {
      // Act & Assert
      expect(isDataMissing("analysis_failed")).toBe(true);
    });

    it("should return true for inactive", () => {
      // Act & Assert
      expect(isDataMissing("inactive")).toBe(true);
    });

    it("should return false for valid numeric value", () => {
      // Act & Assert
      expect(isDataMissing("15")).toBe(false);
    });

    it("should return false for valid JSON value", () => {
      // Act & Assert
      expect(isDataMissing('{"net": 100}')).toBe(false);
    });

    it("should return false for empty string", () => {
      // Act & Assert
      expect(isDataMissing("")).toBe(false);
    });
  });
});
