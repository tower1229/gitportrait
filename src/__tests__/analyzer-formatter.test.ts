/**
 * Unit tests for analyzer-formatter utilities
 * Tests formatting logic for field names and values
 */

import {
  formatFieldName,
  formatFieldValue,
  getFieldMapping,
  formatProjectTypeArray,
  formatTechStackList,
  formatActiveHours,
  getDisplayText,
  isDataMissing,
} from "@/client/lib/utils/analyzer-formatter";
import type { AnalysisItem } from "@/shared/types/ai/core";

describe("analyzer-formatter", () => {
  describe("formatFieldName", () => {
    it("should format commit_density to Commit Density", () => {
      const result = formatFieldName("commit_density");
      expect(result).toBe("Commit Density");
    });

    it("should format active_hours to Active Hours", () => {
      const result = formatFieldName("active_hours");
      expect(result).toBe("Active Hours");
    });

    it("should format star_to_follower_ratio to Star To Follower Ratio", () => {
      const result = formatFieldName("star_to_follower_ratio");
      expect(result).toBe("Star To Follower Ratio");
    });

    it("should return empty string for empty input", () => {
      const result = formatFieldName("");
      expect(result).toBe("");
    });

    it("should format single word to capitalized", () => {
      const result = formatFieldName("singleword");
      expect(result).toBe("Singleword");
    });

    it("should format UPPERCASE_FIELD to Uppercase Field", () => {
      const result = formatFieldName("UPPERCASE_FIELD");
      expect(result).toBe("UPPERCASE FIELD");
    });
  });

  describe("formatFieldValue", () => {
    it("should format special value analysis_failed", () => {
      const result = formatFieldValue("analysis_failed", "commit_density");
      expect(result).toBe("Analysis Failed");
    });

    it("should format special value insufficient_data", () => {
      const result = formatFieldValue("insufficient_data", "commit_density");
      expect(result).toBe("Insufficient Data");
    });

    it("should format special value inactive for active_hours", () => {
      const result = formatFieldValue("inactive", "active_hours");
      expect(result).toBe("Inactive");
    });

    it("should parse JSON array and return comma-separated string", () => {
      const result = formatFieldValue('["React", "Vue"]', "tech_stack_list");
      expect(result).toBe("React, Vue");
    });

    it("should parse JSON array with single item", () => {
      const result = formatFieldValue('["TypeScript"]', "tech_stack_list");
      expect(result).toBe("TypeScript");
    });

    it("should return original string when JSON parsing fails", () => {
      const result = formatFieldValue("invalid json", "project_type");
      expect(result).toBe("invalid json");
    });

    it("should return original string for incomplete JSON", () => {
      const result = formatFieldValue("{incomplete", "project_type");
      expect(result).toBe("{incomplete");
    });

    it("should return empty string for empty input", () => {
      const result = formatFieldValue("", "commit_density");
      expect(result).toBe("");
    });

    it("should format personality_analysis JSON object", () => {
      const jsonValue =
        '{"traits": ["Detail-oriented", "Efficient"], "overall": "A focused developer"}';
      const result = formatFieldValue(jsonValue, "personality_analysis");
      expect(result).toContain("• Detail-oriented");
      expect(result).toContain("• Efficient");
      expect(result).toContain("A focused developer");
    });
  });

  describe("formatProjectTypeArray", () => {
    it("should format JSON array of project types with locale", () => {
      const result = formatProjectTypeArray(
        '["web_application", "api_service"]',
        "en"
      );
      expect(result).toContain("Web Application");
      expect(result).toContain("API Service");
    });

    it("should format JSON array with Chinese locale", () => {
      const result = formatProjectTypeArray(
        '["web_application", "api_service"]',
        "zh"
      );
      expect(result).toContain("Web 应用");
      expect(result).toContain("API 服务");
    });

    it("should handle invalid JSON gracefully", () => {
      const result = formatProjectTypeArray("invalid json", "en");
      expect(result).toBeTruthy();
    });
  });

  describe("formatTechStackList", () => {
    it("should format JSON array to comma-separated string", () => {
      const result = formatTechStackList('["React", "TypeScript", "Node.js"]');
      expect(result).toBe("React, TypeScript, Node.js");
    });

    it("should handle empty array", () => {
      const result = formatTechStackList("[]");
      expect(result).toBe("");
    });

    it("should return original value for non-JSON", () => {
      const result = formatTechStackList("React, Vue");
      expect(result).toBe("React, Vue");
    });
  });

  describe("formatActiveHours", () => {
    it("should format active hours with peak time in English", () => {
      const result = formatActiveHours("peak: 20:00-22:00, active: 8hrs", "en");
      expect(result).toContain("Evening-focused");
      expect(result).toContain("20:00-22:00");
    });

    it("should format active hours with peak time in Chinese", () => {
      const result = formatActiveHours("peak: 20:00-22:00, active: 8hrs", "zh");
      expect(result).toContain("晚间为主");
      expect(result).toContain("20:00-22:00");
    });

    it("should handle morning peak hours", () => {
      const result = formatActiveHours("peak: 9:00-11:00, active: 6hrs", "en");
      expect(result).toContain("Morning-focused");
    });

    it("should handle inactive status", () => {
      const result = formatActiveHours("inactive", "en");
      expect(result).toContain("Inactive");
    });
  });

  describe("getDisplayText", () => {
    it("should return display and raw text for commit_density", () => {
      const item: AnalysisItem = {
        name: "commit_density",
        value: "3.2 PerDay",
        source: "events",
        usedLLM: false,
      };
      const result = getDisplayText(item, "en");
      expect(result.display).toBe("Almost daily commits");
      expect(result.raw).toBe("3.2 PerDay");
    });

    it("should handle project_type array", () => {
      const item: AnalysisItem = {
        name: "project_type",
        value: '["web_application"]',
        source: "repos",
        usedLLM: false,
      };
      const result = getDisplayText(item, "en");
      expect(result.display).toContain("Web Application");
      expect(result.raw).toBe('["web_application"]');
    });

    it("should handle tech_stack_list array", () => {
      const item: AnalysisItem = {
        name: "tech_stack_list",
        value: '["React", "Vue"]',
        source: "repos",
        usedLLM: false,
      };
      const result = getDisplayText(item, "en");
      expect(result.display).toBe("React, Vue");
    });

    it("should handle active_hours with peak time", () => {
      const item: AnalysisItem = {
        name: "active_hours",
        value: "peak: 20:00-22:00, active: 8hrs",
        source: "events",
        usedLLM: false,
      };
      const result = getDisplayText(item, "en");
      expect(result.display).toContain("Evening-focused");
    });

    it("should handle personality_analysis", () => {
      const item: AnalysisItem = {
        name: "personality_analysis",
        value:
          '{"traits": ["Detail-oriented"], "overall": "A focused developer"}',
        source: "llm",
        usedLLM: true,
      };
      const result = getDisplayText(item, "en");
      expect(result.display).toContain("Detail-oriented");
    });
  });

  describe("isDataMissing", () => {
    it("should return true for analysis_failed", () => {
      expect(isDataMissing("analysis_failed")).toBe(true);
    });

    it("should return true for insufficient_data", () => {
      expect(isDataMissing("insufficient_data")).toBe(true);
    });

    it("should return true for inactive", () => {
      expect(isDataMissing("inactive")).toBe(true);
    });

    it("should return false for valid data", () => {
      expect(isDataMissing("high")).toBe(false);
    });

    it("should return false for empty string", () => {
      expect(isDataMissing("")).toBe(false);
    });
  });
});
