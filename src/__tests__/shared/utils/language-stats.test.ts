import { describe, it, expect } from "vitest";
import {
  getLanguageCount,
  getLanguagePercentMap,
  getTopLanguageNames,
} from "@/shared/utils/language-stats";
import type { LanguageStatsSummary } from "@/shared/types/core/github";

const summary: LanguageStatsSummary = {
  totalLanguages: 3,
  totalBytes: 1000,
  analyzedRepos: 5,
  languages: [
    {
      language: "TypeScript",
      totalBytes: 600,
      repoCount: 2,
      primaryRepoCount: 1,
      percentageByBytes: 60,
      percentageByRepos: 40,
      languageRank: 1,
      repos: [],
    },
    {
      language: "Go",
      totalBytes: 300,
      repoCount: 2,
      primaryRepoCount: 1,
      percentageByBytes: 30,
      percentageByRepos: 40,
      languageRank: 2,
      repos: [],
    },
    {
      language: "Python",
      totalBytes: 100,
      repoCount: 1,
      primaryRepoCount: 0,
      percentageByBytes: 10,
      percentageByRepos: 20,
      languageRank: 3,
      repos: [],
    },
  ],
  metadata: {
    analysisVersion: "1.0.0",
    lastUpdated: Date.now(),
    cacheExpiry: Date.now() + 86400000,
  },
};

describe("language-stats utils", () => {
  it("counts languages from LanguageStatsSummary", () => {
    expect(getLanguageCount(summary)).toBe(3);
  });

  it("builds percentage map from LanguageStatsSummary", () => {
    expect(getLanguagePercentMap(summary)).toEqual({
      TypeScript: 60,
      Go: 30,
      Python: 10,
    });
  });

  it("returns top language names sorted by percentage", () => {
    expect(getTopLanguageNames(summary, 2)).toEqual(["TypeScript", "Go"]);
  });

  it("supports legacy flat maps", () => {
    const legacy = { TypeScript: 70, Rust: 30 };
    expect(getLanguageCount(legacy)).toBe(2);
    expect(getTopLanguageNames(legacy, 1)).toEqual(["TypeScript"]);
  });
});
