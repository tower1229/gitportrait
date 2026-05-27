import { describe, it, expect, vi, beforeEach } from "vitest";
import { TimeStatsFetchOrchestrator } from "@/services/github/time-stats-fetch-orchestrator";
import { DATABASE_CONFIG } from "@/shared/constants/github-extended-cache";
import type { TimeStatsData, TimeStatsSyncState } from "@/shared/types";

const mockDb = {
  select: vi.fn(),
  update: vi.fn(),
};

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => mockDb),
}));

function createRepoData(name: string): TimeStatsData {
  return {
    repository: name,
    punchCard: [],
    commitActivity: [],
    contributors: [],
  };
}

function mockSelectChain(getImpl: () => Promise<unknown>) {
  mockDb.select.mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        get: vi.fn().mockImplementation(getImpl),
      }),
    }),
  });
}

function captureUpdates() {
  const sets: Record<string, unknown>[] = [];
  mockDb.update.mockReturnValue({
    set: vi.fn().mockImplementation((payload: Record<string, unknown>) => {
      sets.push(payload);
      return {
        where: vi.fn().mockResolvedValue(undefined),
      };
    }),
  });
  return sets;
}

describe("TimeStatsFetchOrchestrator", () => {
  let orchestrator: TimeStatsFetchOrchestrator;
  let fetchService: { fetchTimeStatsForRepo: ReturnType<typeof vi.fn> };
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
      fetchTimeStatsForRepo: vi.fn(),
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
      }
    );
  });

  it("starts a new job and schedules first repo fetch", async () => {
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
    expect(result.progress).toEqual({
      current: 0,
      total: 2,
      currentRepo: "owner/repo1",
    });
    expect(waitUntil).toHaveBeenCalled();
  });

  it("returns in_progress when job is fetching", async () => {
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "fetching",
        mode: "full",
        targetRepos: ["owner/repo1"],
        completedRepos: [],
        currentIndex: 0,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));

    const result = await orchestrator.startOrContinueTimeStatsFetch(userId, {});

    expect(result.actionTaken).toBe("in_progress");
  });

  it("returns continued when job is ready_continue", async () => {
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "ready_continue",
        mode: "full",
        targetRepos: ["owner/repo1", "owner/repo2"],
        completedRepos: ["owner/repo1"],
        currentIndex: 1,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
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

  it("returns already_done when completed job and data is fresh", async () => {
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: Date.now(),
      syncedRepositories: ["owner/repo1"],
      version: "1.0.0",
      fetchJob: {
        status: "completed",
        mode: "full",
        targetRepos: ["owner/repo1"],
        completedRepos: ["owner/repo1"],
        currentIndex: 1,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    };

    shouldUpdateTimeStats.mockReturnValue({
      mode: "skipped",
      reason: "recently_synced",
    });

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));

    const result = await orchestrator.startOrContinueTimeStatsFetch(userId, {});

    expect(result.actionTaken).toBe("already_done");
    expect(result.skipped).toBe(true);
    expect(result.timeStatsFetchStatus).toBe("completed");
  });

  it("buildFetchStatusFields exposes continue when ready_continue", () => {
    const fields = orchestrator.buildFetchStatusFields({
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "ready_continue",
        mode: "full",
        targetRepos: ["owner/repo1", "owner/repo2"],
        completedRepos: ["owner/repo1"],
        currentIndex: 1,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    });

    expect(fields.timeStatsActionRequired).toBe("continue");
    expect(fields.timeStatsFetchProgress).toEqual({
      current: 1,
      total: 2,
      currentRepo: "owner/repo2",
    });
  });

  it("runSingleRepoStep persists partial data and marks ready_continue", async () => {
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "fetching",
        mode: "full",
        targetRepos: ["owner/repo1", "owner/repo2"],
        completedRepos: [],
        currentIndex: 0,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    const sets = captureUpdates();

    fetchService.fetchTimeStatsForRepo.mockResolvedValue(
      createRepoData("owner/repo1")
    );

    await orchestrator.runSingleRepoStep(userId);

    expect(fetchService.fetchTimeStatsForRepo).toHaveBeenCalledWith("owner/repo1");
    expect(sets.length).toBeGreaterThan(0);

    const partialUpdate = sets.find((payload) => payload.timeStatsData);
    expect(partialUpdate).toBeDefined();
    expect(partialUpdate?.timeStatsCount).toBe(1);
    expect(partialUpdate).not.toHaveProperty("updateStatus");

    const syncStateUpdates = sets
      .filter((payload) => payload.timeStatsSyncState)
      .map((payload) =>
        JSON.parse(String(payload.timeStatsSyncState)) as TimeStatsSyncState
      );

    expect(syncStateUpdates.length).toBeGreaterThan(0);
    const readyState = syncStateUpdates.find(
      (state) => state.fetchJob?.status === "ready_continue"
    );
    expect(readyState?.fetchJob?.completedRepos).toEqual(["owner/repo1"]);
  });

  it("runSingleRepoStep finalizes when last repo completes", async () => {
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "fetching",
        mode: "full",
        targetRepos: ["owner/repo1"],
        completedRepos: [],
        currentIndex: 0,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    const sets = captureUpdates();

    fetchService.fetchTimeStatsForRepo.mockResolvedValue(
      createRepoData("owner/repo1")
    );

    await orchestrator.runSingleRepoStep(userId);

    const finalizeUpdate = sets.find((payload) => payload.timeStatsFetchedAt);
    expect(finalizeUpdate).toBeDefined();
    expect(finalizeUpdate).not.toHaveProperty("updateStatus");

    const finalSyncState = JSON.parse(
      String(finalizeUpdate?.timeStatsSyncState)
    ) as TimeStatsSyncState;
    expect(finalSyncState.fetchJob?.status).toBe("completed");
  });

  it("resolveStaleFetchJob marks stale fetching jobs as failed without touching core updateStatus", async () => {
    const staleUpdatedAt =
      Date.now() - DATABASE_CONFIG.TIME_STATS_FETCH_STALE_MS - 1000;
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "fetching",
        mode: "full",
        targetRepos: ["owner/repo1"],
        completedRepos: [],
        currentIndex: 0,
        startedAt: staleUpdatedAt,
        updatedAt: staleUpdatedAt,
      },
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

    expect(resolved?.fetchJob?.status).toBe("failed");
    expect(sets.every((payload) => payload.updateStatus === undefined)).toBe(
      true
    );
  });

  it("markFetchJobFailed via runSingleRepoStep error does not set core updateStatus failed", async () => {
    const syncState: TimeStatsSyncState = {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
      fetchJob: {
        status: "fetching",
        mode: "full",
        targetRepos: ["owner/repo1"],
        completedRepos: [],
        currentIndex: 0,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      },
    };

    mockSelectChain(async () => ({
      ...baseRecord,
      timeStatsSyncState: JSON.stringify(syncState),
    }));
    const sets = captureUpdates();

    fetchService.fetchTimeStatsForRepo.mockRejectedValue(
      new Error("GitHub stats unavailable")
    );

    await expect(orchestrator.runSingleRepoStep(userId)).rejects.toThrow(
      "GitHub stats unavailable"
    );

    const failedUpdates = sets.filter((payload) => payload.timeStatsSyncState);
    expect(failedUpdates.length).toBeGreaterThan(0);
    expect(
      failedUpdates.every((payload) => payload.updateStatus === undefined)
    ).toBe(true);

    const failedSyncState = JSON.parse(
      String(failedUpdates.at(-1)?.timeStatsSyncState)
    ) as TimeStatsSyncState;
    expect(failedSyncState.fetchJob?.status).toBe("failed");
  });
});
