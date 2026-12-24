import type {
  CommitDetailData,
  GitHubExtendedData,
  TimeStatsData,
  UserData,
} from "@/shared/types";
import {
  repoHasCommitActivityDays,
  repoHasParticipationData,
} from "@/services/github/time-stats-quality";

export type CommitOutputSource = "participation" | "activity";

export interface TotalCommitOutput {
  totalCommits: number;
  activeWeeks: number;
  peakWeekCommits: number;
  source: CommitOutputSource;
}

export interface WeeklyCommitTrendItem {
  week: string;
  commits: number;
  source?: CommitOutputSource;
}

export interface MonthlyCommitStatsItem {
  month: string;
  commits: number;
}

function hasCommitOutputData(timeStats: TimeStatsData[] | undefined): boolean {
  // Analysis can fall back to recorded activity even if the fetch is incomplete.
  return timeStats?.some(
    (repo) => repoHasParticipationData(repo) || repoHasCommitActivityDays(repo)
  ) ?? false;
}

function getIsoWeekStart(dateStr: string): string {
  const date = new Date(dateStr);
  const utc = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const day = utc.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + diff);
  return utc.toISOString().split("T")[0];
}

function weekLabelFromUnixWeek(weekTimestamp: number): string {
  return new Date(weekTimestamp * 1000).toISOString().split("T")[0];
}

function sumParticipationIndexTotals(timeStats: TimeStatsData[]): {
  indexTotals: Map<number, number>;
  maxLen: number;
  hasParticipation: boolean;
} {
  const indexTotals = new Map<number, number>();
  let maxLen = 0;
  let hasParticipation = false;

  for (const repo of timeStats) {
    const owner = repo.participation?.owner;
    if (!Array.isArray(owner) || owner.length === 0) {
      continue;
    }

    hasParticipation = true;
    maxLen = Math.max(maxLen, owner.length);
    for (let i = 0; i < owner.length; i++) {
      indexTotals.set(i, (indexTotals.get(i) ?? 0) + (owner[i] ?? 0));
    }
  }

  return { indexTotals, maxLen, hasParticipation };
}

function summarizeIndexTotals(
  indexTotals: Map<number, number>,
  maxLen: number
): Pick<TotalCommitOutput, "totalCommits" | "activeWeeks" | "peakWeekCommits"> {
  let totalCommits = 0;
  let activeWeeks = 0;
  let peakWeekCommits = 0;

  for (let i = 0; i < maxLen; i++) {
    const count = indexTotals.get(i) ?? 0;
    totalCommits += count;
    if (count > 0) {
      activeWeeks += 1;
      peakWeekCommits = Math.max(peakWeekCommits, count);
    }
  }

  return { totalCommits, activeWeeks, peakWeekCommits };
}

function summarizeWeekMap(weekMap: Map<string, number>): Pick<
  TotalCommitOutput,
  "totalCommits" | "activeWeeks" | "peakWeekCommits"
> {
  let totalCommits = 0;
  let activeWeeks = 0;
  let peakWeekCommits = 0;

  for (const commits of weekMap.values()) {
    totalCommits += commits;
    if (commits > 0) {
      activeWeeks += 1;
      peakWeekCommits = Math.max(peakWeekCommits, commits);
    }
  }

  return { totalCommits, activeWeeks, peakWeekCommits };
}

function buildWeeklyTrendItems(
  weekMap: Map<string, number>,
  source: CommitOutputSource
): WeeklyCommitTrendItem[] {
  return Array.from(weekMap.entries())
    .map(([week, commits]) => ({ week, commits, source }))
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-52);
}

function parseWeeklyCommitTrend(raw: string): WeeklyCommitTrendItem[] {
  try {
    return JSON.parse(raw) as WeeklyCommitTrendItem[];
  } catch {
    return [];
  }
}

/** Merge per-repo commitActivity into ISO week buckets (by week start date). */
export function aggregateWeeklyCommitsFromActivity(
  timeStats: TimeStatsData[]
): Map<string, number> {
  const weekMap = new Map<string, number>();

  for (const repo of timeStats) {
    const commitActivity = Array.isArray(repo.commitActivity)
      ? repo.commitActivity
      : [];

    for (const week of commitActivity) {
      const commits =
        week.days?.reduce((sum, day) => sum + (day ?? 0), 0) ?? week.total ?? 0;
      if (commits <= 0) {
        continue;
      }

      const weekKey = weekLabelFromUnixWeek(week.week);
      weekMap.set(weekKey, (weekMap.get(weekKey) ?? 0) + commits);
    }
  }

  return weekMap;
}

/** Sum participation.owner across repos by week index (52-week arrays). */
function aggregateParticipationWeekly(
  timeStats: TimeStatsData[]
): { weekLabels: string[]; commits: number[] } | null {
  const { indexTotals, maxLen, hasParticipation } =
    sumParticipationIndexTotals(timeStats);

  if (!hasParticipation || maxLen === 0) {
    return null;
  }

  const now = new Date();
  const weekLabels: string[] = [];
  const commits: number[] = [];

  for (let i = 0; i < maxLen; i++) {
    const weeksAgo = maxLen - 1 - i;
    const weekStart = new Date(now);
    weekStart.setUTCDate(weekStart.getUTCDate() - weeksAgo * 7);
    weekLabels.push(getIsoWeekStart(weekStart.toISOString()));
    commits.push(indexTotals.get(i) ?? 0);
  }

  return { weekLabels, commits };
}

