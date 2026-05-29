import { describe, it, expect } from "vitest";
import {
  buildRepoCapabilities,
  buildTimeStatsSummary,
  derivePendingPhases,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
  repoHasCommitOutput,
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
  codeFrequency: [],
  contributors: [],
  participation: { owner: [1, 0], all: [1, 0] },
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
      pendingPhases: ["activity_commits", "participation"],
      stepCounts: {},
    })),
    currentRepoIndex: 0,
    currentPhase: "participation",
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
      })
    ).toBe("partial");
  });

  it("isTimeStatsAggregateValid requires behavior, activity, and commit output", () => {
    expect(isTimeStatsAggregateValid([usableStats])).toBe(true);
    expect(isTimeStatsAggregateValid([punchOnlyStats])).toBe(false);
  });

  it("repoHasCommitOutput is true with participation or activity days", () => {
    expect(repoHasCommitOutput(usableStats)).toBe(true);
    expect(
      repoHasCommitOutput({
        ...punchOnlyStats,
        participation: { owner: [2], all: [2] },
      })
    ).toBe(true);
    expect(repoHasCommitOutput(punchOnlyStats)).toBe(false);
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
        codeFrequency: [],
        contributors: [],
        participation: { owner: [1], all: [1] },
      })
    ).not.toContain("activity_commits");
    expect(
      derivePendingPhases({
        repository: "owner/repo",
        punchCard: [[0, 0, 1]],
        commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
        codeFrequency: [],
        contributors: [],
      })
    ).toContain("participation");
  });

  it("buildRepoCapabilities marks punch-only repo as behavior ready", () => {
    const capabilities = buildRepoCapabilities({
      stored: punchOnlyStats,
      repository: punchOnlyStats.repository,
    });

    expect(capabilities).toEqual({
      behavior: "ready",
      activity: "not_started",
      commit_output: "not_started",
    });
  });

  it("buildRepoCapabilities maps 422 fetchError to unavailable for commit_output", () => {
    const capabilities = buildRepoCapabilities({
      stored: {
        ...punchOnlyStats,
        fetchError: "HTTP 422 Unprocessable Entity: participation",
      },
      repository: punchOnlyStats.repository,
    });

    expect(capabilities.commit_output).toBe("unavailable");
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
      currentPhase: "participation",
    });

    const capabilities = buildRepoCapabilities({
      stored: storedOther,
      job,
      repository: "owner/other",
    });

    expect(capabilities.commit_output).toBe("fetching");
    expect(capabilities.behavior).toBe("ready");
    expect(capabilities.activity).toBe("not_started");
  });

  it("buildRepoCapabilities treats participation as commit_output ready", () => {
    const capabilities = buildRepoCapabilities({
      stored: {
        repository: "owner/repo",
        punchCard: [],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
        participation: { owner: [3], all: [3] },
      },
      repository: "owner/repo",
    });

    expect(capabilities.commit_output).toBe("ready");
  });

  it("buildTimeStatsSummary returns ready when all three capabilities are usable", () => {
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
    expect(summary.commitOutputReady).toBe(true);
  });

  it("buildTimeStatsSummary marks commitOutputReady when activity fallback fills gap", () => {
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
    expect(summary.commitOutputReady).toBe(true);
  });
});
