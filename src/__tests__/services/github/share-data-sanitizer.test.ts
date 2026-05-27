import { describe, expect, it } from "vitest";
import { sanitizeShareResponse } from "@/services/github/share-data-sanitizer";
import type { SharedCardResponse } from "@/shared/types/core/user";

function buildSharePayload(): SharedCardResponse {
  return {
    userData: {
      login: "dev",
      name: "Dev",
      username: "dev",
      avatarUrl: "https://example.com/a.png",
      bio: "",
      blog: "",
      location: "",
      twitterUsername: "",
      publicRepos: 2,
      followers: 1,
      following: 0,
      totalStars: 10,
      totalForks: 1,
      contributionScore: 50,
      commits: 100,
      pullRequests: 5,
      issues: 1,
      reviews: 2,
      contributedRepos: 3,
      languageStats: {
        totalLanguages: 1,
        totalBytes: 1000,
        analyzedRepos: 1,
        languages: [
          {
            language: "TypeScript",
            totalBytes: 1000,
            repoCount: 1,
            primaryRepoCount: 1,
            percentageByBytes: 100,
            percentageByRepos: 100,
            languageRank: 1,
            repos: ["owner/private-repo"],
          },
        ],
        primaryLanguage: {
          language: "TypeScript",
          totalBytes: 1000,
          repoCount: 1,
          primaryRepoCount: 1,
          percentageByBytes: 100,
          percentageByRepos: 100,
          languageRank: 1,
          repos: ["owner/private-repo"],
        },
        metadata: {
          analysisVersion: "v1",
          lastUpdated: 1,
          cacheExpiry: 2,
        },
      },
      createdAt: 1,
      updatedAt: 1,
    },
    multiDimensionScore: {},
    activityScores: {
      stars: 10,
      forks: 1,
      commits: 100,
      pullRequests: 5,
      issues: 1,
      reviews: 2,
    },
    metadata: {
      cached: false,
      version: "test",
      responseTime: 1,
      lastCalculated: 1,
      dataVersion: "v1",
      timestamp: 1,
    },
    templateType: "contribute",
    expiresAt: Date.now() + 1000,
  };
}

describe("sanitizeShareResponse", () => {
  it("strips repository names while preserving aggregate stats", () => {
    const sanitized = sanitizeShareResponse(buildSharePayload());

    expect(sanitized.userData.commits).toBe(100);
    expect(sanitized.userData.languageStats?.languages[0]?.repos).toEqual([]);
    expect(sanitized.userData.languageStats?.primaryLanguage?.repos).toEqual([]);
    expect(sanitized.userData.languageStats?.languages[0]?.repoCount).toBe(1);
  });

  it("strips repos from every language entry in table-driven cases", () => {
    const payload = buildSharePayload();
    payload.userData.languageStats!.languages.push({
      language: "Go",
      totalBytes: 500,
      repoCount: 2,
      primaryRepoCount: 1,
      percentageByBytes: 33,
      percentageByRepos: 50,
      languageRank: 2,
      repos: ["owner/private-a", "owner/private-b"],
    });

    const sanitized = sanitizeShareResponse(payload);

    for (const entry of sanitized.userData.languageStats?.languages ?? []) {
      expect(entry.repos).toEqual([]);
      expect(entry.repoCount).toBeGreaterThan(0);
    }
    expect(sanitized.userData.languageStats?.primaryLanguage?.repos).toEqual([]);
  });
});
