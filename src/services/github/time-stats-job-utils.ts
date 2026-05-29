import {
  TIME_STATS_ACTIVITY_COMMITS_CONFIG,
  TIME_STATS_ORCHESTRATOR_CONFIG,
  computeTimeStatsMaxTotalSteps,
} from "@/shared/constants/github-extended-cache";
import type {
  CommitActivityWeek,
  ContributorStats,
  RawTimeStatsData,
  TimeStatsData,
  TimeStatsEndpoint,
  TimeStatsFetchJob,
  TimeStatsFetchProgress,
  TimeStatsPhase,
  TimeStatsRepoFetchState,
  TimeStatsStatsEndpoint,
} from "../../shared/types";
import { normalizeTimeStatsData } from "../../shared/types";
import {
  buildCommitActivityFromCommits,
  repoHasCommitActivityFromWeeks,
} from "./commit-activity-aggregator";
import {
  derivePendingPhases,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
  TIME_STATS_PHASE_ORDER,
} from "./time-stats-quality";

export type TimeStatsEndpointFetchOutcome = "ready" | "pending" | "error";

export interface TimeStatsEndpointFetchResult {
  endpoint: TimeStatsStatsEndpoint;
  payload: Partial<
    Pick<
      RawTimeStatsData,
      "punchCard" | "commitActivity" | "codeFrequency" | "contributors"
    >
  >;
  outcome: TimeStatsEndpointFetchOutcome;
  httpStatus?: number;
  errorMessage?: string;
}

export interface TimeStatsActivityStepResult {
  phase: "activity_commits";
  commitActivity: CommitActivityWeek[];
  hasMorePages: boolean;
  truncated: boolean;
  outcome: "ready" | "error";
  errorMessage?: string;
}

export interface TimeStatsParticipationStepResult {
  phase: "participation";
  participation?: { owner: number[]; all: number[] };
  outcome: "ready" | "error";
  errorMessage?: string;
}

export type TimeStatsStepResult =
  | TimeStatsEndpointFetchResult
  | TimeStatsActivityStepResult
  | TimeStatsParticipationStepResult;

export function isV11FetchJob(
  job: TimeStatsFetchJob | undefined
): job is TimeStatsFetchJob {
  return Boolean(job?.repoStates?.length && job.currentPhase);
}

export function createInitialFetchJob(input: {
  mode: "full" | "incremental";
  targetRepos: string[];
  force?: boolean;
}): TimeStatsFetchJob {
  const now = Date.now();
  const targetRepos = input.targetRepos;

  return {
    status: "fetching",
    mode: input.mode,
    targetRepos,
    force: input.force,
    phase: "initial",
    repoStates: targetRepos.map((repository) => ({
      repository,
      pendingPhases: [...TIME_STATS_ORCHESTRATOR_CONFIG.PHASE_ORDER],
      stepCounts: {},
      activityCommitsPage: 1,
    })),
    currentRepoIndex: 0,
    currentPhase: TIME_STATS_ORCHESTRATOR_CONFIG.PHASE_ORDER[0],
    totalStepsCompleted: 0,
    maxTotalSteps: computeTimeStatsMaxTotalSteps(targetRepos.length),
    maxStepsPerPhase: TIME_STATS_ORCHESTRATOR_CONFIG.MAX_STEPS_PER_PHASE,
    startedAt: now,
    updatedAt: now,
  };
}

export function createRetryPartialFetchJob(
  job: TimeStatsFetchJob,
  storedTimeStats: TimeStatsData[]
): TimeStatsFetchJob | null {
  const storedByRepo = new Map(storedTimeStats.map((item) => [item.repository, item]));
  const repoStates: TimeStatsRepoFetchState[] = [];

  for (const repository of job.targetRepos) {
    const stored = storedByRepo.get(repository);
    if (!stored) {
      continue;
    }

    const pendingPhases = derivePendingPhases(stored);
    if (pendingPhases.length === 0) {
      continue;
    }

    repoStates.push({
      repository,
      pendingPhases,
      stepCounts: {},
      activityCommitsPage: 1,
    });
  }

  if (repoStates.length === 0) {
    return null;
  }

  return {
    ...job,
    status: "ready_continue",
    phase: "retry_partial",
    repoStates,
    currentRepoIndex: 0,
    currentPhase: repoStates[0].pendingPhases[0],
    totalStepsCompleted: 0,
    maxTotalSteps: computeTimeStatsMaxTotalSteps(repoStates.length),
    updatedAt: Date.now(),
  };
}

