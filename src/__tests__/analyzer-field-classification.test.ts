/**
 * Unit tests for analyzer field classification and grouping
 * Tests tier classification and field merging logic
 */

import type { AnalysisItem } from "@/shared/types/ai/core";

/**
 * Field tier classification
 */
export type TierLevel = "tier1" | "tier2" | "tier3" | "independent" | "unknown";

/**
 * Field group names
 */
export type FieldGroup =
  | "developmentActivity"
  | "timeHabits"
  | "projectDirection"
  | "openSource"
  | "behaviorDetails"
  | "personalityAnalysis"
  | "unknown";

/**
 * Classify field by name into tier level
 */
export function classifyFieldTier(fieldName: string): TierLevel {
  const tier1Fields = [
    "commit_density",
    "commit_consistency",
    "active_hours",
    "weekend_dev",
    "project_type",
    "tech_stack_list",
  ];

  const tier2Fields = ["open_source_contribution", "star_to_follower_ratio"];

  const tier3Fields = [
    "commit_activity_type",
    "long_pause_gaps",
    "language_diversity",
    "experimental_ratio",
  ];

  if (tier1Fields.includes(fieldName)) {
    return "tier1";
  }
  if (tier2Fields.includes(fieldName)) {
    return "tier2";
  }
  if (tier3Fields.includes(fieldName)) {
    return "tier3";
  }
  if (fieldName === "personality_analysis") {
    return "independent";
  }
  return "unknown";
}

/**
 * Get field group for tier1 fields
 */
export function getFieldGroup(fieldName: string): FieldGroup {
  const groupMap: Record<string, FieldGroup> = {
    commit_density: "developmentActivity",
    commit_consistency: "developmentActivity",
    active_hours: "timeHabits",
    weekend_dev: "timeHabits",
    project_type: "projectDirection",
    tech_stack_list: "projectDirection",
    open_source_contribution: "openSource",
    star_to_follower_ratio: "openSource",
    commit_activity_type: "behaviorDetails",
    long_pause_gaps: "behaviorDetails",
    language_diversity: "behaviorDetails",
    experimental_ratio: "behaviorDetails",
    personality_analysis: "personalityAnalysis",
  };

  return groupMap[fieldName] || "unknown";
}

/**
 * Get merged field pairs for a group
 */
export function getFieldMergePairs(group: FieldGroup): string[] {
  const mergeMap: Record<FieldGroup, string[]> = {
    developmentActivity: ["commit_density", "commit_consistency"],
    timeHabits: ["active_hours", "weekend_dev"],
    projectDirection: ["project_type", "tech_stack_list"],
    openSource: ["open_source_contribution", "star_to_follower_ratio"],
    behaviorDetails: [
      "commit_activity_type",
      "long_pause_gaps",
      "language_diversity",
      "experimental_ratio",
    ],
    personalityAnalysis: ["personality_analysis"],
    unknown: [],
  };

  return mergeMap[group] || [];
}

/**
 * Check if analyzerOutput is empty or has no data
 */
export function checkDataStatus(
  analyzerOutput: AnalysisItem[] | null | undefined
): {
  isEmpty: boolean;
  hasData: boolean;
} {
  if (!analyzerOutput || analyzerOutput.length === 0) {
    return { isEmpty: true, hasData: false };
  }
  return { isEmpty: false, hasData: true };
}

/**
 * Apply fallback formatting for unknown field
 */
