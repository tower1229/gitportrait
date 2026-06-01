import { describe, it, expect, vi, beforeEach } from "vitest";
import { TimeStatsFetchOrchestrator } from "@/services/github/time-stats-fetch-orchestrator";
import { createInitialFetchJob } from "@/services/github/time-stats-job-utils";
import { GitHubRateLimitExceededError } from "@/services/github/github-api-client";
import { DATABASE_CONFIG } from "@/shared/constants/github-extended-cache";
import type { TimeStatsData, TimeStatsSyncState } from "@/shared/types";

const mockDb = {
  select: vi.fn(),
  update: vi.fn(),
};

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => mockDb),
}));

function mockSelectChain(getImpl: () => Promise<unknown>) {
  mockDb.select.mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        get: vi.fn().mockImplementation(getImpl),
      }),
    }),
  });
}

function mockMutableRecord(initial: Record<string, unknown>) {
  const record = { ...initial };
  mockSelectChain(async () => record);
  return record;
}

function captureUpdates(mutableRecord?: Record<string, unknown>) {
  const sets: Record<string, unknown>[] = [];
  mockDb.update.mockReturnValue({
    set: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
      sets.push(payload);
      if (mutableRecord) {
        Object.assign(mutableRecord, payload);
      }
      return {
        where: vi.fn().mockResolvedValue(undefined),
      };
    }),
  });
  return sets;
}

