import { describe, it, expect } from "vitest";
import {
  buildRepoCapabilities,
  buildTimeStatsSummary,
  derivePendingEndpoints,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
} from "@/services/github/time-stats-quality";
import type {
  CommitDetailData,
  TimeStatsData,
  TimeStatsFetchJob,
} from "@/shared/types";

const okStats: TimeStatsData = {
  repository: "owner/repo",
  punchCard: [],
  commitActivity: [],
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
  fetchError: "GitHub stats still computing (202): commit_activity",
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
      pendingEndpoints: ["commit_activity", "code_frequency"],
      stepCounts: {},
    })),
    currentRepoIndex: 0,
    currentEndpoint: "commit_activity",
    totalStepsCompleted: 1,
    maxTotalSteps: 45,
    maxStepsPerEndpoint: 5,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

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
    expect(isTimeStatsAggregateValid([punchOnlyStats])).toBe(false);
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

  it("buildRepoCapabilities marks punch-only repo as behavior ready and others waiting", () => {
    const capabilities = buildRepoCapabilities({
      stored: punchOnlyStats,
      repository: punchOnlyStats.repository,
    });

    expect(capabilities).toEqual({
      behavior: "ready",
      activity: "waiting_github",
      lines: "waiting_github",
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

  it("buildRepoCapabilities marks active job endpoint as fetching", () => {
    const storedOther: TimeStatsData = {
      ...punchOnlyStats,
      repository: "owner/other",
    };
    const job = makeJob({
      targetRepos: ["tower1229/CangHai", "owner/other"],
      currentRepoIndex: 1,
      currentEndpoint: "code_frequency",
    });

    const capabilities = buildRepoCapabilities({
      stored: storedOther,
      job,
      repository: "owner/other",
    });

    expect(capabilities.lines).toBe("fetching");
    expect(capabilities.behavior).toBe("ready");
    expect(capabilities.activity).toBe("waiting_github");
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

  it("buildRepoCapabilities returns not_started when repo has no stored row", () => {
    const capabilities = buildRepoCapabilities({
      repository: "owner/pending",
    });

    expect(capabilities).toEqual({
      behavior: "not_started",
      activity: "not_started",
      lines: "not_started",
    });
  });

  it("buildTimeStatsSummary returns ready flags and preserves aggregate state", () => {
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
    expect(summary.behaviorReady).toBe(false);
    expect(summary.activityReady).toBe(false);
    expect(summary.linesReady).toBe(true);
    expect(summary.repos[0].fetchStatus).toBe("ok");
    expect(summary.repos[0].capabilities.lines).toBe("ready");
  });

  it("buildTimeStatsSummary exposes behaviorReady for punch-only aggregate", () => {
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
        repository: "tower1229/CangHai",
      },
    ];

    const summary = buildTimeStatsSummary({
      commits,
      recentRepos: [],
      timeStats: [punchOnlyStats],
    });

    expect(summary.state).toBe("partial");
    expect(summary.behaviorReady).toBe(true);
    expect(summary.activityReady).toBe(false);
    expect(summary.linesReady).toBe(false);
    expect(summary.repos[0].capabilities.behavior).toBe("ready");
  });
});
