import type {
  CommitDetailData,
  RepositoryDetailData,
  TimeStatsCapabilityStatus,
  TimeStatsData,
  TimeStatsEndpoint,
  TimeStatsFetchJob,
  TimeStatsFetchStatus,
  TimeStatsRepoCapabilities,
  TimeStatsSummary,
} from "@/shared/types";
import {
  selectTimeStatsRepos,
  type TimeStatsRepoTarget,
} from "./time-stats-repo-selection";

type CapabilityKey = keyof TimeStatsRepoCapabilities;

const CAPABILITY_ENDPOINT: Record<CapabilityKey, TimeStatsEndpoint> = {
  behavior: "punch_card",
  activity: "commit_activity",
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

function repoHasCommitActivityDays(repoStats: TimeStatsData): boolean {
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
  if (repoHasCodeFrequencyLines(repoStats)) {
    return "ok";
  }

  if (repoHasCommitActivityDays(repoStats as TimeStatsData)) {
    return "ok";
  }

  if ((repoStats.punchCard?.length ?? 0) > 0) {
    return "partial";
  }

  return "failed";
}

export function isTimeStatsRepoUsable(repoStats: TimeStatsData): boolean {
  return inferTimeStatsFetchStatus(repoStats) === "ok";
}

export function isTimeStatsAggregateValid(timeStats: TimeStatsData[]): boolean {
  if (!timeStats.length) {
    return false;
  }

  return timeStats.some(isTimeStatsRepoUsable);
}

function isJobActive(job?: TimeStatsFetchJob): boolean {
  return job?.status === "fetching" || job?.status === "ready_continue";
}

function fetchErrorMentionsEndpoint(
  fetchError: string | undefined,
  endpoint: TimeStatsEndpoint
): boolean {
  if (!fetchError) {
    return false;
  }

  if (fetchError.includes(endpoint)) {
    return true;
  }

  if (endpoint === "code_frequency" && fetchError.includes("contributors")) {
    return true;
  }

  return false;
}

function classifyEndpointFetchError(
  fetchError: string
): Exclude<TimeStatsCapabilityStatus, "ready" | "fetching" | "not_started"> {
  if (fetchError.includes("422")) {
    return "unavailable";
  }

  if (fetchError.includes("202")) {
    return "waiting_github";
  }

  return "failed";
}

function isCurrentlyFetchingEndpoint(
  job: TimeStatsFetchJob | undefined,
  repository: string,
  endpoint: TimeStatsEndpoint
): boolean {
  if (!isJobActive(job)) {
    return false;
  }

  const currentRepo = job.targetRepos[job.currentRepoIndex];
  return currentRepo === repository && job.currentEndpoint === endpoint;
}

function inferCapabilityStatus(
  capability: CapabilityKey,
  input: {
    stored?: TimeStatsData;
    job?: TimeStatsFetchJob;
    repository: string;
  }
): TimeStatsCapabilityStatus {
  const endpoint = CAPABILITY_ENDPOINT[capability];
  const { stored, job, repository } = input;

  if (stored && capabilityHasReadyData(capability, stored)) {
    return "ready";
  }

  if (isCurrentlyFetchingEndpoint(job, repository, endpoint)) {
    return "fetching";
  }

  if (stored?.fetchError && fetchErrorMentionsEndpoint(stored.fetchError, endpoint)) {
    return classifyEndpointFetchError(stored.fetchError);
  }

  const repoJobState = job?.repoStates.find(
    (state) => state.repository === repository
  );

  if (repoJobState?.pendingEndpoints.includes(endpoint) && isJobActive(job)) {
    return "waiting_github";
  }

  if (stored) {
    if (stored.fetchStatus === "partial" && capability !== "behavior") {
      return "waiting_github";
    }

    if (stored.fetchStatus === "failed") {
      return "failed";
    }

    if (stored.fetchStatus === "ok" && !capabilityHasReadyData(capability, stored)) {
      return "waiting_github";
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

export const TIME_STATS_ENDPOINT_ORDER: TimeStatsEndpoint[] = [
  "punch_card",
  "commit_activity",
  "code_frequency",
];

export function derivePendingEndpoints(stats: TimeStatsData): TimeStatsEndpoint[] {
  const pending: TimeStatsEndpoint[] = [];

  if ((stats.punchCard?.length ?? 0) === 0) {
    pending.push("punch_card");
  }
  if (!repoHasCommitActivityDays(stats)) {
    pending.push("commit_activity");
  }
  if (!repoHasCodeFrequencyLines(stats)) {
    pending.push("code_frequency");
  }

  return pending;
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