export function applyFallbackFormatting(
  fieldName: string,
  value: string
): {
  name: string;
  value: string;
} {
  const formatName = (name: string): string => {
    if (!name) return "";
    return name
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  const formatValue = (val: string): string => {
    if (!val) return "";
    return val.charAt(0).toUpperCase() + val.slice(1).toLowerCase();
  };

  return {
    name: formatName(fieldName),
    value: formatValue(value),
  };
}

describe("analyzer-field-classification", () => {
  describe("classifyFieldTier", () => {
    it("should classify tier1 fields correctly", () => {
      expect(classifyFieldTier("commit_density")).toBe("tier1");
      expect(classifyFieldTier("commit_consistency")).toBe("tier1");
      expect(classifyFieldTier("active_hours")).toBe("tier1");
      expect(classifyFieldTier("weekend_dev")).toBe("tier1");
      expect(classifyFieldTier("project_type")).toBe("tier1");
      expect(classifyFieldTier("tech_stack_list")).toBe("tier1");
    });

    it("should classify tier2 fields correctly", () => {
      expect(classifyFieldTier("open_source_contribution")).toBe("tier2");
      expect(classifyFieldTier("star_to_follower_ratio")).toBe("tier2");
    });

    it("should classify tier3 fields correctly", () => {
      expect(classifyFieldTier("commit_activity_type")).toBe("tier3");
      expect(classifyFieldTier("long_pause_gaps")).toBe("tier3");
      expect(classifyFieldTier("language_diversity")).toBe("tier3");
      expect(classifyFieldTier("experimental_ratio")).toBe("tier3");
    });

    it("should classify personality_analysis as independent", () => {
      expect(classifyFieldTier("personality_analysis")).toBe("independent");
    });

    it("should classify unknown field as unknown", () => {
      expect(classifyFieldTier("unknown_field")).toBe("unknown");
    });
  });

  describe("getFieldGroup", () => {
    it("should return developmentActivity for commit fields", () => {
      expect(getFieldGroup("commit_density")).toBe("developmentActivity");
      expect(getFieldGroup("commit_consistency")).toBe("developmentActivity");
    });

    it("should return timeHabits for time-related fields", () => {
      expect(getFieldGroup("active_hours")).toBe("timeHabits");
      expect(getFieldGroup("weekend_dev")).toBe("timeHabits");
    });

    it("should return projectDirection for project fields", () => {
      expect(getFieldGroup("project_type")).toBe("projectDirection");
      expect(getFieldGroup("tech_stack_list")).toBe("projectDirection");
    });

    it("should return openSource for open source fields", () => {
      expect(getFieldGroup("open_source_contribution")).toBe("openSource");
      expect(getFieldGroup("star_to_follower_ratio")).toBe("openSource");
    });

    it("should return behaviorDetails for tier3 fields", () => {
      expect(getFieldGroup("commit_activity_type")).toBe("behaviorDetails");
      expect(getFieldGroup("long_pause_gaps")).toBe("behaviorDetails");
      expect(getFieldGroup("language_diversity")).toBe("behaviorDetails");
      expect(getFieldGroup("experimental_ratio")).toBe("behaviorDetails");
    });

    it("should return personalityAnalysis for personality_analysis", () => {
      expect(getFieldGroup("personality_analysis")).toBe("personalityAnalysis");
    });

    it("should return unknown for unknown field", () => {
      expect(getFieldGroup("unknown_field")).toBe("unknown");
    });
  });

  describe("getFieldMergePairs", () => {
    it("should return correct pairs for developmentActivity", () => {
      const pairs = getFieldMergePairs("developmentActivity");
      expect(pairs).toEqual(["commit_density", "commit_consistency"]);
    });

    it("should return correct pairs for timeHabits", () => {
      const pairs = getFieldMergePairs("timeHabits");
      expect(pairs).toEqual(["active_hours", "weekend_dev"]);
    });

    it("should return correct pairs for projectDirection", () => {
      const pairs = getFieldMergePairs("projectDirection");
      expect(pairs).toEqual(["project_type", "tech_stack_list"]);
    });

    it("should return correct pairs for openSource", () => {
      const pairs = getFieldMergePairs("openSource");
      expect(pairs).toEqual([
        "open_source_contribution",
        "star_to_follower_ratio",
      ]);
    });

    it("should return all tier3 fields for behaviorDetails", () => {
      const pairs = getFieldMergePairs("behaviorDetails");
      expect(pairs).toEqual([
        "commit_activity_type",
        "long_pause_gaps",
        "language_diversity",
        "experimental_ratio",
      ]);
    });

    it("should return empty array for unknown group", () => {
      const pairs = getFieldMergePairs("unknown");
      expect(pairs).toEqual([]);
    });
  });

  describe("checkDataStatus", () => {
    it("should return isEmpty: true for empty array", () => {
      const result = checkDataStatus([]);
      expect(result.isEmpty).toBe(true);
      expect(result.hasData).toBe(false);
    });

    it("should return hasData: true for array with items", () => {
      const items: AnalysisItem[] = [
        {
          name: "commit_density",
          value: "high",
          source: "events",
          usedLLM: false,
        },
      ];
      const result = checkDataStatus(items);
      expect(result.isEmpty).toBe(false);
      expect(result.hasData).toBe(true);
    });

    it("should return isEmpty: true for null", () => {
      const result = checkDataStatus(null);
      expect(result.isEmpty).toBe(true);
      expect(result.hasData).toBe(false);
    });

    it("should return isEmpty: true for undefined", () => {
      const result = checkDataStatus(undefined);
      expect(result.isEmpty).toBe(true);
      expect(result.hasData).toBe(false);
    });
  });

  describe("applyFallbackFormatting", () => {
    it("should format unknown_field and some_value", () => {
      const result = applyFallbackFormatting("unknown_field", "some_value");
      expect(result.name).toBe("Unknown Field");
      expect(result.value).toBe("Some_value");
    });

    it("should handle empty field name", () => {
      const result = applyFallbackFormatting("", "");
      expect(result.name).toBe("");
      expect(result.value).toBe("");
    });

    it("should format single word field", () => {
      const result = applyFallbackFormatting("field", "value");
      expect(result.name).toBe("Field");
      expect(result.value).toBe("Value");
    });

    it("should format UPPERCASE values", () => {
      const result = applyFallbackFormatting("some_field", "UPPERCASE");
      expect(result.name).toBe("Some Field");
      expect(result.value).toBe("Uppercase");
    });
  });
});
