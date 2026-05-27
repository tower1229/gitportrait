import type { SharedCardResponse } from "@/shared/types/core/user";
import type { LanguageStatsSummary } from "@/shared/types/core/github";

function sanitizeLanguageStats(
  languageStats: LanguageStatsSummary | undefined
): LanguageStatsSummary | undefined {
  if (!languageStats) {
    return languageStats;
  }

  return {
    ...languageStats,
    languages: languageStats.languages.map((entry) => ({
      ...entry,
      repos: [],
    })),
    primaryLanguage: languageStats.primaryLanguage
      ? {
          ...languageStats.primaryLanguage,
          repos: [],
        }
      : undefined,
  };
}

/**
 * Strip repository names and code-bearing fields from share payloads.
 * Aggregate statistics may still reflect private repository activity.
 */
export function sanitizeShareResponse(
  data: SharedCardResponse
): SharedCardResponse {
  return {
    ...data,
    userData: {
      ...data.userData,
      languageStats: sanitizeLanguageStats(data.userData.languageStats),
    },
  };
}
