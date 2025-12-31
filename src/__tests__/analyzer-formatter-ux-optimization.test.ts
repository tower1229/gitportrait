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
  type DisplayMode,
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

  describe("getDisplayText with total_lines_of_code", () => {
    const validJsonValue = JSON.stringify({
      added: 158432,
      deleted: 42156,
      net: 116276,
    });

    describe("overview mode", () => {
      it("should return only net lines of code in English locale", () => {
        // Arrange
        const item = createItem(
          "total_lines_of_code",
          validJsonValue,
          "time_stats"
        );

        // Act
        const result = getDisplayText(item, "en", "overview");

        // Assert
        expect(result.display).toBe("116,276 lines of code");
        expect(result.raw).toBe(validJsonValue);
      });

      it("should return only net lines of code in Chinese locale", () => {
        // Arrange
        const item = createItem(
          "total_lines_of_code",
          validJsonValue,
          "time_stats"
        );

        // Act
        const result = getDisplayText(item, "zh", "overview");

        // Assert
        expect(result.display).toBe("116,276行代码");
        expect(result.raw).toBe(validJsonValue);
      });

      it("should handle zero net value", () => {
        // Arrange
        const zeroValue = JSON.stringify({ added: 100, deleted: 100, net: 0 });
        const item = createItem("total_lines_of_code", zeroValue, "time_stats");

        // Act
        const result = getDisplayText(item, "en", "overview");

        // Assert
        expect(result.display).toBe("0 lines of code");
      });

      it("should handle missing net property gracefully", () => {
        // Arrange
        const missingNet = JSON.stringify({ added: 100, deleted: 50 });
        const item = createItem(
          "total_lines_of_code",
          missingNet,
          "time_stats"
        );

        // Act
        const result = getDisplayText(item, "en", "overview");

        // Assert
        expect(result.display).toBe("0 lines of code");
      });
    });

    describe("detail mode", () => {
      it("should return complete information with Added, Deleted, Net", () => {
        // Arrange
        const item = createItem(
          "total_lines_of_code",
          validJsonValue,
          "time_stats"
        );

        // Act
        const result = getDisplayText(item, "en", "detail");

        // Assert
        expect(result.display).toBe(
          "Added: 158,432, Deleted: 42,156, Net: 116,276"
        );
        expect(result.raw).toBe(validJsonValue);
      });

      it("should handle zero values in detail mode", () => {
        // Arrange
        const zeroValue = JSON.stringify({ added: 0, deleted: 0, net: 0 });
        const item = createItem("total_lines_of_code", zeroValue, "time_stats");

        // Act
        const result = getDisplayText(item, "en", "detail");

        // Assert
        expect(result.display).toBe("Added: 0, Deleted: 0, Net: 0");
      });
    });

    describe("error handling", () => {
      it("should not throw error with invalid JSON", () => {
        // Arrange
        const item = createItem(
          "total_lines_of_code",
          "{invalid json",
          "time_stats"
        );

        // Act & Assert
        expect(() => getDisplayText(item, "en", "overview")).not.toThrow();
      });

      it("should return raw value with invalid JSON", () => {
        // Arrange
        const invalidJson = "{invalid json";
        const item = createItem(
          "total_lines_of_code",
          invalidJson,
          "time_stats"
        );

        // Act
        const result = getDisplayText(item, "en", "overview");

        // Assert
        expect(result.raw).toBe(invalidJson);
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
        const result = getDisplayText(item, "en", "overview");

        // Assert
        expect(result.display).toBe("owner/repo1 (123 commits)");
        expect(result.raw).toBe(threeReposValue);
      });

      it("should return 'No repository data' for empty array in English", () => {
        // Arrange
        const item = createItem("top_repositories", "[]");

        // Act
        const result = getDisplayText(item, "en", "overview");

        // Assert
        expect(result.display).toBe("No repository data");
        expect(result.raw).toBe("[]");
      });

      it("should return '暂无仓库数据' for empty array in Chinese", () => {
        // Arrange
        const item = createItem("top_repositories", "[]");

        // Act
        const result = getDisplayText(item, "zh", "overview");

        // Assert
        expect(result.display).toBe("暂无仓库数据");
      });
    });

    describe("detail mode", () => {
      it("should return all repositories as comma-separated list", () => {
        // Arrange
        const item = createItem("top_repositories", threeReposValue);

        // Act
        const result = getDisplayText(item, "en", "detail");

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
        const result = getDisplayText(item, "en", "detail");

        // Assert
        expect(result.display).toBe("single/repo (100)");
      });
    });

    describe("error handling", () => {
      it("should not throw error with invalid JSON", () => {
        // Arrange
        const item = createItem("top_repositories", "[invalid");

        // Act & Assert
        expect(() => getDisplayText(item, "en", "overview")).not.toThrow();
      });
    });
  });

  describe("getDisplayText with weekly_code_trend", () => {
    it("should return summary with week count in English", () => {
      // Arrange
      const value = JSON.stringify([
        { week_start: "2024-01-01", added: 1234, deleted: 567, net: 667 },
      ]);
      const item = createItem("weekly_code_trend", value, "time_stats");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("1 weeks");
      expect(result.raw).toBe(value);
    });

    it("should return summary with week count in Chinese", () => {
      // Arrange
      const value = JSON.stringify([
        { week_start: "2024-01-01", added: 1234, deleted: 567, net: 667 },
        { week_start: "2024-01-08", added: 2345, deleted: 890, net: 1455 },
      ]);
      const item = createItem("weekly_code_trend", value, "time_stats");

      // Act
      const result = getDisplayText(item, "zh", "detail");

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
      const item = createItem("weekly_code_trend", value, "time_stats");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("52 weeks");
    });

    it("should handle empty array gracefully", () => {
      // Arrange
      const item = createItem("weekly_code_trend", "[]", "time_stats");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("0 weeks");
    });
  });

  describe("getDisplayText with monthly_code_stats", () => {
    it("should return summary with month count in English", () => {
      // Arrange
      const value = JSON.stringify([
        { month: "2024-01", added: 5678, deleted: 1234, net: 4444 },
      ]);
      const item = createItem("monthly_code_stats", value, "time_stats");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("1 months");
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
      const item = createItem("monthly_code_stats", value, "time_stats");

      // Act
      const result = getDisplayText(item, "zh", "detail");

      // Assert
      expect(result.display).toBe("12 个月");
    });

    it("should handle empty array gracefully", () => {
      // Arrange
      const item = createItem("monthly_code_stats", "[]", "time_stats");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("0 months");
    });
  });

  describe("getDisplayText with busiest_day", () => {
    it("should return formatted date and commits count", () => {
      // Arrange
      const value = JSON.stringify({ date: "2024-03-15", commits: 45 });
      const item = createItem("busiest_day", value);

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("2024-03-15 (45 commits)");
      expect(result.raw).toBe(value);
    });

    it("should handle single commit", () => {
      // Arrange
      const value = JSON.stringify({ date: "2024-01-01", commits: 1 });
      const item = createItem("busiest_day", value);

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("2024-01-01 (1 commits)");
    });
  });

  describe("getDisplayText backward compatibility", () => {
    it("should default to detail mode when mode parameter is not provided", () => {
      // Arrange
      const value = JSON.stringify({ added: 100, deleted: 50, net: 50 });
      const item = createItem("total_lines_of_code", value, "time_stats");

      // Act
      const result = getDisplayText(item, "en"); // No mode parameter

      // Assert
      expect(result.display).toBe("Added: 100, Deleted: 50, Net: 50");
      expect(result.raw).toBe(value);
    });

    it("should maintain existing behavior for non-mode-aware fields", () => {
      // Arrange
      const item = createItem("commit_density", "3.2 PerDay");

      // Act
      const resultWithMode = getDisplayText(item, "en", "detail");
      const resultWithoutMode = getDisplayText(item, "en");

      // Assert
      expect(resultWithMode.display).toBe(resultWithoutMode.display);
    });
  });

  describe("getDisplayText with requires_time_stats", () => {
    it("should return formatted special value message", () => {
      // Arrange
      const item = createItem(
        "total_lines_of_code",
        "requires_time_stats",
        "time_stats"
      );

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("Requires Time Statistics Data");
      expect(result.raw).toBe("requires_time_stats");
    });

    it("should handle requires_time_stats for any field", () => {
      // Arrange
      const item = createItem(
        "weekly_code_trend",
        "requires_time_stats",
        "time_stats"
      );

      // Act
      const result = getDisplayText(item, "en", "overview");

      // Assert
      expect(result.display).toBe("Requires Time Statistics Data");
    });
  });

  describe("getDisplayText with max_consecutive_days", () => {
    it("should return numeric value with 'days' suffix", () => {
      // Arrange
      const item = createItem("max_consecutive_days", "15");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("15 days");
      expect(result.raw).toBe("15");
    });

    it("should handle insufficient_data value", () => {
      // Arrange
      const item = createItem("max_consecutive_days", "insufficient_data");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("Insufficient Data");
      expect(result.raw).toBe("insufficient_data");
    });
  });

  describe("getDisplayText with longest_break", () => {
    it("should return numeric value with 'days' suffix", () => {
      // Arrange
      const item = createItem("longest_break", "30");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("30 days");
      expect(result.raw).toBe("30");
    });

    it("should handle single day", () => {
      // Arrange
      const item = createItem("longest_break", "1");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("1 days");
    });

    it("should handle insufficient_data value", () => {
      // Arrange
      const item = createItem("longest_break", "insufficient_data");

      // Act
      const result = getDisplayText(item, "en", "detail");

      // Assert
      expect(result.display).toBe("Insufficient Data");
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
