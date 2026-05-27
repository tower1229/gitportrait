import { TIME_STATS_ORCHESTRATOR_CONFIG } from "@/shared/constants/github-extended-cache";
import type {
  CommitActivityWeek,
  ContributorStats,
  RawTimeStatsData,
  TimeStatsData,
  TimeStatsEndpoint,
  TimeStatsFetchJob,
  TimeStatsFetchProgress,
  TimeStatsRepoFetchState,
} from "../../shared/types";
import { normalizeTimeStatsData } from "../../shared/types";
import {
  derivePendingEndpoints,
  inferTimeStatsFetchStatus,
  isTimeStatsAggregateValid,
  TIME_STATS_ENDPOINT_ORDER,
} from "./time-stats-quality";

export type TimeStatsEndpointFetchOutcome = "ready" | "pending" | "error";

export interface TimeStatsEndpointFetchResult {
  endpoint: TimeStatsEndpoint;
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

export function isV11FetchJob(
  job: TimeStatsFetchJob | undefined
): job is TimeStatsFetchJob {
  return Boolean(job?.repoStates?.length);
}

export function createInitialFetchJob(input: {
  mode: "full" | "incremental";
  targetRepos: string[];
  force?: boolean;
}): TimeStatsFetchJob {
  const now = Date.now();

  return {
    status: "fetching",
    mode: input.mode,
    targetRepos: input.targetRepos,
    force: input.force,
    phase: "initial",
    repoStates: input.targetRepos.map((repository) => ({
      repository,
      pendingEndpoints: [...TIME_STATS_ORCHESTRATOR_CONFIG.ENDPOINT_ORDER],
      stepCounts: {},
    })),
    currentRepoIndex: 0,
    currentEndpoint: TIME_STATS_ORCHESTRATOR_CONFIG.ENDPOINT_ORDER[0],
    totalStepsCompleted: 0,
    maxTotalSteps: TIME_STATS_ORCHESTRATOR_CONFIG.MAX_TOTAL_JOB_STEPS,
    maxStepsPerEndpoint: TIME_STATS_ORCHESTRATOR_CONFIG.MAX_STEPS_PER_ENDPOINT,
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

    const pendingEndpoints = derivePendingEndpoints(stored);
    if (pendingEndpoints.length === 0) {
      continue;
    }

    repoStates.push({
      repository,
      pendingEndpoints,
      stepCounts: {},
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
    currentEndpoint: repoStates[0].pendingEndpoints[0],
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
      pendingEndpoints: [...TIME_STATS_ENDPOINT_ORDER],
      stepCounts: {},
    })),
    currentRepoIndex: 0,
    currentEndpoint: TIME_STATS_ENDPOINT_ORDER[0],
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

export function mergeEndpointIntoRepoData(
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
  };

  if (result.outcome === "ready") {
    if (result.payload.punchCard) {
      mergedRaw.punchCard = result.payload.punchCard;
    }
    if (result.payload.commitActivity) {
      mergedRaw.commitActivity = result.payload.commitActivity;
    }
    if (result.payload.codeFrequency) {
      mergedRaw.codeFrequency = result.payload.codeFrequency;
    }
    if (result.payload.contributors) {
      mergedRaw.contributors = result.payload.contributors;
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
  endpointResult: TimeStatsEndpointFetchResult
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

  if (endpointResult.outcome === "ready") {
    repoState.pendingEndpoints = repoState.pendingEndpoints.filter(
      (endpoint) => endpoint !== job.currentEndpoint
    );
    repoState.stepCounts[job.currentEndpoint] = 0;
  } else if (endpointResult.outcome === "pending") {
    const nextCount = (repoState.stepCounts[job.currentEndpoint] ?? 0) + 1;
    repoState.stepCounts[job.currentEndpoint] = nextCount;

    if (nextCount < job.maxStepsPerEndpoint) {
      job.status = "ready_continue";
      return { action: "ready_continue" };
    }
  } else {
    repoState.pendingEndpoints = repoState.pendingEndpoints.filter(
      (endpoint) => endpoint !== job.currentEndpoint
    );
  }

  const nextEndpoint = getNextEndpointForRepo(repoState, job.currentEndpoint);
  if (nextEndpoint) {
    job.currentEndpoint = nextEndpoint;
    job.status = "ready_continue";
    return { action: "ready_continue" };
  }

  return moveToNextRepo(job);
}

function getNextEndpointForRepo(
  repoState: TimeStatsRepoFetchState,
  currentEndpoint: TimeStatsEndpoint
): TimeStatsEndpoint | undefined {
  const orderedPending = TIME_STATS_ENDPOINT_ORDER.filter((endpoint) =>
    repoState.pendingEndpoints.includes(endpoint)
  );

  if (orderedPending.length === 0) {
    return undefined;
  }

  const currentIndex = orderedPending.indexOf(currentEndpoint);
  if (currentIndex === -1) {
    return orderedPending[0];
  }

  return orderedPending[currentIndex + 1];
}

function moveToNextRepo(job: TimeStatsFetchJob): StepAdvanceResult {
  job.currentRepoIndex += 1;

  while (job.currentRepoIndex < job.repoStates.length) {
    const nextRepo = job.repoStates[job.currentRepoIndex];
    const nextEndpoint = getNextEndpointForRepo(nextRepo, job.currentEndpoint);

    if (nextEndpoint) {
      job.currentEndpoint = nextEndpoint;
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
    currentEndpoint: job.currentEndpoint,
    phase: job.phase,
  };
}

export function isJobAggregateReady(storedTimeStats: TimeStatsData[]): boolean {
  return isTimeStatsAggregateValid(storedTimeStats);
}

const LEGACY_TIME_STATS_ENDPOINT_MAP: Record<string, TimeStatsEndpoint> = {
  contributors: "code_frequency",
};

export function normalizeTimeStatsEndpoint(
  endpoint: string | undefined
): TimeStatsEndpoint | null {
  if (!endpoint) {
    return null;
  }

  const legacy = LEGACY_TIME_STATS_ENDPOINT_MAP[endpoint];
  if (legacy) {
    return legacy;
  }

  if (TIME_STATS_ENDPOINT_ORDER.includes(endpoint as TimeStatsEndpoint)) {
    return endpoint as TimeStatsEndpoint;
  }

  return null;
}

function normalizePendingEndpoints(endpoints: string[]): TimeStatsEndpoint[] {
  const normalized = endpoints
    .map((endpoint) => normalizeTimeStatsEndpoint(endpoint))
    .filter((endpoint): endpoint is TimeStatsEndpoint => endpoint !== null);

  return [...new Set(normalized)];
}

function normalizeStepCounts(
  stepCounts: Partial<Record<string, number>> | undefined
): Partial<Record<TimeStatsEndpoint, number>> {
  if (!stepCounts) {
    return {};
  }

  const normalized: Partial<Record<TimeStatsEndpoint, number>> = {};
  for (const [endpoint, count] of Object.entries(stepCounts)) {
    const mapped = normalizeTimeStatsEndpoint(endpoint);
    if (mapped === null || count === undefined) {
      continue;
    }
    normalized[mapped] = Math.max(normalized[mapped] ?? 0, count);
  }
  return normalized;
}

/**
 * Remap legacy fetch job endpoints (e.g. contributors → code_frequency).
 * Returns null when the job references an unsupported endpoint.
 */
export function normalizeTimeStatsFetchJob(
  job: TimeStatsFetchJob
): TimeStatsFetchJob | null {
  const currentEndpoint = normalizeTimeStatsEndpoint(job.currentEndpoint);
  if (!currentEndpoint) {
    return null;
  }

  const repoStates = job.repoStates.map((repoState) => {
    const pendingEndpoints = normalizePendingEndpoints(
      repoState.pendingEndpoints as string[]
    );

    return {
      ...repoState,
      pendingEndpoints:
        pendingEndpoints.length > 0
          ? pendingEndpoints
          : [currentEndpoint],
      stepCounts: normalizeStepCounts(
        repoState.stepCounts as Partial<Record<string, number>>
      ),
    };
  });

  return {
    ...job,
    currentEndpoint,
    repoStates,
  };
}
