/**
 * Unit tests for field-mappings
 * Tests mapping logic for converting technical field values to human-readable text
 */

import {
  getMappedText,
  hasMapping,
  extractPeakTime,
  FIELD_MAPPINGS,
} from "@/components/ai-analysis/field-mappings";

describe("field-mappings", () => {
  describe("hasMapping", () => {
    it("should return true for commit_density", () => {
      expect(hasMapping("commit_density")).toBe(true);
    });

    it("should return true for active_hours", () => {
      expect(hasMapping("active_hours")).toBe(true);
    });

    it("should return true for all tier1 fields", () => {
      expect(hasMapping("commit_density")).toBe(true);
      expect(hasMapping("commit_consistency")).toBe(true);
      expect(hasMapping("active_hours")).toBe(true);
      expect(hasMapping("weekend_dev")).toBe(true);
      expect(hasMapping("project_type")).toBe(true);
      expect(hasMapping("tech_stack_list")).toBe(true);
    });

    it("should return true for all tier2 fields", () => {
      expect(hasMapping("open_source_contribution")).toBe(true);
      expect(hasMapping("star_to_follower_ratio")).toBe(true);
    });

    it("should return true for all tier3 fields", () => {
      expect(hasMapping("commit_activity_type")).toBe(true);
      expect(hasMapping("long_pause_gaps")).toBe(true);
      expect(hasMapping("language_diversity")).toBe(true);
      expect(hasMapping("experimental_ratio")).toBe(true);
    });

    it("should return false for unknown field", () => {
      expect(hasMapping("unknown_field")).toBe(false);
    });

    it("should return false for personality_analysis", () => {
      expect(hasMapping("personality_analysis")).toBe(false);
    });
  });

  describe("extractPeakTime", () => {
    it("should extract peak time from standard format", () => {
      const result = extractPeakTime("peak: 20:00-22:00, active: 8hrs");
      expect(result).toBe("20:00-22:00");
    });

    it("should extract peak time from format without minutes", () => {
      const result = extractPeakTime("peak: 9-11, active: 6hrs");
      expect(result).toBe("09:00-11:00");
    });

    it("should handle morning peak time", () => {
      const result = extractPeakTime("peak: 9:00-11:00, active: 6hrs");
      expect(result).toBe("09:00-11:00");
    });

    it("should return null for inactive", () => {
      const result = extractPeakTime("inactive");
      expect(result).toBeNull();
    });

    it("should return null for analysis_failed", () => {
      const result = extractPeakTime("analysis_failed");
      expect(result).toBeNull();
    });

    it("should return null for insufficient_data", () => {
      const result = extractPeakTime("insufficient_data");
      expect(result).toBeNull();
    });

    it("should return null for invalid format", () => {
      const result = extractPeakTime("invalid format");
      expect(result).toBeNull();
    });
  });

  describe("getMappedText - commit_density", () => {
    it("should map 3.2 PerDay to high", () => {
      const result = getMappedText("commit_density", "3.2 PerDay");
      expect(result).toBe("几乎每天都有代码提交");
    });

    it("should map 1.5 PerWeek to low", () => {
      const result = getMappedText("commit_density", "1.5 PerWeek");
      expect(result).toBe("偶尔提交代码");
    });

    it("should map 0.2 PerDay to low", () => {
      const result = getMappedText("commit_density", "0.2 PerDay");
      expect(result).toBe("偶尔提交代码");
    });

    it("should map 10 PerDay to high", () => {
      const result = getMappedText("commit_density", "10 PerDay");
      expect(result).toBe("几乎每天都有代码提交");
    });

    it("should handle analysis_failed", () => {
      const result = getMappedText("commit_density", "analysis_failed");
      expect(result).toBe("分析失败");
    });

    it("should handle insufficient_data", () => {
      const result = getMappedText("commit_density", "insufficient_data");
      expect(result).toBe("数据不足");
    });
  });

  describe("getMappedText - commit_consistency", () => {
    it("should map streak: 45 days to high", () => {
      const result = getMappedText(
        "commit_consistency",
        "streak: 45 days"
      );
      expect(result).toBe("长期保持高强度输出");
    });

    it("should map seasonal to steady", () => {
      const result = getMappedText("commit_consistency", "seasonal");
      expect(result).toBe("稳定产出");
    });

    it("should map random to low", () => {
      const result = getMappedText("commit_consistency", "random");
      expect(result).toBe("输出不稳定");
    });
  });

  describe("getMappedText - active_hours", () => {
    it("should map peak: 20:00-22:00 to evening", () => {
      const result = getMappedText(
        "active_hours",
        "peak: 20:00-22:00, active: 8hrs"
      );
      expect(result).toBe("晚间为主");
    });

    it("should map peak: 9:00-11:00 to morning", () => {
      const result = getMappedText(
        "active_hours",
        "peak: 9:00-11:00, active: 6hrs"
      );
      expect(result).toBe("上午为主");
    });

    it("should map inactive", () => {
      const result = getMappedText("active_hours", "inactive");
      expect(result).toBe("无活动");
    });

  });

  describe("getMappedText - weekend_dev", () => {
    it("should map yes", () => {
      const result = getMappedText("weekend_dev", "yes");
      expect(result).toBe("工作日与周末均有开发");
    });

    it("should map no", () => {
      const result = getMappedText("weekend_dev", "no");
      expect(result).toBe("主要在工作日开发");
    });

    it("should map only_weekends", () => {
      const result = getMappedText("weekend_dev", "only_weekends");
      expect(result).toBe("主要在周末开发");
    });
  });

  describe("getMappedText - project_type", () => {
    it("should map web_application", () => {
      const result = getMappedText("project_type", "web_application");
      expect(result).toBe("网页应用");
    });

    it("should map api_service", () => {
      const result = getMappedText("project_type", "api_service");
      expect(result).toBe("接口服务");
    });

    it("should map mobile_application", () => {
      const result = getMappedText("project_type", "mobile_application");
      expect(result).toBe("移动应用");
    });
  });

  describe("getMappedText - star_to_follower_ratio", () => {
    it("should map asymmetrical", () => {
      const result = getMappedText(
        "star_to_follower_ratio",
        "asymmetrical"
      );
      expect(result).toBe("项目关注度高于个人关注度");
    });

    it("should map popular", () => {
      const result = getMappedText("star_to_follower_ratio", "popular");
      expect(result).toBe("个人和项目都有较高关注度");
    });

    it("should map stealthy", () => {
      const result = getMappedText("star_to_follower_ratio", "stealthy");
      expect(result).toBe("个人关注度高于项目关注度");
    });
  });

  describe("getMappedText - tier3 fields", () => {
    it("should map commit_activity_type steady_output", () => {
      const result = getMappedText(
        "commit_activity_type",
        "steady_output"
      );
      expect(result).toBe("持续输出");
    });

    it("should map long_pause_gaps no_gap", () => {
      const result = getMappedText("long_pause_gaps", "no_gap");
      expect(result).toBe("持续输出，很少长时间中断");
    });

    it("should map language_diversity multi:4", () => {
      const result = getMappedText("language_diversity", "multi:4");
      expect(result).toBe("使用多种编程语言（4种）");
    });

    it("should map language_diversity mono", () => {
      const result = getMappedText("language_diversity", "mono");
      expect(result).toBe("主要使用单一编程语言");
    });

    it("should map experimental_ratio low", () => {
      const result = getMappedText("experimental_ratio", "low");
      expect(result).toBe("以成熟项目为主");
    });

    it("should map experimental_ratio high", () => {
      const result = getMappedText("experimental_ratio", "high");
      expect(result).toBe("以实验性项目为主");
    });
  });

  describe("getMappedText - special values", () => {
    it("should map analysis_failed for all fields", () => {
      expect(getMappedText("commit_density", "analysis_failed")).toBe(
        "分析失败"
      );
      expect(getMappedText("active_hours", "analysis_failed")).toBe(
        "分析失败"
      );
      expect(getMappedText("weekend_dev", "analysis_failed")).toBe(
        "分析失败"
      );
    });

    it("should map analysis_failed for all fields in Chinese", () => {
      expect(getMappedText("commit_density", "analysis_failed")).toBe(
        "分析失败"
      );
      expect(getMappedText("active_hours", "analysis_failed")).toBe(
        "分析失败"
      );
    });

    it("should map insufficient_data for all fields", () => {
      expect(getMappedText("commit_density", "insufficient_data")).toBe(
        "数据不足"
      );
      expect(getMappedText("weekend_dev", "insufficient_data")).toBe(
        "数据不足"
      );
    });

    it("should map insufficient_data for all fields in Chinese", () => {
      expect(getMappedText("commit_density", "insufficient_data")).toBe(
        "数据不足"
      );
    });
  });

  describe("getMappedText - unknown field or value", () => {
    it("should return original value for unknown field", () => {
      const result = getMappedText("unknown_field", "some_value");
      expect(result).toBe("some_value");
    });

    it("should return original value for unknown value", () => {
      const result = getMappedText("commit_density", "unknown_value");
      expect(result).toBe("unknown_value");
    });
  });

  describe("FIELD_MAPPINGS structure", () => {
    it("should have mappings for all tier1 fields", () => {
      expect(FIELD_MAPPINGS.commit_density).toBeDefined();
      expect(FIELD_MAPPINGS.commit_consistency).toBeDefined();
      expect(FIELD_MAPPINGS.active_hours).toBeDefined();
      expect(FIELD_MAPPINGS.weekend_dev).toBeDefined();
      expect(FIELD_MAPPINGS.project_type).toBeDefined();
      expect(FIELD_MAPPINGS.tech_stack_list).toBeDefined();
    });

    it("should have mappings for all tier2 fields", () => {
      expect(FIELD_MAPPINGS.open_source_contribution).toBeDefined();
      expect(FIELD_MAPPINGS.star_to_follower_ratio).toBeDefined();
    });

    it("should have mappings for all tier3 fields", () => {
      expect(FIELD_MAPPINGS.commit_activity_type).toBeDefined();
      expect(FIELD_MAPPINGS.long_pause_gaps).toBeDefined();
      expect(FIELD_MAPPINGS.language_diversity).toBeDefined();
      expect(FIELD_MAPPINGS.experimental_ratio).toBeDefined();
    });

    it("should not have mapping for personality_analysis", () => {
      expect(FIELD_MAPPINGS.personality_analysis).toBeUndefined();
    });
  });
});
