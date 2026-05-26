/**
 * Field Mappings for AI Portrait Panel
 *
 * Maps technical field values to human-readable text in Chinese and English.
 * Supports all 12 analysis fields with fallback handling.
 */

export interface FieldMapping {
  fieldName: string;
  valueMap: Record<string, { zh: string; en: string }>;
  displayFormat?: (value: string, metadata?: any) => string;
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
    high: { zh: "几乎每天都有代码提交", en: "Almost daily commits" },
    medium: { zh: "定期有代码提交", en: "Regular commits" },
    low: { zh: "偶尔提交代码", en: "Occasional commits" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
  displayFormat: (value) => normalizeCommitDensity(value),
};

/**
 * Commit Consistency Mapping
 */
const commitConsistencyMapping: FieldMapping = {
  fieldName: "commit_consistency",
  valueMap: {
    high: { zh: "长期保持高强度输出", en: "Sustained high output" },
    steady: { zh: "稳定产出", en: "Steady output" },
    low: { zh: "输出不稳定", en: "Inconsistent output" },
    random: { zh: "输出不稳定", en: "Inconsistent output" },
    seasonal: { zh: "稳定产出", en: "Steady output" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
  displayFormat: (value) => normalizeCommitConsistency(value),
};

/**
 * Active Hours Mapping
 */
const activeHoursMapping: FieldMapping = {
  fieldName: "active_hours",
  valueMap: {
    morning: { zh: "上午为主", en: "Morning-focused" },
    afternoon: { zh: "下午为主", en: "Afternoon-focused" },
    evening: { zh: "晚间为主", en: "Evening-focused" },
    inactive: { zh: "无活动", en: "Inactive" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
  displayFormat: (value) => normalizeActiveHours(value),
};

/**
 * Weekend Dev Mapping
 */
const weekendDevMapping: FieldMapping = {
  fieldName: "weekend_dev",
  valueMap: {
    yes: { zh: "工作日与周末均有开发", en: "Active on weekdays and weekends" },
    no: { zh: "主要在工作日开发", en: "Primarily weekday development" },
    only_weekends: { zh: "主要在周末开发", en: "Primarily weekend development" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Project Type Mapping (JSON array)
 */
const projectTypeMapping: FieldMapping = {
  fieldName: "project_type",
  valueMap: {
    web_application: { zh: "Web 应用", en: "Web Application" },
    mobile_application: { zh: "移动应用", en: "Mobile Application" },
    desktop_application: { zh: "桌面应用", en: "Desktop Application" },
    library_framework: { zh: "库/框架", en: "Library/Framework" },
    cli_tool: { zh: "命令行工具", en: "CLI Tool" },
    api_service: { zh: "API 服务", en: "API Service" },
    data_science: { zh: "数据科学", en: "Data Science" },
    machine_learning: { zh: "机器学习", en: "Machine Learning" },
    game_development: { zh: "游戏开发", en: "Game Development" },
    blockchain: { zh: "区块链", en: "Blockchain" },
    iot_embedded: { zh: "物联网/嵌入式", en: "IoT/Embedded" },
    devops_infrastructure: { zh: "DevOps/基础设施", en: "DevOps/Infrastructure" },
    documentation: { zh: "文档", en: "Documentation" },
    educational: { zh: "教育", en: "Educational" },
    experimental: { zh: "实验性", en: "Experimental" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Tech Stack List Mapping (JSON array, displayed as comma-separated)
 */
const techStackListMapping: FieldMapping = {
  fieldName: "tech_stack_list",
  valueMap: {
    // Tech stack items are displayed directly, no mapping needed
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Open Source Contribution Mapping (dynamic format)
 */
const openSourceContributionMapping: FieldMapping = {
  fieldName: "open_source_contribution",
  valueMap: {
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Star to Follower Ratio Mapping
 */
const starToFollowerRatioMapping: FieldMapping = {
  fieldName: "star_to_follower_ratio",
  valueMap: {
    asymmetrical: { zh: "项目关注度高于个人关注度", en: "Projects more popular than profile" },
    popular: { zh: "个人和项目都有较高关注度", en: "Both profile and projects are popular" },
    stealthy: { zh: "个人关注度高于项目关注度", en: "Profile more popular than projects" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Commit Activity Type Mapping (Tier 3)
 */
const commitActivityTypeMapping: FieldMapping = {
  fieldName: "commit_activity_type",
  valueMap: {
    steady_output: { zh: "持续输出", en: "Steady output" },
    burst_active: { zh: "爆发式活跃", en: "Burst active" },
    early_productive: { zh: "早期高产", en: "Early productive" },
    sporadic_updates: { zh: "零星更新", en: "Sporadic updates" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Long Pause Gaps Mapping (Tier 3)
 */
const longPauseGapsMapping: FieldMapping = {
  fieldName: "long_pause_gaps",
  valueMap: {
    no_gap: { zh: "持续输出，很少长时间中断", en: "Consistent output, rarely long breaks" },
    occasional: { zh: "偶尔有长时间中断", en: "Occasional long breaks" },
    huge_gap: { zh: "经常有长时间中断", en: "Frequent long breaks" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Language Diversity Mapping (Tier 3)
 */
const languageDiversityMapping: FieldMapping = {
  fieldName: "language_diversity",
  valueMap: {
    mono: { zh: "主要使用单一编程语言", en: "Primarily uses one programming language" },
    "multi:3": { zh: "使用多种编程语言（3种）", en: "Uses multiple programming languages (3)" },
    "multi:4": { zh: "使用多种编程语言（4种）", en: "Uses multiple programming languages (4)" },
    "multi:5": { zh: "使用多种编程语言（5种）", en: "Uses multiple programming languages (5)" },
    chaotic: { zh: "使用多种编程语言", en: "Uses multiple programming languages" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
  },
};

/**
 * Experimental Ratio Mapping (Tier 3)
 */
const experimentalRatioMapping: FieldMapping = {
  fieldName: "experimental_ratio",
  valueMap: {
    low: { zh: "以成熟项目为主", en: "Focused on mature projects" },
    moderate: { zh: "平衡成熟与实验项目", en: "Balanced mature and experimental projects" },
    high: { zh: "以实验性项目为主", en: "Focused on experimental projects" },
    analysis_failed: { zh: "分析失败", en: "Analysis failed" },
    insufficient_data: { zh: "数据不足", en: "Insufficient data" },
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
  value: string,
  locale: string
): string {
  const mapping = FIELD_MAPPINGS[fieldName];
  if (!mapping) {
    return value;
  }

  // Normalize value if displayFormat exists
  const normalizedValue = mapping.displayFormat
    ? mapping.displayFormat(value)
    : value.toLowerCase();

  // Get mapped text
  const mapped = mapping.valueMap[normalizedValue];
  if (!mapped) {
    return value; // Fallback to original value
  }

  return locale.startsWith("zh") ? mapped.zh : mapped.en;
}

/**
 * Check if a field has mapping
 */
export function hasMapping(fieldName: string): boolean {
  return FIELD_MAPPINGS[fieldName] !== undefined;
}

