import type { LanguageStatsSummary } from "@/shared/types/core/github";

function isLanguageStatsSummary(
  value: unknown
): value is LanguageStatsSummary {
  if (!value || typeof value !== "object") {
    return false;
  }

  const stats = value as Record<string, unknown>;
  return (
    typeof stats.totalLanguages === "number" &&
    Array.isArray(stats.languages)
  );
}

/**
 * Resolve the number of distinct languages for analyzer logic.
 */
export function getLanguageCount(
  languageStats: UserDataLanguageStats | undefined
): number {
  if (!languageStats) {
    return 0;
  }

  if (isLanguageStatsSummary(languageStats)) {
    if (languageStats.totalLanguages > 0) {
      return languageStats.totalLanguages;
    }
    return languageStats.languages.length;
  }

  return Object.keys(languageStats).length;
}

/**
 * Normalize language stats to a percentage map keyed by language name.
 * Supports both LanguageStatsSummary (DB) and legacy flat maps.
 */
export function getLanguagePercentMap(
  languageStats: UserDataLanguageStats | undefined
): Record<string, number> {
  if (!languageStats) {
    return {};
  }

  if (isLanguageStatsSummary(languageStats)) {
    if (!languageStats.languages.length || languageStats.totalBytes <= 0) {
      return {};
    }

    return languageStats.languages.reduce<Record<string, number>>(
      (acc, entry) => {
        acc[entry.language] = Math.round(
          (entry.totalBytes / languageStats.totalBytes) * 100
        );
        return acc;
      },
      {}
    );
  }

  return { ...languageStats };
}

/**
 * Return top language names sorted by usage percentage (descending).
 */
export function getTopLanguageNames(
  languageStats: UserDataLanguageStats | undefined,
  limit = 10
): string[] {
  const percentMap = getLanguagePercentMap(languageStats);
  return Object.entries(percentMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit)
    .map(([language]) => language);
}

export type UserDataLanguageStats =
  | LanguageStatsSummary
  | Record<string, number>;