describe("TimeStatsFetchOrchestrator", () => {
  let orchestrator: TimeStatsFetchOrchestrator;
  let fetchService: {
    fetchTimeStatsEndpoint: ReturnType<typeof vi.fn>;
    fetchRepoActivityCommits: ReturnType<typeof vi.fn>;
    fetchParticipation: ReturnType<typeof vi.fn>;
  };
  let shouldUpdateTimeStats: ReturnType<typeof vi.fn>;

  const userId = "user-1";
  const baseRecord = {
    userId,
    recentRepositoriesData: JSON.stringify([{ fullName: "o/r1" }]),
    commitsData: JSON.stringify([]),
    timeStatsData: null,
    timeStatsSyncState: null,
    updateStatus: "completed",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    fetchService = {
      fetchTimeStatsEndpoint: vi.fn(),
      fetchRepoActivityCommits: vi.fn().mockResolvedValue({
        commits: [
          {
            sha: "abc",
            message: "m",
            author: {
              name: "n",
              email: "e",
              date: "2024-01-07T12:00:00Z",
            },
            committer: {
              name: "n",
              email: "e",
              date: "2024-01-07T12:00:00Z",
            },
            repository: "owner/repo1",
          },
        ],
        truncated: false,
        pagesFetched: 1,
        hasMorePages: false,
      }),
      fetchParticipation: vi.fn().mockResolvedValue({
        outcome: "ready",
        participation: { owner: [1], all: [1] },
      }),
    };
    shouldUpdateTimeStats = vi.fn(() => ({
      mode: "full" as const,
      reason: "first_sync",
      newRepos: ["owner/repo1", "owner/repo2"],
    }));

    orchestrator = new TimeStatsFetchOrchestrator(
      mockDb as never,
      undefined,
      fetchService as never,
      {
        shouldUpdateTimeStats,
        extractTimeStatsRepositoryList: vi.fn(() => [
          "owner/repo1",
          "owner/repo2",
        ]),
        mergeTimeStats: vi.fn((existing: TimeStatsData[], incoming: TimeStatsData[]) => {
          const map = new Map(existing.map((item) => [item.repository, item]));
          for (const item of incoming) {
            map.set(item.repository, item);
          }
          return Array.from(map.values());
        }),
        invalidateUserCaches: vi.fn().mockResolvedValue(undefined),
        getExtendedDataFromDb: vi.fn().mockResolvedValue(null),
        updateCacheAsync: vi.fn(),
        resolveGitHubUsername: vi.fn().mockResolvedValue("owner"),
      }
    );
  });

  it("starts a new v1.1 job and schedules first endpoint step", async () => {
    mockSelectChain(async () => baseRecord);
    captureUpdates();

    const waitUntil = vi.fn((promise: Promise<void>) => {
      void promise;
    });

    const result = await orchestrator.startOrContinueTimeStatsFetch(
      userId,
      { force: true },
      waitUntil
    );

    expect(result.actionTaken).toBe("new");
    expect(result.progress).toMatchObject({
      current: 0,
      currentRepo: "owner/repo1",
      currentPhase: "punch_card",
      phase: "initial",
    });
    expect(result.progress?.total).toBeGreaterThan(0);
    expect(waitUntil).toHaveBeenCalled();
  });

  it("finalizes active job when all target repos are already ready in storage", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });
    job.status = "ready_continue";
    job.currentRepoIndex = 1;
    job.currentPhase = "activity_commits";
    job.totalStepsCompleted = 31;

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.2.0",
      fetchJob: job,
    };

    const readyRepo = {
      repository: "owner/repo1",
      punchCard: [[0, 0, 1]],
      commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
      codeFrequency: [],
      participation: { owner: [1], all: [1] },
      contributors: [],
      fetchStatus: "ok" as const,
    };

    const record = mockMutableRecord({
      ...baseRecord,
      timeStatsData: JSON.stringify([
        readyRepo,
        { ...readyRepo, repository: "owner/repo2" },
      ]),
      timeStatsSyncState: JSON.stringify(syncState),
    });
    const sets = captureUpdates(record);

    const result = await orchestrator.startOrContinueTimeStatsFetch(userId, {});

    expect(result.actionTaken).toBe("already_done");
    expect(result.timeStatsFetchStatus).toBe("completed");

    const finalizeUpdate = sets.find((payload) => payload.timeStatsFetchedAt);
    expect(finalizeUpdate).toBeDefined();
  });

  it("finalizes active job when global step budget is exhausted", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });
    job.status = "ready_continue";
    job.totalStepsCompleted = job.maxTotalSteps;

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.2.0",
      fetchJob: job,
    };

    const record = mockMutableRecord({
      ...baseRecord,
      timeStatsData: JSON.stringify([
        {
          repository: "owner/repo1",
          punchCard: [[0, 0, 1]],
          commitActivity: [],
          codeFrequency: [],
          contributors: [],
          fetchStatus: "partial",
        },
      ]),
      timeStatsSyncState: JSON.stringify(syncState),
    });
    const sets = captureUpdates(record);

    const result = await orchestrator.startOrContinueTimeStatsFetch(userId, {});

    expect(result.timeStatsFetchStatus).toBe("completed");
    expect(sets.find((payload) => payload.timeStatsFetchedAt)).toBeDefined();
  });

  it("returns in_progress when job is fetching", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.status = "fetching";

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));

    const result = await orchestrator.startOrContinueTimeStatsFetch(userId, {});

    expect(result.actionTaken).toBe("in_progress");
  });

  it("returns continued when job is ready_continue", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });
    job.status = "ready_continue";
    job.currentRepoIndex = 1;
    job.currentEndpoint = "punch_card";
    job.totalStepsCompleted = 3;

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    captureUpdates();

    const waitUntil = vi.fn((promise: Promise<void>) => {
      void promise;
    });

    const result = await orchestrator.startOrContinueTimeStatsFetch(
      userId,
      {},
      waitUntil
    );

    expect(result.actionTaken).toBe("continued");
    expect(waitUntil).toHaveBeenCalled();
  });

  it("runSingleStep persists endpoint data and marks ready_continue", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });
    job.status = "fetching";

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    const sets = captureUpdates();

    fetchService.fetchTimeStatsEndpoint.mockResolvedValue({
      endpoint: "punch_card",
      outcome: "ready",
      payload: { punchCard: [[0, 0, 1]] },
    });

    await orchestrator.runSingleStep(userId);

    expect(fetchService.fetchTimeStatsEndpoint).toHaveBeenCalledWith(
      "owner/repo1",
      "punch_card",
      expect.objectContaining({ maxPollAttempts: 2 })
    );

    const partialUpdate = sets.find((payload) => payload.timeStatsData);
    expect(partialUpdate).toBeDefined();
    expect(partialUpdate?.timeStatsCount).toBe(1);

    const syncStateUpdates = sets
      .filter((payload) => payload.timeStatsSyncState)
      .map((payload) =>
        JSON.parse(String(payload.timeStatsSyncState)) as TimeStatsSyncState
      );

    const readyState = syncStateUpdates.find(
      (state) => state.fetchJob?.status === "ready_continue"
    );
    expect(readyState?.fetchJob?.currentPhase).toBe("participation");
  });

  it("runSingleStep enters retry_partial after initial pass with partial repos", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.status = "fetching";
    job.currentRepoIndex = 0;
    job.currentPhase = "participation";
    job.repoStates[0].pendingPhases = ["participation"];
    job.repoStates[0].stepCounts.participation = job.maxStepsPerPhase;

    const storedStats: TimeStatsData[] = [
      {
        repository: "owner/repo1",
        punchCard: [[0, 0, 1]],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
        fetchStatus: "partial",
      },
    ];

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsData: JSON.stringify(storedStats),
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    const sets = captureUpdates();

    fetchService.fetchParticipation.mockResolvedValue({
      outcome: "unavailable",
      httpStatus: 422,
      message: "Participation stats unavailable for owner/repo1 (HTTP 422)",
    });

    await orchestrator.runSingleStep(userId);

    const syncStateUpdates = sets
      .filter((payload) => payload.timeStatsSyncState)
      .map((payload) =>
        JSON.parse(String(payload.timeStatsSyncState)) as TimeStatsSyncState
      );

    const retryState = syncStateUpdates.at(-1);
    expect(retryState?.fetchJob?.phase).toBe("retry_partial");
    expect(retryState?.fetchJob?.status).toBe("ready_continue");
  });

  it("runSingleStep finalizes when participation becomes ready", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.status = "fetching";
    job.currentPhase = "participation";
    job.repoStates[0].pendingPhases = ["participation"];

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    const record = mockMutableRecord({
      ...baseRecord,
      timeStatsData: JSON.stringify([
        {
          repository: "owner/repo1",
          punchCard: [[0, 0, 1]],
          commitActivity: [{ week: 1, days: [1, 0, 0, 0, 0, 0, 0], total: 1 }],
          codeFrequency: [],
          contributors: [],
          fetchStatus: "ok",
        },
      ]),
      timeStatsSyncState: JSON.stringify(syncState),
    });
    const sets = captureUpdates(record);

    fetchService.fetchParticipation.mockResolvedValue({
      outcome: "ready",
      participation: { owner: [1, 2, 3], all: [1, 2, 3] },
    });

    await orchestrator.runSingleStep(userId);

    const finalizeUpdate = sets.find((payload) => payload.timeStatsFetchedAt);
    expect(finalizeUpdate).toBeDefined();

    const finalSyncState = JSON.parse(
      String(finalizeUpdate?.timeStatsSyncState)
    ) as TimeStatsSyncState;
    expect(finalSyncState.fetchJob?.status).toBe("completed");
  });

  it("resolveStaleFetchJob recovers stale fetching jobs to ready_continue", async () => {
    const staleUpdatedAt =
      Date.now() - DATABASE_CONFIG.TIME_STATS_FETCH_STALE_MS - 1000;
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.status = "fetching";
    job.startedAt = staleUpdatedAt;
    job.updatedAt = staleUpdatedAt;

    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    let storedSyncState = JSON.stringify(syncState);
    mockSelectChain(async () => ({
      timeStatsSyncState: storedSyncState,
    }));
    const sets = captureUpdates();
    mockDb.update.mockReturnValue({
      set: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
        sets.push(payload);
        if (payload.timeStatsSyncState) {
          storedSyncState = String(payload.timeStatsSyncState);
        }
        return {
          where: vi.fn().mockResolvedValue(undefined),
        };
      }),
    });

    const resolved = await orchestrator.resolveStaleFetchJob(userId, syncState);

    expect(resolved?.fetchJob?.status).toBe("ready_continue");
  });

  it("buildFetchStatusFields exposes endpoint progress for v1.1 jobs", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1", "owner/repo2"],
    });
    job.status = "ready_continue";
    job.currentPhase = "participation";

    const fields = orchestrator.buildFetchStatusFields({
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    });

    expect(fields.timeStatsActionRequired).toBe("continue");
    expect(fields.timeStatsFetchProgress).toMatchObject({
      currentPhase: "participation",
      phase: "initial",
      currentRepo: "owner/repo1",
    });
  });

  it("schedules another retry_partial round when budget remains", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.status = "fetching";
    job.phase = "retry_partial";
    job.currentPhase = "participation";
    job.repoStates = [
      {
        repository: "owner/repo1",
        pendingPhases: ["participation"],
        stepCounts: { participation: job.maxStepsPerPhase },
      },
    ];
    job.totalStepsCompleted = 1;

    const syncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    const record = mockMutableRecord({
      ...baseRecord,
      timeStatsData: JSON.stringify([
        {
          repository: "owner/repo1",
          punchCard: [[0, 0, 1]],
          commitActivity: [],
          codeFrequency: [],
        contributors: [],
          fetchStatus: "partial",
        },
      ]),
      timeStatsSyncState: JSON.stringify(syncState),
    });
    const sets = captureUpdates(record);

    fetchService.fetchParticipation.mockResolvedValue({
      outcome: "invalid",
      message: "Participation owner series has no commits for owner/repo1",
    });

    await orchestrator.runSingleStep(userId);

    const syncStateUpdates = sets
      .filter((payload) => payload.timeStatsSyncState)
      .map((payload) =>
        JSON.parse(String(payload.timeStatsSyncState)) as typeof syncState
      );
    const lastState = syncStateUpdates.at(-1);

    expect(lastState?.fetchJob?.status).toBe("ready_continue");
    expect(lastState?.fetchJob?.phase).toBe("retry_partial");
    expect(sets.find((payload) => payload.timeStatsFetchedAt)).toBeUndefined();
  });

  it("runSingleStep marks job failed on GitHub rate limit", async () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    job.status = "fetching";

    const syncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    const sets = captureUpdates();

    fetchService.fetchTimeStatsEndpoint.mockRejectedValue(
      new GitHubRateLimitExceededError(60_000)
    );

    await expect(orchestrator.runSingleStep(userId)).rejects.toThrow(
      "GitHub rate limit exceeded"
    );

    const failedSyncState = JSON.parse(
      String(sets.at(-1)?.timeStatsSyncState)
    ) as typeof syncState;
    expect(failedSyncState.fetchJob?.status).toBe("failed");
  });

  it("parseSyncState maps legacy contributors endpoint to participation", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    delete job.currentPhase;
    job.currentEndpoint = "contributors" as never;
    delete job.repoStates[0].pendingPhases;
    job.repoStates[0].pendingEndpoints = ["contributors" as never];

    const syncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    const parsed = orchestrator.parseSyncState(JSON.stringify(syncState));

    expect(parsed?.fetchJob?.currentPhase).toBe("participation");
    expect(parsed?.fetchJob?.repoStates[0].pendingPhases).toEqual([
      "participation",
    ]);
  });

  it("parseSyncState marks job failed for unsupported endpoints", () => {
    const job = createInitialFetchJob({
      mode: "full",
      targetRepos: ["owner/repo1"],
    });
    delete job.currentPhase;
    job.currentEndpoint = "unknown_endpoint" as never;

    const syncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.1.0",
      fetchJob: job,
    };

    const parsed = orchestrator.parseSyncState(JSON.stringify(syncState));
    expect(parsed?.fetchJob?.status).toBe("failed");
  });

  it("incremental start does not clear existing time stats data", async () => {
    shouldUpdateTimeStats.mockReturnValue({
      mode: "incremental",
      reason: "new_repos",
      newRepos: ["owner/repo3"],
    });

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsData: JSON.stringify([
        {
          repository: "owner/repo1",
          punchCard: [[0, 0, 1]],
          commitActivity: [],
          codeFrequency: [],
        contributors: [],
        },
      ]),
    }));
    const sets = captureUpdates();

    await orchestrator.startOrContinueTimeStatsFetch(userId, { force: true });

    const cleared = sets.find(
      (payload) => payload.timeStatsData === JSON.stringify([])
    );
    expect(cleared).toBeUndefined();
  });
});
