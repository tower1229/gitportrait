import { describe, it, expect } from "vitest";
import {
  buildTimeStatsSummary,
  derivePendingEndpoints,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
} from "@/services/github/time-stats-quality";
import type { CommitDetailData, TimeStatsData } from "@/shared/types";

const okStats: TimeStatsData = {
  repository: "owner/repo",
  punchCard: [],
  commitActivity: [],
  codeFrequency: [[1700000000, 100, 20]],
  contributors: [],
  fetchStatus: "ok",
};

describe("time-stats-quality", () => {
  it("inferTimeStatsFetchStatus returns ok when code_frequency lines exist", () => {
    expect(inferTimeStatsFetchStatus(okStats)).toBe("ok");
  });

  it("inferTimeStatsFetchStatus returns partial for punchCard-only data", () => {
    expect(
      inferTimeStatsFetchStatus({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        codeFrequency: [],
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
          codeFrequency: [],
          contributors: [],
          fetchStatus: "partial",
        },
      ])
    ).toBe(false);
  });

  it("derivePendingEndpoints lists missing endpoints only", () => {
    expect(
      derivePendingEndpoints({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
      })
    ).toEqual(["commit_activity", "code_frequency"]);

    expect(
      derivePendingEndpoints({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
        codeFrequency: okStats.codeFrequency,
        contributors: [],
      })
    ).toEqual([]);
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
