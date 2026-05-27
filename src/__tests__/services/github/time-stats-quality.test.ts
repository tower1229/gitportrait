import { describe, it, expect } from "vitest";
import {
  buildTimeStatsSummary,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
} from "@/services/github/time-stats-quality";
import type { CommitDetailData, TimeStatsData } from "@/shared/types";

const okStats: TimeStatsData = {
  repository: "owner/repo",
  punchCard: [],
  commitActivity: [],
  contributors: [
    {
      author: {
        login: "dev",
        id: 1,
        avatar_url: "https://example.com/a.png",
      },
      total: 10,
      weeks: [{ w: 1700000000, a: 100, d: 20, c: 5 }],
    },
  ],
  fetchStatus: "ok",
};

describe("time-stats-quality", () => {
  it("inferTimeStatsFetchStatus returns ok when contributor weeks exist", () => {
    expect(inferTimeStatsFetchStatus(okStats)).toBe("ok");
  });

  it("inferTimeStatsFetchStatus returns partial for punchCard-only data", () => {
    expect(
      inferTimeStatsFetchStatus({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        contributors: [],
      })
    ).toBe("partial");
  });

  it("isTimeStatsAggregateValid requires at least one ok repo", () => {
    expect(isTimeStatsAggregateValid([okStats])).toBe(true);
    expect(
      isTimeStatsAggregateValid([
        {
          repository: "owner/repo",
          punchCard: [[0, 0, 1]],
          commitActivity: [],
          contributors: [],
          fetchStatus: "partial",
        },
      ])
    ).toBe(false);
  });

  it("buildTimeStatsSummary returns ready when aggregate is valid", () => {
    const commits: CommitDetailData[] = [
      {
        sha: "abc",
        message: "msg",
        author: {
          name: "a",
          email: "a@example.com",
          date: "2024-01-01T00:00:00Z",
        },
        committer: {
          name: "a",
          email: "a@example.com",
          date: "2024-01-01T00:00:00Z",
        },
        repository: "owner/repo",
      },
    ];

    const summary = buildTimeStatsSummary({
      commits,
      recentRepos: [],
      timeStats: [okStats],
    });

    expect(summary.state).toBe("ready");
    expect(summary.repos[0].fetchStatus).toBe("ok");
  });
});
