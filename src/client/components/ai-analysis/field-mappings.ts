/**
 * Field Mappings for AI Portrait Panel
 *
 * Maps technical field values to human-readable text in Chinese.
 * Supports all 12 analysis fields with fallback handling.
 */

export interface FieldMapping {
  fieldName: string;
  valueMap: Record<string, string>;
  displayFormat?: (value: string) => string;
}

/**
 * Normalize commit density value
 * Handles formats like "3.2 PerDay", "high", "medium", "low"
 */
function normalizeCommitDensity(value: string): string {
  // Check for special values
  if (value === "analysis_failed" || value === "insufficient_data") {
    return value;
  }

  // Check for numeric format (e.g., "3.2 PerDay", "5 PerWeek")
  const numericMatch = value.match(/^(\d+\.?\d*)\s*(PerDay|PerWeek|PerMonth)$/i);
  if (numericMatch) {
    const num = parseFloat(numericMatch[1]);
    const unit = numericMatch[2].toLowerCase();

    // Convert to high/medium/low based on value
    if (unit === "perday") {
      if (num >= 2) return "high";
      if (num >= 0.5) return "medium";
      return "low";
    } else if (unit === "perweek") {
      if (num >= 10) return "high";
      if (num >= 3) return "medium";
      return "low";
    } else if (unit === "permonth") {
      if (num >= 20) return "high";
      if (num >= 5) return "medium";
      return "low";
    }
  }

  // Return normalized value (high/medium/low)
  return value.toLowerCase();
}

/**
 * Normalize commit consistency value
 * Handles formats like "streak: 45 days", "random", "seasonal"
 */
function normalizeCommitConsistency(value: string): string {
  if (value === "analysis_failed" || value === "insufficient_data") {
    return value;
  }

  // Check for streak format
  if (value.toLowerCase().includes("streak:")) {
    return "high";
  }

  // Check for seasonal
  if (value.toLowerCase().includes("seasonal")) {
    return "steady";
  }

  // Check for random
  if (value.toLowerCase().includes("random")) {
    return "low";
  }

  return value.toLowerCase();
}

/**
 * Normalize active hours value
 * Handles formats like "peak: 20:00-22:00, active: 8hrs", "inactive", etc.
 */
function normalizeActiveHours(value: string): string {
  if (value === "analysis_failed" || value === "insufficient_data" || value === "inactive") {
    return value;
  }

  // Extract peak time if present
  const peakMatch = value.match(/peak:\s*(\d{1,2}):?(\d{2})?-(\d{1,2}):?(\d{2})?/i);
  if (peakMatch) {
    const startHour = parseInt(peakMatch[1]);
    // Determine time period
    if (startHour >= 20 || startHour < 6) {
      return "evening";
    } else if (startHour >= 6 && startHour < 12) {
      return "morning";
    } else if (startHour >= 12 && startHour < 18) {
      return "afternoon";
    } else {
      return "evening";
    }
  }

  // Check for morning/evening patterns
  if (value.toLowerCase().includes("morning")) {
    return "morning";
  }
  if (value.toLowerCase().includes("evening") || value.toLowerCase().includes("night")) {
    return "evening";
  }
  if (value.toLowerCase().includes("afternoon")) {
    return "afternoon";
  }

  return value.toLowerCase();
}

/**
 * Extract peak time from active_hours value for display
 */
export function extractPeakTime(value: string): string | null {
  if (value === "analysis_failed" || value === "insufficient_data" || value === "inactive") {
    return null;
  }

  const peakMatch = value.match(/peak:\s*(\d{1,2}):?(\d{2})?-(\d{1,2}):?(\d{2})?/i);
  if (peakMatch) {
    const startHour = peakMatch[1].padStart(2, "0");
    const startMin = peakMatch[2] || "00";
    const endHour = peakMatch[3].padStart(2, "0");
    const endMin = peakMatch[4] || "00";
    return `${startHour}:${startMin}-${endHour}:${endMin}`;
  }

  return null;
}

/**
 * Commit Density Mapping
 */