export function createInitialResumeFetchJob(
  job: TimeStatsFetchJob,
  unstartedRepos: string[]
): TimeStatsFetchJob {
  return {
    ...job,
    status: "ready_continue",
    phase: "initial",
    repoStates: unstartedRepos.map((repository) => ({
      repository,
      pendingPhases: [...TIME_STATS_PHASE_ORDER],
      stepCounts: {},
      activityCommitsPage: 1,
    })),
    currentRepoIndex: 0,
    currentPhase: TIME_STATS_PHASE_ORDER[0],
    totalStepsCompleted: 0,
    maxTotalSteps: computeTimeStatsMaxTotalSteps(unstartedRepos.length),
    updatedAt: Date.now(),
  };
}

export function listUnstartedTargetRepos(
  targetRepos: string[],
  storedTimeStats: TimeStatsData[]
): string[] {
  const storedRepos = new Set(storedTimeStats.map((item) => item.repository));
  return targetRepos.filter((repository) => !storedRepos.has(repository));
}

export function mergeStatsPhaseIntoRepoData(
  existing: TimeStatsData | undefined,
  repository: string,
  result: TimeStatsEndpointFetchResult
): TimeStatsData {
  const mergedRaw = {
    repository,
    punchCard: existing?.punchCard ?? [],
    commitActivity: existing?.commitActivity ?? [],
    codeFrequency: existing?.codeFrequency ?? [],
    contributors: existing?.contributors ?? [],
    participation: existing?.participation,
  };

  if (result.outcome === "ready") {
    const { punchCard, commitActivity, codeFrequency, contributors } =
      result.payload;
    if (punchCard) {
      mergedRaw.punchCard = punchCard;
    }
    if (Array.isArray(commitActivity)) {
      mergedRaw.commitActivity = commitActivity;
    }
    if (Array.isArray(codeFrequency)) {
      mergedRaw.codeFrequency = codeFrequency;
    }
    if (Array.isArray(contributors)) {
      mergedRaw.contributors = contributors;
    }
  }

  const normalized = normalizeTimeStatsData(mergedRaw);
  const fetchStatus = inferTimeStatsFetchStatus(normalized);

  let fetchError: string | undefined;
  if (result.outcome === "pending") {
    fetchError = `GitHub stats still computing (202): ${result.endpoint}`;
  } else if (result.outcome === "error") {
    fetchError = result.errorMessage ?? `Failed to fetch ${result.endpoint}`;
  }

  return {
    ...normalized,
    fetchStatus,
    fetchError,
    fetchedAt: Date.now(),
  };
}

export function mergeActivityPhaseIntoRepoData(
  existing: TimeStatsData | undefined,
  repository: string,
  result: TimeStatsActivityStepResult
): TimeStatsData {
  const mergedRaw = {
    repository,
    punchCard: existing?.punchCard ?? [],
    commitActivity: result.commitActivity,
    codeFrequency: existing?.codeFrequency ?? [],
    contributors: existing?.contributors ?? [],
    participation: existing?.participation,
  };

  const normalized = normalizeTimeStatsData(mergedRaw);
  const fetchStatus = inferTimeStatsFetchStatus(normalized);

  let fetchError: string | undefined;
  if (result.outcome === "error") {
    fetchError = result.errorMessage ?? "Failed to fetch activity commits";
  } else if (
    result.truncated ||
    !repoHasCommitActivityFromWeeks(result.commitActivity)
  ) {
    fetchError = result.truncated
      ? "Activity commits truncated at page limit"
      : "No commit activity in lookback window";
  }

  return {
    ...normalized,
    fetchStatus,
    fetchError,
    fetchedAt: Date.now(),
  };
}

export function mergeParticipationPhaseIntoRepoData(
  existing: TimeStatsData | undefined,
  repository: string,
  result: TimeStatsParticipationStepResult
): TimeStatsData {
  const base = existing ?? {
    repository,
    punchCard: [],
    commitActivity: [],
    codeFrequency: [],
    contributors: [] as ContributorStats[],
  };

  const mergedRaw = {
    repository,
    punchCard: base.punchCard,
    commitActivity: base.commitActivity,
    codeFrequency: base.codeFrequency,
    contributors: base.contributors,
    participation: result.participation ?? base.participation,
    fetchStatus: base.fetchStatus,
    fetchError: base.fetchError,
    fetchedAt: Date.now(),
  };

  if (result.outcome === "error") {
    mergedRaw.fetchError =
      result.errorMessage ?? "Failed to fetch participation";
  }

  return normalizeTimeStatsData(mergedRaw);
}

/** @deprecated Use mergeStatsPhaseIntoRepoData */
export function mergeEndpointIntoRepoData(
  existing: TimeStatsData | undefined,
  repository: string,
  result: TimeStatsEndpointFetchResult & { endpoint: TimeStatsEndpoint }
): TimeStatsData {
  return mergeStatsPhaseIntoRepoData(existing, repository, {
    ...result,
    endpoint: result.endpoint as TimeStatsStatsEndpoint,
  });
}

