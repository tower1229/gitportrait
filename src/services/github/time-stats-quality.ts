import type {
  CommitDetailData,
  RepositoryDetailData,
  TimeStatsData,
  TimeStatsFetchStatus,
  TimeStatsSummary,
} from "@/shared/types";
import {
  selectTimeStatsRepos,
  type TimeStatsRepoTarget,
} from "./time-stats-repo-selection";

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

function repoHasCommitActivityDays(repoStats: TimeStatsData): boolean {
  for (const week of repoStats.commitActivity ?? []) {
    if (week.days?.some((day) => day > 0)) {
      return true;
    }
  }
  return false;
}

export function inferTimeStatsFetchStatus(
  repoStats: Pick<
    TimeStatsData,
    "punchCard" | "commitActivity" | "contributors" | "fetchStatus"
  >
): TimeStatsFetchStatus {
  if (repoStats.fetchStatus) {
    return repoStats.fetchStatus;
  }

  if (repoHasContributorWeeks(repoStats as TimeStatsData)) {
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

export function buildTimeStatsSummary(input: {
  commits: CommitDetailData[];
  recentRepos: RepositoryDetailData[];
  timeStats: TimeStatsData[];
}): TimeStatsSummary {
  const selectedTargets = selectTimeStatsRepos({
    commits: input.commits,
    recentRepos: input.recentRepos,
  });

  const storedByRepo = new Map(
    input.timeStats.map((item) => [item.repository, item])
  );

  const repos = selectedTargets.map((target) =>
    toRepoStatus(target, storedByRepo.get(target.full_name))
  );

  const state = resolveAggregateState(input.timeStats, repos);

  return {
    state,
    selectedRepos: repos.map((repo) => repo.repository),
    repos,
  };
}

function toRepoStatus(
  target: TimeStatsRepoTarget,
  stored?: TimeStatsData
): TimeStatsSummary["repos"][number] {
  if (!stored) {
    return {
      repository: target.full_name,
      source: target.source,
      fetchStatus: "pending",
    };
  }

  return {
    repository: target.full_name,
    source: target.source,
    fetchStatus: inferTimeStatsFetchStatus(stored),
    fetchedAt: stored.fetchedAt,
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

export function hasContributorWeekStats(
  timeStats: TimeStatsData[] | undefined
): boolean {
  if (!timeStats?.length) {
    return false;
  }

  return timeStats.some(repoHasContributorWeeks);
}

export function hasCommitActivityDays(
  timeStats: TimeStatsData[] | undefined
): boolean {
  if (!timeStats?.length) {
    return false;
  }

  return timeStats.some(repoHasCommitActivityDays);
}
