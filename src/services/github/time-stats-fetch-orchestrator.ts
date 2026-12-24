/**
 * Multi-step time stats fetch orchestration (Portrait-style unified POST).
 * Each HTTP request runs one phase inside a single waitUntil window.
 */

import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { AnyKVNamespace } from "../cloudflare/kv-service";
import { githubExtendedDatas } from "../db/schema";
import type { ExtendedFetchService } from "./extended-fetch";
import { formatGitHubRateLimitError } from "./github-api-client";
import {
  DATABASE_CONFIG,
  TIME_STATS_ORCHESTRATOR_CONFIG,
} from "@/shared/constants/github-extended-cache";
import type {
  CommitDetailData,
  TimeStatsData,
  TimeStatsFetchJob,
  TimeStatsFetchProgress,
  TimeStatsFetchResult,
  TimeStatsSyncState,
} from "../../shared/types";
import { normalizeTimeStatsData } from "../../shared/types";
import {
  advanceJobAfterStep,
  buildActivityStepResult,
  buildProgressFromJob,
  createInitialFetchJob,
  createInitialResumeFetchJob,
  areAllJobTargetReposReady,
  createRetryPartialFetchJob,
  isTimeStatsStepBudgetExhausted,
  isV11FetchJob,
  skipCurrentRepoIfStoredReady,
  listUnstartedTargetRepos,
  mergeActivityPhaseIntoRepoData,
  mergeParticipationPhaseIntoRepoData,
  mergeStatsPhaseIntoRepoData,
  normalizeTimeStatsFetchJob,
  resolveTimeStatsAggregateState,
  type TimeStatsStepResult,
} from "./time-stats-job-utils";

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
      resolveGitHubUsername: (userId: string) => Promise<string>;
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

    if (
      activeJob &&
      isV11FetchJob(activeJob) &&
      (activeJob.status === "fetching" || activeJob.status === "ready_continue")
    ) {
      const storedTimeStats = parseStoredTimeStats(record.timeStatsData);
      const commits = parseCommitsData(record.commitsData);
      if (areAllJobTargetReposReady(activeJob.targetRepos, storedTimeStats)) {
        await this.finalizeTimeStatsJob(userId);
        const refreshed = await this.db
          .select()
          .from(githubExtendedDatas)
          .where(eq(githubExtendedDatas.userId, userId))
          .get();
        const completedJob = this.parseSyncState(
          refreshed?.timeStatsSyncState ?? null
        )?.fetchJob;
        if (completedJob) {
          return this.buildResult(completedJob, "already_done");
        }
      }

      if (isTimeStatsStepBudgetExhausted(activeJob)) {
        await this.finalizeTimeStatsJob(userId);
        const refreshed = await this.db
          .select()
          .from(githubExtendedDatas)
          .where(eq(githubExtendedDatas.userId, userId))
          .get();
        const completedJob = this.parseSyncState(
          refreshed?.timeStatsSyncState ?? null
        )?.fetchJob;
        if (completedJob) {
          return this.buildResult(completedJob, "already_done");
        }
      }
    }

    if (activeJob?.status === "fetching") {
      const fetchingAgeMs = Date.now() - activeJob.updatedAt;
      if (fetchingAgeMs > DATABASE_CONFIG.TIME_STATS_FETCH_STALE_MS) {
        activeJob.status = "ready_continue";
        activeJob.updatedAt = Date.now();
        syncState!.fetchJob = activeJob;
        await this.saveSyncState(userId, syncState!);
        return this.continueJob(userId, syncState!, waitUntil);
      }
      return this.buildResult(activeJob, "in_progress");
    }

    if (activeJob?.status === "failed" && isV11FetchJob(activeJob)) {
      activeJob.status = "ready_continue";
      activeJob.updatedAt = Date.now();
      delete activeJob.errorMessage;
      syncState!.fetchJob = activeJob;
      await this.saveSyncState(userId, syncState!);
      return this.continueJob(userId, syncState!, waitUntil);
    }

    if (activeJob?.status === "ready_continue") {
      if (!isV11FetchJob(activeJob)) {
        await this.markFetchJobFailed(
          userId,
          syncState!,
          "Legacy fetch job format; please retry with force"
        );
        return {
          actionTaken: "skipped",
          timeStatsFetchStatus: "failed",
          skipped: true,
          skippedReason: "legacy_job_format",
        };
      }
      return this.continueJob(userId, syncState!, waitUntil);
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

    const fetchJob = createInitialFetchJob({
      mode: decision.mode,
      targetRepos,
      force,
    });

    const nextSyncState: TimeStatsSyncState = {
      lastSyncedAt: syncState?.lastSyncedAt ?? 0,
      syncedRepositories: syncState?.syncedRepositories ?? [],
      version: "1.2.0",
      fetchJob,
    };

    await this.saveSyncState(userId, nextSyncState);

    if (decision.mode === "full") {
      await this.db
        .update(githubExtendedDatas)
        .set({
          timeStatsData: JSON.stringify([]),
          timeStatsCount: 0,
          updatedAt: Date.now(),
        })
        .where(eq(githubExtendedDatas.userId, userId));
    }

    const scheduled = await this.scheduleStep(userId, waitUntil);
    if (!scheduled) {
      fetchJob.status = "ready_continue";
      fetchJob.updatedAt = Date.now();
      nextSyncState.fetchJob = fetchJob;
      await this.saveSyncState(userId, nextSyncState);
      return this.buildResult(fetchJob, "in_progress");
    }

    return this.buildResult(fetchJob, "new");
  }

  private async continueJob(
    userId: string,
    syncState: TimeStatsSyncState,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<TimeStatsFetchResult> {
    const job = syncState.fetchJob!;

    const scheduled = await this.scheduleStep(userId, waitUntil);
    if (!scheduled) {
      job.status = "ready_continue";
      job.updatedAt = Date.now();
      syncState.fetchJob = job;
      await this.saveSyncState(userId, syncState);
      return this.buildResult(job, "in_progress");
    }

    return this.buildResult(job, "continued");
  }

  private async scheduleStep(
    userId: string,
    waitUntil?: (promise: Promise<void>) => void
  ): Promise<boolean> {
    const lockAcquired = await this.acquireLock(userId);
    if (!lockAcquired) {
      return false;
    }

    const run = async () => {
      try {
        await this.runBurstSteps(userId);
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

  /** @deprecated Use runSingleStep */
  async runSingleRepoStep(userId: string): Promise<void> {
    return this.runSingleStep(userId);
  }

  private async runBurstSteps(userId: string): Promise<void> {
    const maxBurst = TIME_STATS_ORCHESTRATOR_CONFIG.STEPS_PER_REQUEST_BURST;

    for (let i = 0; i < maxBurst; i++) {
      const record = await this.db
        .select()
        .from(githubExtendedDatas)
        .where(eq(githubExtendedDatas.userId, userId))
        .get();

      if (!record) {
        return;
      }

      let syncState = this.parseSyncState(record.timeStatsSyncState);
      const job = syncState?.fetchJob;

      if (!job || !isV11FetchJob(job)) {
        return;
      }

      if (job.status === "completed" || job.status === "failed") {
        return;
      }

      if (job.status === "ready_continue") {
        job.status = "fetching";
        job.updatedAt = Date.now();
        syncState!.fetchJob = job;
        await this.saveSyncState(userId, syncState!);
      } else if (job.status !== "fetching") {
        return;
      }

      const stepsBefore = job.totalStepsCompleted;

      try {
        await this.runSingleStep(userId);
      } catch (error) {
        console.error(
          `[TimeStatsFetch] Burst step failed for ${userId}:`,
          error
        );
        return;
      }

      const afterRecord = await this.db
        .select()
        .from(githubExtendedDatas)
        .where(eq(githubExtendedDatas.userId, userId))
        .get();
      const afterJob = this.parseSyncState(afterRecord?.timeStatsSyncState ?? null)
        ?.fetchJob;

      if (
        afterJob &&
        afterJob.status === "fetching" &&
        afterJob.totalStepsCompleted === stepsBefore
      ) {
        return;
      }
    }
  }

  async runSingleStep(userId: string): Promise<void> {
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

    if (!job || job.status !== "fetching" || !isV11FetchJob(job)) {
      return;
    }

    const repoState = job.repoStates[job.currentRepoIndex];
    if (!repoState) {
      await this.markFetchJobFailed(userId, syncState!, "Invalid repo index");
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
      const existingTimeStats = parseStoredTimeStats(record.timeStatsData);
      const commits = parseCommitsData(record.commitsData);
      const existingRepo = existingTimeStats.find(
        (item) => item.repository === repoState.repository
      );

      const skipAdvance = skipCurrentRepoIfStoredReady(
        job,
        existingRepo,
        commits
      );
      if (skipAdvance) {
        if (skipAdvance.action === "ready_continue") {
          syncState!.fetchJob = job;
          await this.saveSyncState(userId, syncState!);
          return;
        }
        if (skipAdvance.action === "finalize") {
          await this.handlePhaseCheck(userId, syncState!, job);
          return;
        }
        await this.handlePhaseCheck(userId, syncState!, job);
        return;
      }

      const stepResult = await Promise.race([
        this.executePhaseStep(userId, job, repoState.repository, repoState),
        timeoutPromise,
      ]);

      const mergedRepo = this.mergeStepResult(
        existingRepo,
        repoState.repository,
        stepResult
      );
      await this.persistMergedRepo(userId, mergedRepo, job);

      const mergedTimeStats = this.deps.mergeTimeStats(existingTimeStats, [
        mergedRepo,
      ]);
      if (areAllJobTargetReposReady(job.targetRepos, mergedTimeStats)) {
        await this.finalizeTimeStatsJob(userId);
        return;
      }

      const advance = advanceJobAfterStep(job, stepResult);

      if (advance.action === "ready_continue") {
        syncState!.fetchJob = job;
        await this.saveSyncState(userId, syncState!);
        return;
      }

      if (advance.action === "finalize") {
        await this.handlePhaseCheck(userId, syncState!, job);
        return;
      }

      await this.handlePhaseCheck(userId, syncState!, job);
    } catch (error) {
      const message = formatGitHubRateLimitError(error);
      await this.markFetchJobFailed(userId, syncState!, message);
      throw error;
    }
  }

  private mergeStepResult(
    existingRepo: TimeStatsData | undefined,
    repository: string,
    stepResult: TimeStatsStepResult
  ): TimeStatsData {
    if ("phase" in stepResult) {
      if (stepResult.phase === "activity_commits") {
        return mergeActivityPhaseIntoRepoData(
          existingRepo,
          repository,
          stepResult
        );
      }
      if (stepResult.phase === "participation") {
        return mergeParticipationPhaseIntoRepoData(
          existingRepo,
          repository,
          stepResult
        );
      }
    }

    return mergeStatsPhaseIntoRepoData(existingRepo, repository, stepResult);
  }

  private async executePhaseStep(
    userId: string,
    job: TimeStatsFetchJob,
    repository: string,
    repoState: import("../../shared/types").TimeStatsRepoFetchState
  ) {
    const phase = job.currentPhase;

    switch (phase) {
      case "punch_card":
        return this.fetchService.fetchTimeStatsEndpoint(repository, "punch_card", {
          maxPollAttempts:
            TIME_STATS_ORCHESTRATOR_CONFIG.PUNCH_CARD_MAX_POLL_ATTEMPTS,
          pollDelayMs: TIME_STATS_ORCHESTRATOR_CONFIG.PUNCH_CARD_POLL_DELAY_MS,
        });
      case "participation": {
        try {
          const fetchResult =
            await this.fetchService.fetchParticipation(repository);
          switch (fetchResult.outcome) {
            case "ready":
              return {
                phase: "participation" as const,
                participation: fetchResult.participation,
                outcome: "ready" as const,
              };
            case "pending":
              return {
                phase: "participation" as const,
                outcome: "pending" as const,
                httpStatus: fetchResult.httpStatus,
              };
            case "unavailable":
            case "invalid":
              return {
                phase: "participation" as const,
                outcome: "error" as const,
                errorMessage: fetchResult.message,
              };
          }
        } catch (error) {
          return {
            phase: "participation" as const,
            outcome: "error" as const,
            errorMessage:
              error instanceof Error ? error.message : "participation fetch failed",
          };
        }
      }
      case "activity_commits": {
        const username = await this.deps.resolveGitHubUsername(userId);
        const startPage = repoState.activityCommitsPage ?? 1;
        const fetchResult = await this.fetchService.fetchRepoActivityCommits(
          repository,
          username,
          { startPage }
        );

        const buffer = [
          ...(repoState.activityCommitsBuffer ?? []),
          ...fetchResult.commits,
        ];
        repoState.activityCommitsBuffer = buffer;
        repoState.activityCommitsPage = startPage + fetchResult.pagesFetched;

        return buildActivityStepResult(buffer, {
          hasMorePages: fetchResult.hasMorePages,
          truncated: fetchResult.truncated,
        });
      }
      default:
        throw new Error(`Unknown time stats phase: ${phase}`);
    }
  }

  private async handlePhaseCheck(
    userId: string,
    syncState: TimeStatsSyncState,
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

    const storedTimeStats = parseStoredTimeStats(record.timeStatsData);
    const commits = parseCommitsData(record.commitsData);

    if (areAllJobTargetReposReady(job.targetRepos, storedTimeStats)) {
      await this.finalizeTimeStatsJob(userId);
      return;
    }

    if (isTimeStatsStepBudgetExhausted(job)) {
      await this.finalizeTimeStatsJob(userId);
      return;
    }

    const unstartedRepos = listUnstartedTargetRepos(
      job.targetRepos,
      storedTimeStats
    );
    if (unstartedRepos.length > 0) {
      const resumeJob = createInitialResumeFetchJob(job, unstartedRepos);
      if (resumeJob) {
        syncState.fetchJob = resumeJob;
        await this.saveSyncState(userId, syncState);
        return;
      }
    }

    const retryJob = createRetryPartialFetchJob(job, storedTimeStats, commits);
    if (retryJob) {
      syncState.fetchJob = retryJob;
      await this.saveSyncState(userId, syncState);
      return;
    }

    if (job.totalStepsCompleted >= job.maxTotalSteps) {
      await this.finalizeTimeStatsJob(userId);
      return;
    }

    await this.finalizeTimeStatsJob(userId);
  }

  private async persistMergedRepo(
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

    const existingTimeStats = parseStoredTimeStats(record.timeStatsData);
    const merged = this.deps.mergeTimeStats(existingTimeStats, [repoData]);

    const syncState = this.parseSyncState(record.timeStatsSyncState) ?? {
      lastSyncedAt: 0,
      syncedRepositories: [],
      version: "1.2.0",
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

    timeStatsData = timeStatsData.map((row) => normalizeTimeStatsData(row));

    const currentRepos = this.deps.extractTimeStatsRepositoryList(record);
    const aggregateReady = areAllJobTargetReposReady(
      job.targetRepos,
      timeStatsData
    );
    const completedJob: TimeStatsFetchJob = {
      ...job,
      status: "completed",
      updatedAt: Date.now(),
    };

    const finalSyncState: TimeStatsSyncState = {
      lastSyncedAt: Date.now(),
      syncedRepositories: currentRepos,
      version: "1.2.0",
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
      `✅ [TimeStatsFetch] Job completed for ${userId}, repos: ${timeStatsData.length}, aggregate: ${aggregateReady ? "ready" : "partial"}`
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

    job.status = "ready_continue";
    job.updatedAt = Date.now();
    delete job.errorMessage;
    syncState!.fetchJob = job;
    await this.saveSyncState(userId, syncState!);

    return syncState;
  }

  parseSyncState(raw: string | null): TimeStatsSyncState | null {
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as TimeStatsSyncState;
      if (!parsed?.fetchJob) {
        return parsed;
      }

      const normalizedJob = normalizeTimeStatsFetchJob(parsed.fetchJob);
      if (!normalizedJob) {
        parsed.fetchJob = {
          ...parsed.fetchJob,
          status: "failed",
          updatedAt: Date.now(),
          errorMessage: "Unsupported job version; retry with force",
        };
        return parsed;
      }

      parsed.fetchJob = normalizedJob;
      parsed.version = "1.2.0";
      return parsed;
    } catch {
      return null;
    }
  }

  buildProgressFromJob(
    job: TimeStatsFetchJob | undefined
  ): TimeStatsFetchProgress | undefined {
    return buildProgressFromJob(job);
  }

  buildFetchStatusFields(syncState: TimeStatsSyncState | null): {
    timeStatsFetchStatus?: TimeStatsFetchJob["status"];
    timeStatsFetchProgress?: TimeStatsFetchProgress;
    timeStatsActionRequired?: "continue";
  } {
    const job = syncState?.fetchJob;
    if (!job || job.status === "completed") {
      return {};
    }

    if (job.status === "failed") {
      return {
        timeStatsFetchStatus: "failed",
        timeStatsFetchProgress: this.buildProgressFromJob(job),
      };
    }

    return {
      timeStatsFetchStatus: job.status,
      timeStatsFetchProgress: this.buildProgressFromJob(job),
      timeStatsActionRequired:
        job.status === "ready_continue" || job.status === "fetching"
          ? "continue"
          : undefined,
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

function parseCommitsData(raw: string | null): CommitDetailData[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CommitDetailData[]) : [];
  } catch {
    return [];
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

export {
  advanceJobAfterStep,
  createInitialFetchJob,
  createInitialResumeFetchJob,
  createRetryPartialFetchJob,
  listUnstartedTargetRepos,
  normalizeTimeStatsFetchJob,
  mergeStatsPhaseIntoRepoData,
  mergeEndpointIntoRepoData,
  resolveTimeStatsAggregateState,
} from "./time-stats-job-utils";
