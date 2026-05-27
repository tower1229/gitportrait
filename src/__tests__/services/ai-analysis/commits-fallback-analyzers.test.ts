import { describe, it, expect } from "vitest";
import {
  analyzeBusiestDay,
  analyzeWeeklyCodeTrend,
  resolveTimeDependentDataSource,
} from "@/services/ai-analysis/analyzers/algorithm-analyzers";
import type { CommitDetailData, GitHubExtendedData, UserData } from "@/shared/types";

const userData = {} as UserData;

function createCommit(date: string, repository = "owner/repo"): CommitDetailData {
  return {
    sha: `${date}-${repository}`,
    message: "msg",
    author: { name: "a", email: "a@example.com", date },
    committer: { name: "a", email: "a@example.com", date },
    repository,
  };
}

describe("commits fallback analyzers", () => {
  it("derives busiest_day from commits when time stats activity is empty", () => {
    const extendedData: GitHubExtendedData = {
      fetchedAt: Date.now(),
      username: "test",
      recentRepositories: [],
      popularRepositories: [],
      commits: [
        createCommit("2024-03-15T10:00:00Z"),
        createCommit("2024-03-15T12:00:00Z"),
        createCommit("2024-03-16T12:00:00Z"),
      ],
      readmes: [],
      techStackFiles: [],
      timeStats: [
        {
          repository: "owner/repo",
          punchCard: [[0, 0, 1]],
          commitActivity: [],
          codeFrequency: [],
          contributors: [],
        },
      ],
    };

    const result = analyzeBusiestDay(userData, extendedData);
    expect(JSON.parse(result)).toEqual({
      date: "2024-03-15",
      commits: 2,
    });
  });

  it("derives weekly_code_trend commit counts from commits when line stats are empty", () => {
    const extendedData: GitHubExtendedData = {
      fetchedAt: Date.now(),
      username: "test",
      recentRepositories: [],
      popularRepositories: [],
      commits: [
        createCommit("2024-01-07T10:00:00Z"),
        createCommit("2024-01-08T10:00:00Z"),
        createCommit("2024-01-15T10:00:00Z"),
      ],
      readmes: [],
      techStackFiles: [],
      timeStats: [],
    };

    const result = analyzeWeeklyCodeTrend(userData, extendedData);
    const parsed = JSON.parse(result) as Array<{ week: string; commits: number }>;
    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0]).toHaveProperty("commits");
    expect(parsed[0]).not.toHaveProperty("added");
  });

  it("resolveTimeDependentDataSource marks commits fallback from analyzer output", () => {
    const extendedData: GitHubExtendedData = {
      fetchedAt: Date.now(),
      username: "test",
      recentRepositories: [],
      popularRepositories: [],
      commits: [createCommit("2024-01-07T10:00:00Z")],
      readmes: [],
      techStackFiles: [],
      timeStats: [],
    };

    const weeklyValue = analyzeWeeklyCodeTrend(userData, extendedData);
    expect(
      resolveTimeDependentDataSource(
        "weekly_code_trend",
        weeklyValue,
        extendedData
      )
    ).toBe("commits");

    const busiestValue = analyzeBusiestDay(userData, extendedData);
    expect(
      resolveTimeDependentDataSource("busiest_day", busiestValue, extendedData)
    ).toBe("commits");
  });

  it("resolveTimeDependentDataSource returns undefined for requires_time_stats", () => {
    const extendedData: GitHubExtendedData = {
      fetchedAt: Date.now(),
      username: "test",
      recentRepositories: [],
      popularRepositories: [],
      commits: [],
      readmes: [],
      techStackFiles: [],
      timeStats: [],
    };

    expect(
      resolveTimeDependentDataSource(
        "weekly_code_trend",
        "requires_time_stats",
        extendedData
      )
    ).toBeUndefined();
  });
});