const commitDensityMapping: FieldMapping = {
  fieldName: "commit_density",
  valueMap: {
    high: "几乎每天都有代码提交",
    medium: "定期有代码提交",
    low: "偶尔提交代码",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
  displayFormat: (value) => normalizeCommitDensity(value),
};

/**
 * Commit Consistency Mapping
 */
const commitConsistencyMapping: FieldMapping = {
  fieldName: "commit_consistency",
  valueMap: {
    high: "长期保持高强度输出",
    steady: "稳定产出",
    low: "输出不稳定",
    random: "输出不稳定",
    seasonal: "稳定产出",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
  displayFormat: (value) => normalizeCommitConsistency(value),
};

/**
 * Active Hours Mapping
 */
const activeHoursMapping: FieldMapping = {
  fieldName: "active_hours",
  valueMap: {
    morning: "上午为主",
    afternoon: "下午为主",
    evening: "晚间为主",
    inactive: "无活动",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
  displayFormat: (value) => normalizeActiveHours(value),
};

/**
 * Weekend Dev Mapping
 */
const weekendDevMapping: FieldMapping = {
  fieldName: "weekend_dev",
  valueMap: {
    yes: "工作日与周末均有开发",
    no: "主要在工作日开发",
    only_weekends: "主要在周末开发",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Project Type Mapping (JSON array)
 */
const projectTypeMapping: FieldMapping = {
  fieldName: "project_type",
  valueMap: {
    web_application: "网页应用",
    mobile_application: "移动应用",
    desktop_application: "桌面应用",
    library_framework: "库/框架",
    cli_tool: "命令行工具",
    api_service: "接口服务",
    data_science: "数据科学",
    machine_learning: "机器学习",
    game_development: "游戏开发",
    blockchain: "区块链",
    iot_embedded: "物联网/嵌入式",
    devops_infrastructure: "开发运维与基础设施",
    documentation: "文档",
    educational: "教育",
    experimental: "实验性",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Tech Stack List Mapping (JSON array, displayed as comma-separated)
 */
const techStackListMapping: FieldMapping = {
  fieldName: "tech_stack_list",
  valueMap: {
    // Tech stack items are displayed directly, no mapping needed
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Open Source Contribution Mapping (dynamic format)
 */
const openSourceContributionMapping: FieldMapping = {
  fieldName: "open_source_contribution",
  valueMap: {
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Star to Follower Ratio Mapping
 */
const starToFollowerRatioMapping: FieldMapping = {
  fieldName: "star_to_follower_ratio",
  valueMap: {
    asymmetrical: "项目关注度高于个人关注度",
    popular: "个人和项目都有较高关注度",
    stealthy: "个人关注度高于项目关注度",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Commit Activity Type Mapping (Tier 3)
 */
const commitActivityTypeMapping: FieldMapping = {
  fieldName: "commit_activity_type",
  valueMap: {
    steady_output: "持续输出",
    burst_active: "爆发式活跃",
    early_productive: "早期高产",
    sporadic_updates: "零星更新",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Long Pause Gaps Mapping (Tier 3)
 */
const longPauseGapsMapping: FieldMapping = {
  fieldName: "long_pause_gaps",
  valueMap: {
    no_gap: "持续输出，很少长时间中断",
    occasional: "偶尔有长时间中断",
    huge_gap: "经常有长时间中断",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Language Diversity Mapping (Tier 3)
 */
const languageDiversityMapping: FieldMapping = {
  fieldName: "language_diversity",
  valueMap: {
    mono: "主要使用单一编程语言",
    "multi:3": "使用多种编程语言（3种）",
    "multi:4": "使用多种编程语言（4种）",
    "multi:5": "使用多种编程语言（5种）",
    chaotic: "使用多种编程语言",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * Experimental Ratio Mapping (Tier 3)
 */
const experimentalRatioMapping: FieldMapping = {
  fieldName: "experimental_ratio",
  valueMap: {
    low: "以成熟项目为主",
    moderate: "平衡成熟与实验项目",
    high: "以实验性项目为主",
    analysis_failed: "分析失败",
    insufficient_data: "数据不足",
  },
};

/**
 * All field mappings
 */
export const FIELD_MAPPINGS: Record<string, FieldMapping> = {
  commit_density: commitDensityMapping,
  commit_consistency: commitConsistencyMapping,
  active_hours: activeHoursMapping,
  weekend_dev: weekendDevMapping,
  project_type: projectTypeMapping,
  tech_stack_list: techStackListMapping,
  open_source_contribution: openSourceContributionMapping,
  star_to_follower_ratio: starToFollowerRatioMapping,
  commit_activity_type: commitActivityTypeMapping,
  long_pause_gaps: longPauseGapsMapping,
  language_diversity: languageDiversityMapping,
  experimental_ratio: experimentalRatioMapping,
};

/**
 * Get mapped text for a field value
 */
export function getMappedText(
  fieldName: string,
  value: string
): string {
  const mapping = FIELD_MAPPINGS[fieldName];
  if (!mapping) {
    return value;
  }

  // Normalize value if displayFormat exists
  const normalizedValue = mapping.displayFormat
    ? mapping.displayFormat(value)
    : value.toLowerCase();

  return mapping.valueMap[normalizedValue] ?? value;
}

/**
 * Check if a field has mapping
 */
export function hasMapping(fieldName: string): boolean {
  return FIELD_MAPPINGS[fieldName] !== undefined;
}

