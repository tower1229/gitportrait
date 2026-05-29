import type { AnalysisItem } from "@/shared/types";

export const REQUIRED_COMMIT_OUTPUT_ANALYZER_KEYS = [
  "total_commit_output",
  "weekly_commit_trend",
  "monthly_commit_stats",
] as const;

export const LEGACY_LINE_ANALYZER_KEYS = [
  "total_lines_of_code",
  "weekly_code_trend",
  "monthly_code_stats",
] as const;

export function isAnalyzerOutputStale(
  items: AnalysisItem[] | null | undefined
): boolean {
  if (!items?.length) {
    return true;
  }

  const names = new Set(items.map((item) => item.name));
  const hasAllNew = REQUIRED_COMMIT_OUTPUT_ANALYZER_KEYS.every((key) =>
    names.has(key)
  );
  const hasAnyLegacy = LEGACY_LINE_ANALYZER_KEYS.some((key) => names.has(key));

  return !hasAllNew || hasAnyLegacy;
}

export function isAnalyzerOutputStaleFromJson(
  analyzerOutput: string | null | undefined
): boolean {
  if (!analyzerOutput) {
    return true;
  }

  try {
    const parsed = JSON.parse(analyzerOutput);
    return isAnalyzerOutputStale(Array.isArray(parsed) ? parsed : []);
  } catch {
    return true;
  }
}
