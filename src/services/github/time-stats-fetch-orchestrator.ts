/**
 * Multi-step time stats fetch orchestration (Portrait-style unified POST).
 * Each HTTP request runs one repo fetch inside a single waitUntil window.
 */

import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { AnyKVNamespace } from "../cloudflare/kv-service";
import { githubExtendedDatas } from "../db/schema";
import type { ExtendedFetchService } from "./extended-fetch";
import { formatGitHubRateLimitError } from "./github-api-client";
import {
  DATABASE_CONFIG,
} from "@/shared/constants/github-extended-cache";
import type {
  TimeStatsData,
  TimeStatsFetchJob,
  TimeStatsFetchProgress,
  TimeStatsFetchResult,
  TimeStatsSyncState,
} from "../../shared/types";
import { normalizeTimeStatsData } from "../../shared/types";

const TIME_STATS_LOCK_KEY_PREFIX = "time_stats:fetching:";

export class TimeStatsFetchOrchestrator {
  constructor(
    private readonly db: DrizzleD1Database,
    private readonly kv: AnyKVNamespace | undefined,
    private readonly fetchService: ExtendedFetchService,
    private readonly deps: {
      shouldUpdateTimeStats: (
        syncState: TimeStatsSyncState | null,
        record: {
          commitsData: string | null;
          recentRepositoriesData: string | null;
          timeStatsData?: string | null;
        },
        force: boolean
      ) => {
        mode: "full" | "incremental" | "skipped";
        reason: string;
        newRepos?: string[];
      };
      extractTimeStatsRepositoryList: (record: {
        commitsData: string | null;
        recentRepositoriesData: string | null;
      }) => string[];
      mergeTimeStats: (
        existing: TimeStatsData[],
        incoming: TimeStatsData[]
      ) => TimeStatsData[];
      invalidateUserCaches: (userId: string) => Promise<void>;
      getExtendedDataFromDb: (
        userId: string
      ) => Promise<import("../../shared/types").GitHubExtendedData | null>;
      updateCacheAsync: (
        userId: string,
        data: import("../../shared/types").GitHubExtendedData
      ) => void;
    }
  ) {}

  async startOrContinueTimeStatsFetch(
    userId: string,
    options: { force?: boolean } = {},
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<TimeStatsFetchResult> {
    const { force = false } = options;

    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record || !record.recentRepositoriesData || !record.commitsData) {
      throw new TimeStatsFetchError(
        "Core extended data not found",
        "TIME_STATS_CORE_REQUIRED"
      );
    }

    let syncState = this.parseSyncState(record.timeStatsSyncState);
    syncState = await this.resolveStaleFetchJob(userId, syncState);

    const activeJob = syncState?.fetchJob;

    if (activeJob?.status === "fetching") {
      return this.buildResult(activeJob, "in_progress");
    }

    if (activeJob?.status === "ready_continue") {
      return this.continueJob(userId, record, syncState!, waitUntil);
    }

    if (activeJob?.status === "completed" && !force) {
      const decision = this.deps.shouldUpdateTimeStats(syncState, record, false);
      if (decision.mode === "skipped") {
        return {
          actionTaken: "already_done",
          timeStatsFetchStatus: "completed",
          skipped: true,
          skippedReason: decision.reason,
        };
      }
    }

    const decision = this.deps.shouldUpdateTimeStats(syncState, record, force);
    if (decision.mode === "skipped") {
      return {
        actionTaken: "skipped",
        timeStatsFetchStatus: activeJob?.status ?? "idle",
        skipped: true,
        skippedReason: decision.reason,
      };
    }

    const targetRepos =
      decision.mode === "incremental"
        ? decision.newRepos ?? []
        : this.deps.extractTimeStatsRepositoryList(record);

    if (targetRepos.length === 0) {
      return {
        actionTaken: "skipped",
        timeStatsFetchStatus: "idle",
        skipped: true,
        skippedReason: "no_target_repos",
      };
    }

    const now = Date.now();
    const fetchJob: TimeStatsFetchJob = {
      status: "fetching",
      mode: decision.mode,
      targetRepos,
      completedRepos: [],
      currentIndex: 0,
      startedAt: now,
      updatedAt: now,
      force,
    };

    const nextSyncState: TimeStatsSyncState = {
      lastSyncedAt: syncState?.lastSyncedAt ?? 0,
      syncedRepositories: syncState?.syncedRepositories ?? [],
      version: syncState?.version ?? "1.0.0",
      fetchJob,
    };

    await this.saveSyncState(userId, nextSyncState);

    const scheduled = await this.scheduleRepoStep(userId, waitUntil);
    if (!scheduled) {
      return this.buildResult(fetchJob, "in_progress");
    }

    return this.buildResult(fetchJob, "new");
  }