export type StepAdvanceResult =
  | { action: "ready_continue" }
  | { action: "phase_check" }
  | { action: "finalize"; reason: "max_steps" };

export function resolveTimeStatsAggregateState(
  timeStats: TimeStatsData[]
): "ready" | "partial" | "none" {
  if (!timeStats.length) {
    return "none";
  }

  return isTimeStatsAggregateValid(timeStats) ? "ready" : "partial";
}

export function advanceJobAfterStep(
  job: TimeStatsFetchJob,
  result: TimeStatsStepResult
): StepAdvanceResult {
  job.totalStepsCompleted += 1;
  job.updatedAt = Date.now();

  if (job.totalStepsCompleted >= job.maxTotalSteps) {
    return { action: "finalize", reason: "max_steps" };
  }

  const repoState = job.repoStates[job.currentRepoIndex];
  if (!repoState) {
    return { action: "phase_check" };
  }

  const phase = job.currentPhase;

  if ("phase" in result && result.phase === "activity_commits") {
    const activityResult = result;

    if (activityResult.hasMorePages && activityResult.outcome === "ready") {
      job.status = "ready_continue";
      return { action: "ready_continue" };
    }

    if (activityResult.outcome === "error") {
      const nextCount = (repoState.stepCounts.activity_commits ?? 0) + 1;
      repoState.stepCounts.activity_commits = nextCount;
      if (nextCount < job.maxStepsPerPhase) {
        repoState.activityCommitsPage = repoState.activityCommitsPage ?? 1;
        job.status = "ready_continue";
        return { action: "ready_continue" };
      }
    }

    repoState.pendingPhases = repoState.pendingPhases.filter(
      (p) => p !== "activity_commits"
    );
    repoState.stepCounts.activity_commits = 0;
    delete repoState.activityCommitsBuffer;
    repoState.activityCommitsPage = 1;
  } else if ("phase" in result && result.phase === "participation") {
    if (result.outcome === "ready") {
      repoState.pendingPhases = repoState.pendingPhases.filter(
        (p) => p !== "participation"
      );
    } else {
      const nextCount = (repoState.stepCounts.participation ?? 0) + 1;
      repoState.stepCounts.participation = nextCount;
      if (nextCount < job.maxStepsPerPhase) {
        job.status = "ready_continue";
        return { action: "ready_continue" };
      }
      repoState.pendingPhases = repoState.pendingPhases.filter(
        (p) => p !== "participation"
      );
    }
  } else if ("endpoint" in result) {
    const statsResult = result;
    if (statsResult.outcome === "ready") {
      repoState.pendingPhases = repoState.pendingPhases.filter(
        (p) => p !== phase
      );
      repoState.stepCounts[phase] = 0;
    } else if (statsResult.outcome === "pending") {
      const nextCount = (repoState.stepCounts[phase] ?? 0) + 1;
      repoState.stepCounts[phase] = nextCount;

      if (nextCount < job.maxStepsPerPhase) {
        job.status = "ready_continue";
        return { action: "ready_continue" };
      }

      job.status = "ready_continue";
      return { action: "phase_check" };
    } else {
      repoState.pendingPhases = repoState.pendingPhases.filter(
        (p) => p !== phase
      );
    }
  }

  const nextPhase = getNextPhaseForRepo(repoState, phase);
  if (nextPhase) {
    job.currentPhase = nextPhase;
    job.status = "ready_continue";
    return { action: "ready_continue" };
  }

  return moveToNextRepo(job);
}

function getNextPhaseForRepo(
  repoState: TimeStatsRepoFetchState,
  currentPhase: TimeStatsPhase
): TimeStatsPhase | undefined {
  const orderedPending = TIME_STATS_PHASE_ORDER.filter((p) =>
    repoState.pendingPhases.includes(p)
  );

  if (orderedPending.length === 0) {
    return undefined;
  }

  const currentIndex = orderedPending.indexOf(currentPhase);
  if (currentIndex === -1) {
    return orderedPending[0];
  }

  return orderedPending[currentIndex + 1];
}

function moveToNextRepo(job: TimeStatsFetchJob): StepAdvanceResult {
  job.currentRepoIndex += 1;

  while (job.currentRepoIndex < job.repoStates.length) {
    const nextRepo = job.repoStates[job.currentRepoIndex];
    const nextPhase = getNextPhaseForRepo(nextRepo, job.currentPhase);

    if (nextPhase) {
      job.currentPhase = nextPhase;
      job.status = "ready_continue";
      return { action: "ready_continue" };
    }

    job.currentRepoIndex += 1;
  }

  return { action: "phase_check" };
}

