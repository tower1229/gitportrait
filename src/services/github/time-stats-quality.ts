import type {
  CommitDetailData,
  RepositoryDetailData,
  TimeStatsCapabilityStatus,
  TimeStatsData,
  TimeStatsFetchJob,
  TimeStatsFetchStatus,
  TimeStatsPhase,
  TimeStatsRepoCapabilities,
  TimeStatsSummary,
} from "@/shared/types";
import { TIME_STATS_ORCHESTRATOR_CONFIG } from "@/shared/constants/github-extended-cache";
import {
  selectTimeStatsRepos,
  type TimeStatsRepoTarget,
} from "./time-stats-repo-selection";
import { tryBuildActivityFromCommitsFallback } from "./time-stats-fallback";

type CapabilityKey = keyof TimeStatsRepoCapabilities;

const CAPABILITY_PHASE: Record<CapabilityKey, TimeStatsPhase> = {
  behavior: "punch_card",
  activity: "activity_commits",
  lines: "code_frequency",
};

function repoHasContributorWeeks(repoStats: TimeStatsData): boolean {
  for (const contributor of repoStats.contributors ?? []) {
    for (const week of contributor.weeks ?? []) {
      if ((week.a ?? 0) > 0 || (week.d ?? 0) > 0) {
        return true;
      }
    }
  }
  return false;
}

export function repoHasCodeFrequencyLines(
  repoStats: Pick<TimeStatsData, "codeFrequency" | "contributors">
): boolean {
  for (const week of repoStats.codeFrequency ?? []) {
    if ((week[1] ?? 0) > 0 || (week[2] ?? 0) > 0) {
      return true;
    }
  }

  return repoHasContributorWeeks(repoStats as TimeStatsData);
}

export function repoHasCommitActivityDays(repoStats: TimeStatsData): boolean {
  for (const week of repoStats.commitActivity ?? []) {
    if (week.days?.some((day) => day > 0)) {
      return true;
    }
  }
  return false;
}

function repoHasBehaviorData(repoStats: TimeStatsData): boolean {
  return (repoStats.punchCard?.length ?? 0) > 0;
}

function capabilityHasReadyData(
  capability: CapabilityKey,
  repoStats: TimeStatsData
): boolean {
  switch (capability) {
    case "behavior":
      return repoHasBehaviorData(repoStats);
    case "activity":
      return repoHasCommitActivityDays(repoStats);
    case "lines":
      return repoHasCodeFrequencyLines(repoStats);
  }
}

export function inferTimeStatsFetchStatus(
  repoStats: Pick<
    TimeStatsData,
    "punchCard" | "commitActivity" | "codeFrequency" | "contributors"
  >
): TimeStatsFetchStatus {
  if (repoHasCommitActivityDays(repoStats as TimeStatsData)) {
    return "ok";
  }

  if ((repoStats.punchCard?.length ?? 0) > 0) {
    return "partial";
  }

  if (repoHasCodeFrequencyLines(repoStats)) {
    return "ok";
  }

  return "failed";
}

export function isTimeStatsRepoUsable(repoStats: TimeStatsData): boolean {
  return (
    repoHasBehaviorData(repoStats) && repoHasCommitActivityDays(repoStats)
  );
}

export function isTimeStatsAggregateValid(timeStats: TimeStatsData[]): boolean {
  if (!timeStats.length) {
    return false;
  }

  return timeStats.some(isTimeStatsRepoUsable);
}

function isJobActive(job?: TimeStatsFetchJob): job is TimeStatsFetchJob {
  return job?.status === "fetching" || job?.status === "ready_continue";
}

function fetchErrorMentionsPhase(
  fetchError: string | undefined,
  phase: TimeStatsPhase
): boolean {
  if (!fetchError) {
    return false;
  }

  if (fetchError.includes(phase)) {
    return true;
  }

  if (phase === "code_frequency" && fetchError.includes("contributors")) {
    return true;
  }

  if (
    phase === "activity_commits" &&
    (fetchError.includes("commit_activity") ||
      fetchError.includes("activity commits"))
  ) {
    return true;
  }

  return false;
}

