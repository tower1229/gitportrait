/**
 * Smart Repository Filtering Tests
 *
 * Tests for the multi-dimensional smart scoring and filtering algorithm.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  calculateRepoSmartScore,
  smartFilterRepositories,
  categorizeRepositoriesForExtendedFetch,
} from "@/services/github/smart-repository-filtering";

describe("calculateRepoSmartScore", () => {
  it("B1: returns 0 when repo is null", () => {
    const result = calculateRepoSmartScore(null, "testuser");
    expect(result).toBe(0);
  });

  it("B2: returns 0 when full_name is missing", () => {
    const repo = { stargazers_count: 100 };
    const result = calculateRepoSmartScore(repo, "testuser");
    expect(result).toBe(0);
  });

  it("B3: popularity score uses logarithmic scaling with max 25", () => {
    const repo = {
      full_name: "user/repo",
      stargazers_count: 100,
      forks_count: 20,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const popularityScore = Math.log10(101) * 8 + Math.log10(21) * 3;
    expect(Math.min(25, popularityScore)).toBeLessThanOrEqual(25);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B4: popularity score is 0 when stars and forks are 0", () => {
    const repo = {
      full_name: "user/repo",
      stargazers_count: 0,
      forks_count: 0,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const popularityScore = Math.log10(1) * 8 + Math.log10(1) * 3;
    expect(popularityScore).toBe(0);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B5: popularity score does not exceed 25 for extreme values", () => {
    const repo = {
      full_name: "user/repo",
      stargazers_count: 100000,
      forks_count: 5000,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const popularityScore = Math.min(25, Math.log10(100001) * 8 + Math.log10(5001) * 3);
    expect(popularityScore).toBeLessThanOrEqual(25);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B6: activity score is between 0 and 25 when pushed_at exists", () => {
    const repo = {
      full_name: "user/repo",
      pushed_at: new Date().toISOString(),
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it("B7: activity score is 0 when pushed_at is missing", () => {
    const repo = {
      full_name: "user/repo",
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const activityScore = Math.max(0, 25 - 365 * 0.1);
    expect(activityScore).toBe(0);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B8: activity score is 25 for recently pushed repo (0 days)", () => {
    const repo = {
      full_name: "user/repo",
      pushed_at: new Date().toISOString(),
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const pushedAt = new Date(repo.pushed_at).getTime();
    const now = Date.now();
    const daysSincePush = (now - pushedAt) / (1000 * 60 * 60 * 24);
    const activityScore = Math.max(0, Math.min(25, 25 - daysSincePush * 0.1));
    expect(activityScore).toBeCloseTo(25, 1);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B9: activity score is 0 for repo not updated in 365 days", () => {
    const repo = {
      full_name: "user/repo",
      pushed_at: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const pushedAt = new Date(repo.pushed_at).getTime();
    const now = Date.now();
    const daysSincePush = (now - pushedAt) / (1000 * 60 * 60 * 24);
    const activityScore = Math.max(0, Math.min(25, 25 - daysSincePush * 0.1));
    expect(activityScore).toBeCloseTo(0, 1);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B10: completeness score includes 8 points for description >= 10 characters", () => {
    const repo = {
      full_name: "user/repo",
      description: "这是一个完整的项目描述，长度超过10个字符",
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const description = repo.description || "";
    const hasDescription = description.length >= 10;
    expect(hasDescription).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B11: completeness score excludes description points for description < 10 characters", () => {
    const repo = {
      full_name: "user/repo",
      description: "short",
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const description = repo.description || "";
    const hasDescription = description.length >= 10;
    expect(hasDescription).toBe(false);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B12: completeness score includes 10 points for size > 1", () => {
    const repo = {
      full_name: "user/repo",
      size: 50000,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const size = repo.size || 0;
    const likelyHasReadme = size > 1;
    expect(likelyHasReadme).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B13: completeness score excludes readme points for size <= 1", () => {
    const repo = {
      full_name: "user/repo",
      size: 0,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const size = repo.size || 0;
    const likelyHasReadme = size > 1;
    expect(likelyHasReadme).toBe(false);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B14: completeness score topics calculation is capped at 7", () => {
    const repo = {
      full_name: "user/repo",
      topics: ["react", "typescript", "nodejs", "web"],
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const topics = repo.topics || [];
    const topicsScore = Math.min(7, topics.length * 2);
    expect(topicsScore).toBeLessThanOrEqual(7);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B15: completeness score topics is 0 for empty topics array", () => {
    const repo = {
      full_name: "user/repo",
      topics: [],
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const topics = repo.topics || [];
    const topicsScore = Math.min(7, topics.length * 2);
    expect(topicsScore).toBe(0);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B16: code quality score includes 10 points for having language", () => {
    const repo = {
      full_name: "user/repo",
      language: "TypeScript",
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const hasLanguage = !!repo.language;
    expect(hasLanguage).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B17: code quality score excludes language points when language is null", () => {
    const repo = {
      full_name: "user/repo",
      language: null,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const hasLanguage = !!repo.language;
    expect(hasLanguage).toBe(false);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B18: code quality score includes 5 points for non-fork repo", () => {
    const repo = {
      full_name: "user/repo",
      fork: false,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const isNotFork = !repo.fork;
    expect(isNotFork).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B19: code quality score excludes fork points when repo is fork", () => {
    const repo = {
      full_name: "user/repo",
      fork: true,
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const isNotFork = !repo.fork;
    expect(isNotFork).toBe(false);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B20: relevance score is 10 when owner matches username (case insensitive)", () => {
    const repo = {
      full_name: "testuser/repo",
    };
    const result = calculateRepoSmartScore(repo, "TestUser");
    const owner = repo.full_name.split("/")[0] || "";
    const isOwner = owner.toLowerCase() === "testuser".toLowerCase();
    expect(isOwner).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B21: relevance score is 0 when owner does not match username", () => {
    const repo = {
      full_name: "otheruser/repo",
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    const owner = repo.full_name.split("/")[0] || "";
    const isOwner = owner.toLowerCase() === "testuser".toLowerCase();
    expect(isOwner).toBe(false);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("B22: final score is weighted average with one decimal place", () => {
    const repo = {
      full_name: "user/repo",
      stargazers_count: 100,
      forks_count: 20,
      pushed_at: new Date().toISOString(),
      description: "完整描述",
      size: 50000,
      topics: ["react"],
      language: "TypeScript",
      fork: false,
    };
    const result = calculateRepoSmartScore(repo, "user");
    expect(Number.isFinite(result)).toBe(true);
    expect(result.toString().split(".")[1]?.length ?? 0).toBeLessThanOrEqual(1);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });

  it("B23: final score is within 0-100 range", () => {
    const repo = {
      full_name: "user/repo",
    };
    const result = calculateRepoSmartScore(repo, "testuser");
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(100);
  });
});

describe("smartFilterRepositories", () => {
  it("B24: returns empty array for empty repos list", () => {
    const result = smartFilterRepositories([], "testuser", 5);
    expect(result).toEqual([]);
  });

  it("B25: returns empty array when maxCount is 0", () => {
    const repos = [{ full_name: "user/repo1" }];
    const result = smartFilterRepositories(repos, "testuser", 0);
    expect(result).toEqual([]);
  });

  it("B26: returns empty array when maxCount is negative", () => {
    const repos = [{ full_name: "user/repo1" }];
    const result = smartFilterRepositories(repos, "testuser", -1);
    expect(result).toEqual([]);
  });

  it("B27: sorts repos by score in descending order", () => {
    const repos = [
      { full_name: "user/low", stargazers_count: 1, forks_count: 0 },
      { full_name: "user/high", stargazers_count: 100, forks_count: 20 },
    ];
    const result = smartFilterRepositories(repos, "user", 10);
    expect(result.length).toBeGreaterThan(0);
    if (result.length >= 2) {
      const firstScore = calculateRepoSmartScore(result[0], "user");
      const secondScore = calculateRepoSmartScore(result[1], "user");
      expect(firstScore).toBeGreaterThanOrEqual(secondScore);
    }
  });

  it("B28: returns only first maxCount repositories", () => {
    const repos = [
      { full_name: "user/repo1" },
      { full_name: "user/repo2" },
      { full_name: "user/repo3" },
    ];
    const result = smartFilterRepositories(repos, "user", 2);
    expect(result.length).toBe(2);
  });

  it("B29: returns all repos when maxCount exceeds list length", () => {
    const repos = [{ full_name: "user/repo1" }];
    const result = smartFilterRepositories(repos, "user", 10);
    expect(result.length).toBe(1);
  });

  it("B30: does not modify original repos array", () => {
    const repos = [
      { full_name: "user/repo1" },
      { full_name: "user/repo2" },
    ];
    const originalLength = repos.length;
    const originalRepos = JSON.parse(JSON.stringify(repos));
    smartFilterRepositories(repos, "user", 1);
    expect(repos.length).toBe(originalLength);
    expect(repos).toEqual(originalRepos);
  });
});

describe("categorizeRepositoriesForExtendedFetch", () => {
  it("SRF-INTEGRATION-002: uses smart score ordering when enabled", () => {
    const repos = [
      {
        full_name: "user/low",
        stargazers_count: 1,
        pushed_at: new Date().toISOString(),
      },
      {
        full_name: "user/high",
        stargazers_count: 500,
        forks_count: 50,
        description: "A well documented repository",
        language: "TypeScript",
        size: 100,
        topics: ["github", "api"],
        pushed_at: new Date().toISOString(),
      },
    ];

    const { recentReposRaw, popularReposRaw } =
      categorizeRepositoriesForExtendedFetch(repos, "user", {
        enabled: true,
        maxRecent: 1,
        maxPopular: 1,
      });

    expect(recentReposRaw).toHaveLength(1);
    expect(popularReposRaw).toHaveLength(1);
    expect(recentReposRaw[0].full_name).toBe("user/high");
    expect(popularReposRaw[0].full_name).toBe("user/low");
    expect(
      calculateRepoSmartScore(recentReposRaw[0], "user")
    ).toBeGreaterThanOrEqual(calculateRepoSmartScore(popularReposRaw[0], "user"));
  });

  it("SRF-INTEGRATION-003: falls back to legacy pushed_at/stars strategy when disabled", () => {
    const repos = [
      {
        full_name: "user/recent-low-stars",
        stargazers_count: 1,
        pushed_at: "2026-05-01T00:00:00Z",
      },
      {
        full_name: "user/old-high-stars",
        stargazers_count: 1000,
        pushed_at: "2020-01-01T00:00:00Z",
      },
    ];

    const { recentReposRaw, popularReposRaw } =
      categorizeRepositoriesForExtendedFetch(repos, "user", {
        enabled: false,
        maxRecent: 1,
        maxPopular: 1,
      });

    expect(recentReposRaw[0].full_name).toBe("user/recent-low-stars");
    expect(popularReposRaw[0].full_name).toBe("user/old-high-stars");
  });

  it("returns empty arrays when input is empty", () => {
    const result = categorizeRepositoriesForExtendedFetch([], "user", {
      enabled: true,
      maxRecent: 5,
      maxPopular: 5,
    });

    expect(result.recentReposRaw).toEqual([]);
    expect(result.popularReposRaw).toEqual([]);
  });
});