export function buildProgressFromJob(
  job: TimeStatsFetchJob | undefined
): TimeStatsFetchProgress | undefined {
  if (!job || !isV11FetchJob(job)) {
    return undefined;
  }

  const currentRepo = job.repoStates[job.currentRepoIndex]?.repository;

  return {
    current: job.totalStepsCompleted,
    total: job.maxTotalSteps,
    currentRepo,
    currentPhase: job.currentPhase,
    currentEndpoint: job.currentPhase as TimeStatsEndpoint,
    phase: job.phase,
  };
}

export function buildActivityStepResult(
  commits: import("../../shared/types").CommitDetailData[],
  options: { hasMorePages: boolean; truncated: boolean; errorMessage?: string }
): TimeStatsActivityStepResult {
  const commitActivity = buildCommitActivityFromCommits(commits);
  return {
    phase: "activity_commits",
    commitActivity,
    hasMorePages: options.hasMorePages,
    truncated: options.truncated,
    outcome: options.errorMessage ? "error" : "ready",
    errorMessage: options.errorMessage,
  };
}

export function isJobAggregateReady(storedTimeStats: TimeStatsData[]): boolean {
  return isTimeStatsAggregateValid(storedTimeStats);
}

const LEGACY_ENDPOINT_TO_PHASE: Record<string, TimeStatsPhase> = {
  contributors: "participation",
  commit_activity: "activity_commits",
  code_frequency: "participation",
};

export function normalizeTimeStatsPhase(
  phase: string | undefined
): TimeStatsPhase | null {
  if (!phase) {
    return null;
  }

  const legacy = LEGACY_ENDPOINT_TO_PHASE[phase];
  if (legacy) {
    return legacy;
  }

  if (TIME_STATS_PHASE_ORDER.includes(phase as TimeStatsPhase)) {
    return phase as TimeStatsPhase;
  }

  return null;
}

/** @deprecated Use normalizeTimeStatsPhase */
export function normalizeTimeStatsEndpoint(
  endpoint: string | undefined
): TimeStatsEndpoint | null {
  const phase = normalizeTimeStatsPhase(endpoint);
  if (!phase) {
    return null;
  }
  return phase as TimeStatsEndpoint;
}

function normalizePendingPhases(
  phases: string[],
  fallback: TimeStatsPhase
): TimeStatsPhase[] {
  const normalized = phases
    .map((p) => normalizeTimeStatsPhase(p))
    .filter((p): p is TimeStatsPhase => p !== null);

  const unique = [...new Set(normalized)];
  return unique.length > 0 ? unique : [fallback];
}

function normalizeStepCounts(
  stepCounts: Partial<Record<string, number>> | undefined
): Partial<Record<TimeStatsPhase, number>> {
  if (!stepCounts) {
    return {};
  }

  const normalized: Partial<Record<TimeStatsPhase, number>> = {};
  for (const [key, count] of Object.entries(stepCounts)) {
    const mapped = normalizeTimeStatsPhase(key);
    if (mapped === null || count === undefined) {
      continue;
    }
    normalized[mapped] = Math.max(normalized[mapped] ?? 0, count);
  }
  return normalized;
}

export function normalizeTimeStatsFetchJob(
  job: TimeStatsFetchJob
): TimeStatsFetchJob | null {
  if (job.currentEndpoint) {
    const mappedEndpoint = normalizeTimeStatsPhase(
      job.currentEndpoint as string
    );
    if (!mappedEndpoint) {
      return null;
    }
  }

  const rawPhase =
    normalizeTimeStatsPhase(job.currentEndpoint as string | undefined) ??
    job.currentPhase ??
    normalizeTimeStatsPhase(
      job.repoStates[0]?.pendingPhases?.[0] ??
        (job.repoStates[0]?.pendingEndpoints as string[] | undefined)?.[0]
    );
  if (!rawPhase) {
    return null;
  }

  const maxStepsPerPhase =
    job.maxStepsPerPhase ?? job.maxStepsPerEndpoint ?? 4;

  const repoStates = job.repoStates.map((repoState) => {
    const pendingSource =
      repoState.pendingPhases ??
      (repoState.pendingEndpoints as string[] | undefined) ??
      [];
    const pendingPhases = normalizePendingPhases(pendingSource, rawPhase);

    return {
      repository: repoState.repository,
      pendingPhases,
      stepCounts: normalizeStepCounts(
        repoState.stepCounts as Partial<Record<string, number>>
      ),
      activityCommitsPage: repoState.activityCommitsPage ?? 1,
      activityCommitsBuffer: repoState.activityCommitsBuffer,
    };
  });

  const targetRepos = job.targetRepos;

  return {
    ...job,
    currentPhase: rawPhase,
    currentEndpoint: rawPhase as TimeStatsEndpoint,
    maxStepsPerPhase,
    maxTotalSteps:
      job.maxTotalSteps >= computeTimeStatsMaxTotalSteps(targetRepos.length)
        ? job.maxTotalSteps
        : computeTimeStatsMaxTotalSteps(targetRepos.length),
    repoStates,
  };
}