function classifyPhaseFetchError(
  fetchError: string,
  phase: TimeStatsPhase
): Exclude<TimeStatsCapabilityStatus, "ready" | "fetching" | "not_started"> {
  if (fetchError.includes("422")) {
    return "unavailable";
  }

  if (phase === "code_frequency" && fetchError.includes("202")) {
    return "waiting_github";
  }

  return "failed";
}

function isCurrentlyFetchingPhase(
  job: TimeStatsFetchJob | undefined,
  repository: string,
  phase: TimeStatsPhase
): boolean {
  if (!isJobActive(job)) {
    return false;
  }

  const repoState = job.repoStates.find((s) => s.repository === repository);
  if (!repoState) {
    return false;
  }

  const currentRepo = job.repoStates[job.currentRepoIndex]?.repository;
  return currentRepo === repository && job.currentPhase === phase;
}

function inferCapabilityStatus(
  capability: CapabilityKey,
  input: {
    stored?: TimeStatsData;
    job?: TimeStatsFetchJob;
    repository: string;
  }
): TimeStatsCapabilityStatus {
  const phase = CAPABILITY_PHASE[capability];
  const { stored, job, repository } = input;

  if (stored && capabilityHasReadyData(capability, stored)) {
    return "ready";
  }

  if (isCurrentlyFetchingPhase(job, repository, phase)) {
    return "fetching";
  }

  if (stored?.fetchError && fetchErrorMentionsPhase(stored.fetchError, phase)) {
    if (
      capability === "activity" &&
      repoHasCommitActivityDays(stored)
    ) {
      return "ready";
    }
    return classifyPhaseFetchError(stored.fetchError, phase);
  }

  const repoJobState = job?.repoStates.find(
    (state) => state.repository === repository
  );
  const pendingPhases =
    repoJobState?.pendingPhases ??
    (repoJobState?.pendingEndpoints as TimeStatsPhase[] | undefined) ??
    [];

  if (
    capability === "lines" &&
    pendingPhases.includes("code_frequency") &&
    isJobActive(job)
  ) {
    return "waiting_github";
  }

  if (stored) {
    if (stored.fetchStatus === "failed") {
      return "failed";
    }

    if (
      capability === "activity" &&
      stored.fetchStatus === "partial" &&
      !repoHasCommitActivityDays(stored)
    ) {
      return "not_started";
    }
  }

  return "not_started";
}

export function buildRepoCapabilities(input: {
  stored?: TimeStatsData;
  job?: TimeStatsFetchJob;
  repository: string;
}): TimeStatsRepoCapabilities {
  return {
    behavior: inferCapabilityStatus("behavior", input),
    activity: inferCapabilityStatus("activity", input),
    lines: inferCapabilityStatus("lines", input),
  };
}

function repoSummaryHasReadyCapability(
  repos: TimeStatsSummary["repos"],
  capability: CapabilityKey
): boolean {
  return repos.some((repo) => repo.capabilities[capability] === "ready");
}

function enrichTimeStatsWithCommitsFallback(
  timeStats: TimeStatsData[],
  commits: CommitDetailData[]
): TimeStatsData[] {
  if (!commits.length) {
    return timeStats;
  }

  return timeStats.map((row) => {
    if (repoHasCommitActivityDays(row)) {
      return row;
    }

    const fallback = tryBuildActivityFromCommitsFallback(
      row.repository,
      commits
    );
    if (!fallback) {
      return row;
    }

    return {
      ...row,
      ...fallback,
      fetchStatus: inferTimeStatsFetchStatus({ ...row, ...fallback }),
      fetchError: row.fetchError
        ? `${row.fetchError}; activity from search commits (partial)`
        : "activity from search commits (partial)",
    };
  });
}