export function analyzeWeeklyCommitTrendFromCommits(
  commits: CommitDetailData[]
): string | null {
  if (!commits.length) {
    return null;
  }

  const weekMap = new Map<string, number>();

  for (const commit of commits) {
    const date = commit.author?.date || commit.committer?.date;
    if (!date) {
      continue;
    }
    const week = getIsoWeekStart(date);
    weekMap.set(week, (weekMap.get(week) ?? 0) + 1);
  }

  const trend: WeeklyCommitTrendItem[] = Array.from(weekMap.entries())
    .map(([week, commits]) => ({ week, commits }))
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-52);

  if (trend.length === 0) {
    return null;
  }

  return JSON.stringify(trend);
}

export function analyzeTotalCommitOutput(
  _userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData.timeStats;

  if (!hasCommitOutputData(timeStats)) {
    return "requires_time_stats";
  }

  const { indexTotals, maxLen, hasParticipation } =
    sumParticipationIndexTotals(timeStats!);

  if (hasParticipation) {
    const summary = summarizeIndexTotals(indexTotals, maxLen);
    if (summary.totalCommits > 0) {
      const payload: TotalCommitOutput = {
        ...summary,
        source: "participation",
      };
      return JSON.stringify(payload);
    }
  }

  const weekMap = aggregateWeeklyCommitsFromActivity(timeStats!);
  const activitySummary = summarizeWeekMap(weekMap);

  if (
    activitySummary.totalCommits === 0 &&
    !timeStats!.some(repoHasCommitActivityDays)
  ) {
    return "requires_time_stats";
  }

  const payload: TotalCommitOutput = {
    ...activitySummary,
    source: "activity",
  };
  return JSON.stringify(payload);
}

export function analyzeWeeklyCommitTrend(
  _userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData.timeStats;

  if (!hasCommitOutputData(timeStats)) {
    const fallback = analyzeWeeklyCommitTrendFromCommits(extendedData.commits);
    return fallback ?? "requires_time_stats";
  }

  const weekMap = aggregateWeeklyCommitsFromActivity(timeStats!);

  if (weekMap.size > 0) {
    return JSON.stringify(buildWeeklyTrendItems(weekMap, "activity"));
  }

  const participationWeekly = aggregateParticipationWeekly(timeStats!);
  if (participationWeekly) {
    const trend: WeeklyCommitTrendItem[] = participationWeekly.weekLabels
      .map((week, index) => ({
        week,
        commits: participationWeekly.commits[index] ?? 0,
        source: "participation" as const,
      }))
      .filter((row) => row.commits > 0)
      .slice(-52);

    if (trend.length > 0) {
      return JSON.stringify(trend);
    }
  }

  const fallback = analyzeWeeklyCommitTrendFromCommits(extendedData.commits);
  return fallback ?? "requires_time_stats";
}

export function analyzeMonthlyCommitStats(
  _userData: UserData,
  extendedData: GitHubExtendedData
): string {
  if (!hasCommitOutputData(extendedData.timeStats)) {
    return "requires_time_stats";
  }

  const weeklyRaw = analyzeWeeklyCommitTrend(_userData, extendedData);
  if (weeklyRaw === "requires_time_stats") {
    return "requires_time_stats";
  }

  const monthMap = new Map<string, number>();

  for (const row of parseWeeklyCommitTrend(weeklyRaw)) {
    const month = row.week.slice(0, 7);
    monthMap.set(month, (monthMap.get(month) ?? 0) + row.commits);
  }

  if (monthMap.size === 0) {
    return "requires_time_stats";
  }

  const allStats = Array.from(monthMap.entries())
    .map(([month, commits]) => ({ month, commits }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const firstWithCommits = allStats.findIndex((s) => s.commits > 0);
  if (firstWithCommits === -1) {
    return "requires_time_stats";
  }

  const trimmed = allStats.slice(firstWithCommits);
  const limited = trimmed.length > 12 ? trimmed.slice(-12) : trimmed;

  return JSON.stringify(limited);
}

export function resolveCommitTrendDataSource(
  itemName: "weekly_commit_trend",
  value: string,
  extendedData: GitHubExtendedData
): "commits" | "time_stats" | undefined {
  if (
    !value ||
    value === "requires_time_stats" ||
    value === "insufficient_data"
  ) {
    return undefined;
  }

  if (itemName === "weekly_commit_trend") {
    try {
      const parsed = JSON.parse(value) as WeeklyCommitTrendItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const first = parsed[0];
        if (first.source === "activity" || first.source === "participation") {
          return "time_stats";
        }
        if ("commits" in first) {
          return extendedData.commits?.length ? "commits" : "time_stats";
        }
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}
