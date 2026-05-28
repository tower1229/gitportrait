import { describe, it, expect } from "vitest";
import {
  buildRepoCapabilities,
  buildTimeStatsSummary,
  derivePendingPhases,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
} from "@/services/github/time-stats-quality";
import type {
  CommitDetailData,
  TimeStatsData,
  TimeStatsFetchJob,
} from "@/shared/types";

const usableStats: TimeStatsData = {
  repository: "owner/repo",
  punchCard: [[0, 0, 1]],
  commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
  codeFrequency: [[1700000000, 100, 20]],
  contributors: [],
  fetchStatus: "ok",
};

const punchOnlyStats: TimeStatsData = {
  repository: "tower1229/CangHai",
  punchCard: [[0, 0, 1]],
  commitActivity: [],
  codeFrequency: [],
  contributors: [],
  fetchStatus: "partial",
};

function makeJob(
  overrides: Partial<TimeStatsFetchJob> & Pick<TimeStatsFetchJob, "targetRepos">
): TimeStatsFetchJob {
  return {
    status: "fetching",
    mode: "full",
    phase: "initial",
    repoStates: overrides.targetRepos.map((repository) => ({
      repository,
      pendingPhases: ["activity_commits", "code_frequency"],
      stepCounts: {},
    })),
    currentRepoIndex: 0,
    currentPhase: "code_frequency",
    totalStepsCompleted: 1,
    maxTotalSteps: 45,
    maxStepsPerPhase: 5,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe("time-stats-quality", () => {
  it("inferTimeStatsFetchStatus returns ok when commit activity days exist", () => {
    expect(inferTimeStatsFetchStatus(usableStats)).toBe("ok");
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

  it("isTimeStatsAggregateValid requires behavior and activity on at least one repo", () => {
    expect(isTimeStatsAggregateValid([usableStats])).toBe(true);
    expect(isTimeStatsAggregateValid([punchOnlyStats])).toBe(false);
  });

  it("derivePendingPhases lists missing phases only", () => {
    expect(
      derivePendingPhases({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
      })
    ).toContain("activity_commits");

    expect(
      derivePendingPhases({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
        codeFrequency: usableStats.codeFrequency,
        contributors: [],
        participation: { owner: [1], all: [1] },
      })
    ).not.toContain("activity_commits");
  });

  it("buildRepoCapabilities marks punch-only repo as behavior ready", () => {
    const capabilities = buildRepoCapabilities({
      stored: punchOnlyStats,
      repository: punchOnlyStats.repository,
    });

    expect(capabilities).toEqual({
      behavior: "ready",
      activity: "not_started",
      lines: "not_started",
    });
  });

  it("buildRepoCapabilities maps 422 fetchError to unavailable for lines", () => {
    const capabilities = buildRepoCapabilities({
      stored: {
        ...punchOnlyStats,
        fetchError: "HTTP 422 Unprocessable Entity: code_frequency",
      },
      repository: punchOnlyStats.repository,
    });

    expect(capabilities.lines).toBe("unavailable");
    expect(capabilities.behavior).toBe("ready");
  });

  it("buildRepoCapabilities marks active job phase as fetching", () => {
    const storedOther: TimeStatsData = {
      ...punchOnlyStats,
      repository: "owner/other",
    };
    const job = makeJob({
      targetRepos: ["tower1229/CangHai", "owner/other"],
      currentRepoIndex: 1,
      currentPhase: "code_frequency",
    });

    const capabilities = buildRepoCapabilities({
      stored: storedOther,
      job,
      repository: "owner/other",
    });

    expect(capabilities.lines).toBe("fetching");
    expect(capabilities.behavior).toBe("ready");
    expect(capabilities.activity).toBe("not_started");
  });

  it("buildRepoCapabilities treats legacy contributors weeks as lines ready", () => {
    const capabilities = buildRepoCapabilities({
      stored: {
        repository: "owner/repo",
        punchCard: [],
        commitActivity: [],
        codeFrequency: [],
        contributors: [
          {
            author: { login: "dev", id: 1, avatarUrl: "https://example.com/a.png" },
            total: 10,
            weeks: [{ w: 1, a: 5, d: 1, c: 2 }],
          },
        ],
      },
      repository: "owner/repo",
    });

    expect(capabilities.lines).toBe("ready");
  });

  it("buildTimeStatsSummary returns ready when behavior and activity are usable", () => {
    const summary = buildTimeStatsSummary({
      commits: [],
      recentRepos: [
        {
          fullName: "owner/repo",
          name: "repo",
          description: "",
          private: false,
          language: "TypeScript",
          stargazersCount: 0,
          forksCount: 0,
          createdAt: "",
          updatedAt: "",
          pushedAt: Date.now(),
          size: 0,
          defaultBranch: "main",
          topics: [],
          license: null,
          archived: false,
          disabled: false,
          visibility: "public",
          fork: false,
          openIssuesCount: 0,
          watchersCount: 0,
          homepage: null,
          owner: { login: "owner", avatarUrl: "" },
        },
      ],
      timeStats: [usableStats],
    });

    expect(summary.state).toBe("ready");
    expect(summary.behaviorReady).toBe(true);
    expect(summary.activityReady).toBe(true);
    expect(summary.linesReady).toBe(true);
  });

  it("buildTimeStatsSummary exposes behaviorReady for punch-only aggregate", () => {
    const commits: CommitDetailData[] = [
      {
        sha: "abc",
        message: "msg",
        author: {
          name: "a",
          email: "a@example.com",
          date: "2024-01-07T12:00:00Z",
        },
        committer: {
          name: "a",
          email: "a@example.com",
          date: "2024-01-07T12:00:00Z",
        },
        repository: "tower1229/CangHai",
      },
    ];

    const summary = buildTimeStatsSummary({
      commits,
      recentRepos: [],
      timeStats: [punchOnlyStats],
    });

    expect(summary.state).toBe("ready");
    expect(summary.behaviorReady).toBe(true);
    expect(summary.activityReady).toBe(true);
    expect(summary.linesReady).toBe(false);
  });
});
