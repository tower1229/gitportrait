/**
 * Analyzer Formatter Utilities
 *
 * Format field names and values for display, with fallback handling.
 */

import { getMappedText, hasMapping, extractPeakTime } from "@/components/ai-portrait/field-mappings";
import type { AnalysisItem } from "@/shared/types/ai/core";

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
    return "Analysis Failed";
  }
  if (value === "insufficient_data") {
    return "Insufficient Data";
  }
  if (value === "inactive" && fieldName === "active_hours") {
    return "Inactive";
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
  value: string,
  locale: string
): string {
  // Check if field has mapping
  if (hasMapping(fieldName)) {
    const mapped = getMappedText(fieldName, value, locale);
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
export function formatProjectTypeArray(
  value: string,
  locale: string
): string {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      // Map each type to translated text
      const typeLabels = parsed.map((type) => {
        const mapped = getMappedText("project_type", type, locale);
        return mapped !== type ? mapped : formatFieldName(type);
      });
      return typeLabels.join(" / ");
    }
  } catch {
    // Not JSON, try direct mapping
    return getMappedText("project_type", value, locale);
  }

  return formatFieldValue(value, "project_type");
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
export function formatActiveHours(value: string, locale: string): string {
  const peakTime = extractPeakTime(value);
  const baseText = getMappedText("active_hours", value, locale);

  if (peakTime) {
    const peakText = locale.startsWith("zh")
      ? `（${peakTime} 最集中）`
      : ` (peak ${peakTime})`;
    return baseText + peakText;
  }

  return baseText;
}

/**
 * Get display text for an analysis item
 * Returns both the mapped text and the raw value for tooltip
 */
export function getDisplayText(
  item: AnalysisItem,
  locale: string
): { display: string; raw: string } {
  const { name, value } = item;

  // Special handling for different field types
  if (name === "project_type") {
    return {
      display: formatProjectTypeArray(value, locale),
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
      display: formatActiveHours(value, locale),
      raw: value,
    };
  }

  if (name === "personality_analysis") {
    return {
      display: formatFieldValue(value, name),
      raw: value,
    };
  }

  // Default: use mapping with fallback
  const mapped = getFieldMapping(name, value, locale);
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
    value === "analysis_failed" ||
    value === "insufficient_data" ||
    value === "inactive"
  );
}

