/**
 * Analyzer Formatter Utilities
 *
 * Format field names and values for display, with fallback handling.
 */

import { getMappedText, hasMapping, extractPeakTime } from "@/components/ai-analysis/field-mappings";
import type { AnalysisItem } from "@/shared/types/ai/core";

/**
 * Display mode type
 */
export type DisplayMode = "overview" | "detail";

/**
 * Format field name from snake_case to Title Case
 * Example: "commit_density" → "Commit Density"
 */
export function formatFieldName(name: string): string {
  return name
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Format field value for display
 * Handles JSON strings, arrays, booleans, and special values
 */
export function formatFieldValue(value: string, fieldName: string): string {
  // Handle special values
  if (value === "analysis_failed") {
    return "分析失败";
  }
  if (value === "insufficient_data") {
    return "数据不足";
  }
  if (value === "requires_time_stats") {
    return "需要活跃时间统计数据";
  }
  if (value === "inactive" && fieldName === "active_hours") {
    return "无活动";
  }

  // Try to parse as JSON
  try {
    const parsed = JSON.parse(value);

    // Handle arrays (project_type, tech_stack_list)
    if (Array.isArray(parsed)) {
      return parsed.join(", ");
    }

    // Handle objects (personality_analysis)
    if (typeof parsed === "object" && parsed !== null) {
      // For personality_analysis, format as traits + overall
      if (fieldName === "personality_analysis") {
        const traits = Array.isArray(parsed.traits) ? parsed.traits : [];
        const overall = parsed.overall || "";
        const traitsText = traits.map((t: string) => `• ${t}`).join("\n");
        return traitsText + (traitsText && overall ? "\n\n" : "") + overall;
      }
      // For other objects, stringify
      return JSON.stringify(parsed);
    }

    return String(parsed);
  } catch {
    // Not JSON, return as-is
    return value;
  }
}

/**
 * Get mapped text for a field value with fallback
 */
export function getFieldMapping(
  fieldName: string,
  value: string
): string {
  // Check if field has mapping
  if (hasMapping(fieldName)) {
    const mapped = getMappedText(fieldName, value);
    // If mapping returned original value, it means no match found
    if (mapped !== value) {
      return mapped;
    }
  }

  // Fallback: format the value
  return formatFieldValue(value, fieldName);
}

/**
 * Format project type array for display
 */
export function formatProjectTypeArray(value: string): string {
  let types: unknown = value;
  try {
    types = JSON.parse(value);
  } catch {
    // 旧名片也可能直接保存单个项目类型。
  }
  const items = Array.isArray(types) ? types : [types];
  const labels = items.map((type) => {
    if (typeof type !== "string") return "其他项目";
    const mapped = getMappedText("project_type", type);
    return typeof mapped === "string" && mapped !== type ? mapped : "其他项目";
  });
  return [...new Set(labels)].join(" / ") || "暂无记录";
}

/**
 * Format tech stack list for display
 */
export function formatTechStackList(value: string): string {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.join(", ");
    }
  } catch {
    // Not JSON, try comma-separated
    if (value.includes(",")) {
      return value.split(",").map((s) => s.trim()).join(", ");
    }
  }

  return value;
}

/**
 * Format active hours with peak time
 */
export function formatActiveHours(value: string): string {
  const peakTime = extractPeakTime(value);
  const baseText = getMappedText("active_hours", value);

  if (peakTime) {
    return baseText + `（${peakTime} 最集中）`;
  }

  return baseText;
}

/**
 * Get display text for an analysis item
 * Returns both the mapped text and the raw value for tooltip
 * @param item Analysis item
 * @param mode Display mode: 'overview' for simplified display, 'detail' for full information (default: 'detail')
 */
export function getDisplayText(
  item: AnalysisItem,
  mode: DisplayMode = "detail"
): { display: string; raw: string } {
  const { name, value } = item;

  // Handle requires_time_stats state
  if (value === "requires_time_stats") {
    return {
      display: formatFieldValue(value, name),
      raw: value,
    };
  }

  // Special handling for different field types
  if (name === "project_type") {
    return {
      display: formatProjectTypeArray(value),
      raw: value,
    };
  }

  if (name === "tech_stack_list") {
    return {
      display: formatTechStackList(value),
      raw: value,
    };
  }

  if (name === "active_hours") {
    return {
      display: formatActiveHours(value),
      raw: value,
    };
  }

  if (name === "personality_analysis") {
    return {
      display: formatFieldValue(value, name),
      raw: value,
    };
  }

  // Handle new JSON format fields with mode support
  if (
    name === "top_repositories" ||
    name === "total_commit_output" ||
    name === "weekly_commit_trend" ||
    name === "monthly_commit_stats" ||
    name === "busiest_day"
  ) {
    try {
      const parsed = JSON.parse(value);

      if (name === "total_commit_output" && typeof parsed === "object") {
        const total = Number(parsed.totalCommits) || 0;
        if (mode === "overview") {
          return {
            display: `${total.toLocaleString("zh-CN")} 次提交`,
            raw: value,
          };
        }
        const activeWeeks = Number(parsed.activeWeeks) || 0;
        return {
          display: `总提交 ${total.toLocaleString("zh-CN")}，活跃 ${activeWeeks} 周`,
          raw: value,
        };
      }

      // top_repositories: overview mode shows only first repo, detail mode shows all
      if (name === "top_repositories" && Array.isArray(parsed)) {
        if (mode === "overview") {
          if (parsed.length > 0) {
            const first = parsed[0];
            return {
              display: `${first.repository} (${first.commits} 次提交)`,
              raw: value,
            };
          } else {
            return {
              display: "暂无仓库数据",
              raw: value,
            };
          }
        } else {
          return {
            display: parsed
              .map((repo: { repository: string; commits: number }) => {
                return `${repo.repository} (${repo.commits})`;
              })
              .join(", "),
            raw: value,
          };
        }
      }

      // weekly_commit_trend: show summary in both modes (chart handles visualization)
      if (name === "weekly_commit_trend" && Array.isArray(parsed)) {
        return {
          display: `${parsed.length} 周`,
          raw: value,
        };
      }

      // monthly_commit_stats: show summary in both modes (chart handles visualization)
      if (name === "monthly_commit_stats" && Array.isArray(parsed)) {
        return {
          display: `${parsed.length} 个月`,
          raw: value,
        };
      }

      if (name === "busiest_day" && typeof parsed === "object") {
        return {
          display: `${parsed.date} (${parsed.commits} 次提交)`,
          raw: value,
        };
      }
    } catch {
      // Not valid JSON, fall through to default handling
    }
  }

  // Handle numeric fields
  if (name === "max_consecutive_days" || name === "longest_break") {
    if (value === "insufficient_data") {
      return {
        display: formatFieldValue(value, name),
        raw: value,
      };
    }
    return {
      display: `${value} 天`,
      raw: value,
    };
  }

  // Default: use mapping with fallback
  const mapped = getFieldMapping(name, value);
  return {
    display: mapped,
    raw: value,
  };
}

/**
 * Check if a value indicates data is missing or failed
 */
export function isDataMissing(value: string): boolean {
  return (
    value === "insufficient_data" ||
    value === "requires_time_stats" ||
    value === "analysis_failed" ||
    value === "inactive"
  );
}

