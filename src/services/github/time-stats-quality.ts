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
type CapabilityKey = keyof TimeStatsRepoCapabilities;

const CAPABILITY_PHASE: Record<CapabilityKey, TimeStatsPhase> = {
  behavior: "punch_card",
  activity: "activity_commits",
  commit_output: "participation",
};

/** Participation from GET /stats/participation (stored JSON only). */
export function repoHasParticipationData(repoStats: TimeStatsData): boolean {
  const owner = repoStats.participation?.owner;
  return Array.isArray(owner) && owner.length > 0 && owner.some((c) => c > 0);
}

/** Commit-output capability for fetch/UI — requires participation API data, not activity substitute. */
export function repoHasCommitOutput(repoStats: TimeStatsData): boolean {
  return repoHasParticipationData(repoStats);
}

/** @deprecated Line stats removed from production fetch; always false after normalize. */
export function repoHasCodeFrequencyLines(
  repoStats: Pick<TimeStatsData, "codeFrequency" | "contributors">
): boolean {
  for (const week of repoStats.codeFrequency ?? []) {
    if ((week[1] ?? 0) > 0 || (week[2] ?? 0) > 0) {
      return true;
    }
  }
  return false;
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
    case "commit_output":
      return repoHasCommitOutput(repoStats);
  }
}

export function inferTimeStatsFetchStatus(
  repoStats: Pick<TimeStatsData, "punchCard" | "commitActivity">
): TimeStatsFetchStatus {
  if (repoHasCommitActivityDays(repoStats as TimeStatsData)) {
    return "ok";
  }

  if ((repoStats.punchCard?.length ?? 0) > 0) {
    return "partial";
  }

  return "failed";
}

/** Row label in Settings: in-progress while job still has phases for this repo. */
export function inferRepoSummaryFetchStatus(input: {
  stored: TimeStatsData;
  fetchJob?: TimeStatsFetchJob;
  repository: string;
}): TimeStatsFetchStatus {
  const { stored, fetchJob, repository } = input;

  if (
    fetchJob &&
    (fetchJob.status === "fetching" || fetchJob.status === "ready_continue") &&
    fetchJob.targetRepos.includes(repository)
  ) {
    const currentRepo =
      fetchJob.repoStates[fetchJob.currentRepoIndex]?.repository;

    if (repository === currentRepo) {
      const repoState = fetchJob.repoStates.find(
        (state) => state.repository === repository
      );
      if (repoState && repoState.pendingPhases.length > 0) {
        return "in_progress";
      }
    }

    if (isTimeStatsRepoReady(stored)) {
      return "ok";
    }
  }

  return inferTimeStatsFetchStatus(stored);
}

/** Behavior + activity — partial analysis / commits fallback bar. */
export function isTimeStatsRepoUsable(repoStats: TimeStatsData): boolean {
  return (
    repoHasBehaviorData(repoStats) && repoHasCommitActivityDays(repoStats)
  );
}

/** All three capabilities — matches fetch success and TimeStatsSummary.state ready. */
export function isTimeStatsRepoReady(repoStats: TimeStatsData): boolean {
  return (
    capabilityHasReadyData("behavior", repoStats) &&
    capabilityHasReadyData("activity", repoStats) &&
    capabilityHasReadyData("commit_output", repoStats)
  );
}

export function isTimeStatsAggregateValid(timeStats: TimeStatsData[]): boolean {
  if (!timeStats.length) {
    return false;
  }

  return timeStats.some(isTimeStatsRepoReady);
}

/** Every repo in the fetch job target list has all three capabilities ready. */
export function areAllJobTargetReposReady(
  targetRepos: string[],
  storedTimeStats: TimeStatsData[]
): boolean {
  if (!targetRepos.length) {
    return false;
  }

  const storedByRepo = new Map(
    storedTimeStats.map((item) => [item.repository, item])
  );

  return targetRepos.every((repository) => {
    const stored = storedByRepo.get(repository);
    return stored !== undefined && isTimeStatsRepoReady(stored);
  });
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

  if (
    (phase === "participation" || phase === "code_frequency") &&
    (fetchError.includes("contributors") ||
      fetchError.includes("code_frequency"))
  ) {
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
  fetchError: string
): Exclude<TimeStatsCapabilityStatus, "ready" | "fetching" | "not_started"> {
  if (fetchError.includes("422")) {
    return "unavailable";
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
      stored.fetchError.includes("202") ||
      stored.fetchError.includes("still computing")
    ) {
      return "waiting_github";
    }
    return classifyPhaseFetchError(stored.fetchError);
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
    commit_output: inferCapabilityStatus("commit_output", input),
  };
}

function repoSummaryHasReadyCapability(
  repos: TimeStatsSummary["repos"],
  capability: CapabilityKey
): boolean {
  return repos.some((repo) => repo.capabilities[capability] === "ready");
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

  const storedByRepo = new Map(
    input.timeStats.map((item) => [item.repository, item])
  );

  const repos = selectedTargets.map((target) =>
    toRepoStatus(
      target,
      storedByRepo.get(target.full_name),
      input.fetchJob
    )
  );

  const state = resolveAggregateState(input.timeStats, repos);

  return {
    state,
    selectedRepos: repos.map((repo) => repo.repository),
    behaviorReady: repoSummaryHasReadyCapability(repos, "behavior"),
    activityReady: repoSummaryHasReadyCapability(repos, "activity"),
    commitOutputReady: repoSummaryHasReadyCapability(repos, "commit_output"),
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
    fetchStatus: inferRepoSummaryFetchStatus({
      stored,
      fetchJob,
      repository: target.full_name,
    }),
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

  if (!repoHasBehaviorData(stats)) {
    pending.push("punch_card");
  }
  if (!repoHasCommitActivityDays(stats)) {
    pending.push("activity_commits");
  }
  if (!repoHasParticipationData(stats)) {
    pending.push("participation");
  }

  return TIME_STATS_PHASE_ORDER.filter((phase) => pending.includes(phase));
}

/** @deprecated Use derivePendingPhases */
export function derivePendingEndpoints(
  stats: TimeStatsData
): import("@/shared/types").TimeStatsEndpoint[] {
  return derivePendingPhases(stats) as import("@/shared/types").TimeStatsEndpoint[];
}

/** @deprecated Line stats removed; use repoHasCommitOutput. */
export function hasCodeFrequencyLines(
  timeStats: TimeStatsData[] | undefined
): boolean {
  if (!timeStats?.length) {
    return false;
  }

  return timeStats.some(repoHasCodeFrequencyLines);
}

/** @deprecated Use hasCodeFrequencyLines */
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