  private async continueJob(
    userId: string,
    _record: typeof githubExtendedDatas.$inferSelect,
    syncState: TimeStatsSyncState,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<TimeStatsFetchResult> {
    const job = syncState.fetchJob!;
    const now = Date.now();
    job.status = "fetching";
    job.updatedAt = now;
    await this.saveSyncState(userId, syncState);

    const scheduled = await this.scheduleRepoStep(userId, waitUntil);
    if (!scheduled) {
      return this.buildResult(job, "in_progress");
    }

    return this.buildResult(job, "continued");
  }

  private async scheduleRepoStep(
    userId: string,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<boolean> {
    const lockAcquired = await this.acquireLock(userId);
    if (!lockAcquired) {
      return false;
    }

    const run = async () => {
      try {
        await this.runSingleRepoStep(userId);
      } finally {
        await this.releaseLock(userId);
      }
    };

    if (waitUntil) {
      waitUntil(run());
    } else {
      run().catch((error) => {
        console.error(
          `[TimeStatsFetch] Background step failed for ${userId}:`,
          error
        );
      });
    }

    return true;
  }

  async runSingleRepoStep(userId: string): Promise<void> {
    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record) {
      throw new Error("Extended data record not found");
    }

    let syncState = this.parseSyncState(record.timeStatsSyncState);
    const job = syncState?.fetchJob;

    if (!job || job.status !== "fetching") {
      return;
    }

    const repoFullName = job.targetRepos[job.currentIndex];
    if (!repoFullName) {
      await this.markFetchJobFailed(
        userId,
        syncState!,
        "Invalid fetch job index"
      );
      return;
    }

    const startTime = Date.now();
    const timeoutMs = DATABASE_CONFIG.TIME_STATS_STEP_TIMEOUT_MS;
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(
          new Error(
            `Time stats step timeout after ${Date.now() - startTime}ms (limit: ${timeoutMs}ms)`
          )
        );
      }, timeoutMs);
    });

    try {
      const repoData = await Promise.race([
        this.fetchService.fetchTimeStatsForRepo(repoFullName),
        timeoutPromise,
      ]);

      await this.persistPartialTimeStats(userId, repoData, job);

      const nextIndex = job.currentIndex + 1;
      if (nextIndex >= job.targetRepos.length) {
        await this.finalizeTimeStatsJob(userId);
        return;
      }

      job.currentIndex = nextIndex;
      job.status = "ready_continue";
      job.updatedAt = Date.now();

      const updatedSyncState: TimeStatsSyncState = {
        lastSyncedAt: syncState!.lastSyncedAt,
        syncedRepositories: syncState!.syncedRepositories,
        version: syncState!.version,
        fetchJob: job,
      };

      await this.saveSyncState(userId, updatedSyncState);
    } catch (error) {
      const message = formatGitHubRateLimitError(error);
      await this.markFetchJobFailed(userId, syncState!, message);
      throw error;
    }
  }

  private async persistPartialTimeStats(
    userId: string,
    repoData: TimeStatsData,
    job: TimeStatsFetchJob
  ): Promise<void> {
    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record) {
      throw new Error("Extended data record not found");
    }

    let existingTimeStats: TimeStatsData[] = [];
    if (record.timeStatsData) {
      try {
        const parsed = JSON.parse(record.timeStatsData);
        if (Array.isArray(parsed)) {
          existingTimeStats = parsed.map((item) => normalizeTimeStatsData(item));
        }
      } catch {
        existingTimeStats = [];
      }
    }

    let merged: TimeStatsData[];
    if (job.mode === "full" && job.completedRepos.length === 0) {
      merged = this.deps.mergeTimeStats([], [repoData]);
    } else {
      merged = this.deps.mergeTimeStats(existingTimeStats, [repoData]);
    }

    job.completedRepos = [...job.completedRepos, repoData.repository];
    job.updatedAt = Date.now();

    const syncState = this.parseSyncState(record.timeStatsSyncState) ?? {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.0.0",
    };
    syncState.fetchJob = job;

    await this.db
      .update(githubExtendedDatas)
      .set({
        timeStatsData: JSON.stringify(merged),
        timeStatsCount: merged.length,
        timeStatsSyncState: JSON.stringify(syncState),
        updatedAt: Date.now(),
      })
      .where(eq(githubExtendedDatas.userId, userId));
  }

  private async finalizeTimeStatsJob(userId: string): Promise<void> {
    const record = await this.db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record) {
      throw new Error("Extended data record not found");
    }

    const syncState = this.parseSyncState(record.timeStatsSyncState);
    const job = syncState?.fetchJob;
    if (!job) {
      return;
    }

    let timeStatsData = parseStoredTimeStats(record.timeStatsData);

    if (job.mode === "full") {
      const targetSet = new Set(job.targetRepos);
      timeStatsData = timeStatsData.filter((item) =>
        targetSet.has(item.repository)
      );
    }

    const currentRepos = this.deps.extractTimeStatsRepositoryList(record);
    const completedJob: TimeStatsFetchJob = {
      ...job,
      status: "completed",
      updatedAt: Date.now(),
    };

    const finalSyncState: TimeStatsSyncState = {
      lastSyncedAt: Date.now(),
      syncedRepositories: currentRepos,
      version: syncState?.version ?? "1.0.0",
      fetchJob: completedJob,
    };

    await this.db
      .update(githubExtendedDatas)
      .set({
        timeStatsData: JSON.stringify(timeStatsData),
        timeStatsCount: timeStatsData.length,
        timeStatsFetchedAt: Date.now(),
        timeStatsSyncState: JSON.stringify(finalSyncState),
        updatedAt: Date.now(),
      })
      .where(eq(githubExtendedDatas.userId, userId));

    await this.deps.invalidateUserCaches(userId);

    const fullData = await this.deps.getExtendedDataFromDb(userId);
    if (fullData) {
      this.deps.updateCacheAsync(userId, fullData);
    }

    console.log(
      `✅ [TimeStatsFetch] Job completed for ${userId}, repos: ${timeStatsData.length}`
    );
  }

  private async markFetchJobFailed(
    userId: string,
    syncState: TimeStatsSyncState,
    errorMessage: string
  ): Promise<void> {
    const job = syncState.fetchJob;
    if (!job) {
      return;
    }

    job.status = "failed";
    job.errorMessage = errorMessage;
    job.updatedAt = Date.now();
    syncState.fetchJob = job;

    await this.db
      .update(githubExtendedDatas)
      .set({
        timeStatsSyncState: JSON.stringify(syncState),
        updatedAt: Date.now(),
      })
      .where(eq(githubExtendedDatas.userId, userId));

    console.error(
      `❌ [TimeStatsFetch] Job failed for ${userId}: ${errorMessage}`
    );
  }

  async resolveStaleFetchJob(
    userId: string,
    syncState: TimeStatsSyncState | null
  ): Promise<TimeStatsSyncState | null> {
    const job = syncState?.fetchJob;
    if (
      !job ||
      job.status !== "fetching" ||
      Date.now() - job.updatedAt <= DATABASE_CONFIG.TIME_STATS_FETCH_STALE_MS
    ) {
      return syncState;
    }

    await this.markFetchJobFailed(
      userId,
      syncState!,
      `Fetch job stale after ${DATABASE_CONFIG.TIME_STATS_FETCH_STALE_MS}ms`
    );

    return this.parseSyncState(
      (
        await this.db
          .select({ timeStatsSyncState: githubExtendedDatas.timeStatsSyncState })
          .from(githubExtendedDatas)
          .where(eq(githubExtendedDatas.userId, userId))
          .get()
      )?.timeStatsSyncState ?? null
    );
  }

  parseSyncState(raw: string | null): TimeStatsSyncState | null {
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as TimeStatsSyncState;
    } catch {
      return null;
    }
  }

  buildProgressFromJob(job: TimeStatsFetchJob | undefined): TimeStatsFetchProgress | undefined {
    if (!job) {
      return undefined;
    }
    return {
      current: job.completedRepos.length,
      total: job.targetRepos.length,
      currentRepo: job.targetRepos[job.currentIndex],
    };
  }

  buildFetchStatusFields(syncState: TimeStatsSyncState | null): {
    timeStatsFetchStatus?: TimeStatsFetchJob["status"];
    timeStatsFetchProgress?: TimeStatsFetchProgress;
    timeStatsActionRequired?: "continue";
  } {
    const job = syncState?.fetchJob;
    if (!job || job.status === "completed" || job.status === "failed") {
      return {};
    }

    return {
      timeStatsFetchStatus: job.status,
      timeStatsFetchProgress: this.buildProgressFromJob(job),
      timeStatsActionRequired:
        job.status === "ready_continue" ? "continue" : undefined,
    };
  }

  private buildResult(
    job: TimeStatsFetchJob,
    actionTaken: TimeStatsFetchResult["actionTaken"]
  ): TimeStatsFetchResult {
    return {
      actionTaken,
      timeStatsFetchStatus: job.status,
      progress: this.buildProgressFromJob(job),
      mode: job.mode,
    };
  }

  private async saveSyncState(
    userId: string,
    syncState: TimeStatsSyncState
  ): Promise<void> {
    await this.db
      .update(githubExtendedDatas)
      .set({
        timeStatsSyncState: JSON.stringify(syncState),
        updatedAt: Date.now(),
      })
      .where(eq(githubExtendedDatas.userId, userId));
  }

  private async acquireLock(userId: string): Promise<boolean> {
    if (!this.kv) {
      return true;
    }

    const lockKey = `${TIME_STATS_LOCK_KEY_PREFIX}${userId}`;
    const existing = await this.kv.get(lockKey);
    if (existing) {
      const lockAge = (Date.now() - parseInt(existing, 10)) / 1000;
      if (lockAge > DATABASE_CONFIG.TIME_STATS_LOCK_TTL_SECONDS) {
        await this.kv.delete(lockKey);
      } else {
        return false;
      }
    }

    await this.kv.put(lockKey, Date.now().toString(), {
      expirationTtl: DATABASE_CONFIG.TIME_STATS_LOCK_TTL_SECONDS,
    });
    return true;
  }

  private async releaseLock(userId: string): Promise<void> {
    if (!this.kv) {
      return;
    }
    await this.kv.delete(`${TIME_STATS_LOCK_KEY_PREFIX}${userId}`);
  }
}

function parseStoredTimeStats(raw: string | null): TimeStatsData[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map((item) => normalizeTimeStatsData(item));
  } catch {
    return [];
  }
}

export class TimeStatsFetchError extends Error {
  constructor(
    message: string,
    readonly code: "TIME_STATS_CORE_REQUIRED" | "TIME_STATS_TIMEOUT"
  ) {
    super(message);
    this.name = "TimeStatsFetchError";
  }
}