export function buildTimeStatsSummary(input: {
  commits: CommitDetailData[];
  recentRepos: RepositoryDetailData[];
  timeStats: TimeStatsData[];
  fetchJob?: TimeStatsFetchJob;
}): TimeStatsSummary {
  const selectedTargets = selectTimeStatsRepos({
    commits: input.commits,
    recentRepos: input.recentRepos,
  });

  const enrichedStats = enrichTimeStatsWithCommitsFallback(
    input.timeStats,
    input.commits
  );

  const storedByRepo = new Map(
    enrichedStats.map((item) => [item.repository, item])
  );

  const repos = selectedTargets.map((target) =>
    toRepoStatus(
      target,
      storedByRepo.get(target.full_name),
      input.fetchJob
    )
  );

  const state = resolveAggregateState(enrichedStats, repos);

  return {
    state,
    selectedRepos: repos.map((repo) => repo.repository),
    behaviorReady: repoSummaryHasReadyCapability(repos, "behavior"),
    activityReady: repoSummaryHasReadyCapability(repos, "activity"),
    linesReady: repoSummaryHasReadyCapability(repos, "lines"),
    repos,
  };
}

function toRepoStatus(
  target: TimeStatsRepoTarget,
  stored?: TimeStatsData,
  fetchJob?: TimeStatsFetchJob
): TimeStatsSummary["repos"][number] {
  if (!stored) {
    return {
      repository: target.full_name,
      source: target.source,
      fetchStatus: "pending",
      capabilities: buildRepoCapabilities({
        repository: target.full_name,
        job: fetchJob,
      }),
    };
  }

  return {
    repository: target.full_name,
    source: target.source,
    fetchStatus: inferTimeStatsFetchStatus(stored),
    fetchedAt: stored.fetchedAt,
    fetchError: stored.fetchError,
    capabilities: buildRepoCapabilities({
      stored,
      job: fetchJob,
      repository: target.full_name,
    }),
  };
}

function resolveAggregateState(
  timeStats: TimeStatsData[],
  repos: TimeStatsSummary["repos"]
): TimeStatsSummary["state"] {
  if (!timeStats.length) {
    return "none";
  }

  if (isTimeStatsAggregateValid(timeStats)) {
    return "ready";
  }

  const hasStoredRows = repos.some((repo) => repo.fetchStatus !== "pending");
  return hasStoredRows ? "partial" : "none";
}

export const TIME_STATS_PHASE_ORDER: TimeStatsPhase[] = [
  ...TIME_STATS_ORCHESTRATOR_CONFIG.PHASE_ORDER,
];

/** @deprecated Use TIME_STATS_PHASE_ORDER */
export const TIME_STATS_ENDPOINT_ORDER = TIME_STATS_PHASE_ORDER.map(
  (p) => p as import("@/shared/types").TimeStatsEndpoint
);

export function derivePendingPhases(stats: TimeStatsData): TimeStatsPhase[] {
  const pending: TimeStatsPhase[] = [];

  if ((stats.punchCard?.length ?? 0) === 0) {
    pending.push("punch_card");
  }
  if (!stats.participation?.owner?.length) {
    pending.push("participation");
  }
  if (!repoHasCommitActivityDays(stats)) {
    pending.push("activity_commits");
  }
  if (!repoHasCodeFrequencyLines(stats)) {
    pending.push("code_frequency");
  }

  return pending;
}

/** @deprecated Use derivePendingPhases */
export function derivePendingEndpoints(
  stats: TimeStatsData
): import("@/shared/types").TimeStatsEndpoint[] {
  return derivePendingPhases(stats) as import("@/shared/types").TimeStatsEndpoint[];
}

export function hasCodeFrequencyLines(
  timeStats: TimeStatsData[] | undefined
): boolean {
  if (!timeStats?.length) {
    return false;
  }

  return timeStats.some(repoHasCodeFrequencyLines);
}

/** @deprecated Use hasCodeFrequencyLines — kept for legacy imports */
export function hasContributorWeekStats(
  timeStats: TimeStatsData[] | undefined
): boolean {
  return hasCodeFrequencyLines(timeStats);
}

export function hasCommitActivityDays(
  timeStats: TimeStatsData[] | undefined
): boolean {
  if (!timeStats?.length) {
    return false;
  }

  return timeStats.some(repoHasCommitActivityDays);
}
