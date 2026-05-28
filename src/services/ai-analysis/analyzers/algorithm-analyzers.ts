/**
 * Algorithm Analyzers
 *
 * 实现 10 项算法分析器
 * 基于 GitHub 数据进行算法计算，不需要 LLM
 */

import type {
  UserData,
  GitHubExtendedData,
  CommitDetailData,
  RuleEngineResult,
} from "@/shared/types/core";
import type { AnalysisItemName } from "@/shared/types/ai/analysis";
import type {
  AnalysisComputationService,
  ProjectTypeResult,
} from "../../github/architecture/analysis-computation-service";
import {
  getLanguageCount,
  getTopLanguageNames,
} from "@/shared/utils/language-stats";
import {
  hasCommitActivityDays,
} from "@/services/github/time-stats-quality";
import type { TimeStatsData } from "@/shared/types/core/github";

/**
 * 提交密度分析
 */
export function analyzeCommitDensity(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = userData.commits || 0;

  // 假设活跃时间约 365 天
  const perDay = (commits / 365).toFixed(1);
  const perWeek = (commits / 52).toFixed(1);
  const perMonth = (commits / 12).toFixed(1);

  return `${perDay} PerDay, ${perWeek} PerWeek, ${perMonth} PerMonth`;
}

/**
 * 从 timeStats 数组聚合每日分布（周日-周六）
 */
function aggregateDailyDistribution(
  timeStats: GitHubExtendedData["timeStats"]
): number[] {
  // 初始化 7 天的分布 [周日, 周一, ..., 周六]
  const daily = [0, 0, 0, 0, 0, 0, 0];

  if (!timeStats || timeStats.length === 0) return daily;

  // 聚合所有仓库的 commitActivity
  for (const repoStats of timeStats) {
    // 确保 commitActivity 是数组且不为空
    if (repoStats.commitActivity && Array.isArray(repoStats.commitActivity)) {
      for (const week of repoStats.commitActivity) {
        if (week.days && Array.isArray(week.days) && week.days.length === 7) {
          for (let i = 0; i < 7; i++) {
            daily[i] += week.days[i] || 0;
          }
        }
      }
    }
  }

  return daily;
}

/**
 * 从 timeStats 数组聚合每小时分布
 */
function aggregateHourlyDistribution(
  timeStats: GitHubExtendedData["timeStats"]
): Record<number, number> {
  const hourly: Record<number, number> = {};

  if (!timeStats || timeStats.length === 0) {
    return hourly;
  }

  // 聚合所有仓库的 punchCard
  for (const repoStats of timeStats) {
    if (repoStats.punchCard && Array.isArray(repoStats.punchCard)) {
      for (const entry of repoStats.punchCard) {
        if (Array.isArray(entry) && entry.length >= 3) {
          const [_day, hour, commits] = entry;
          hourly[hour] = (hourly[hour] || 0) + commits;
        }
      }
    }
  }

  return hourly;
}

/**
 * 从 timeStats 数组聚合每月分布
 */
function aggregateMonthlyDistribution(
  timeStats: GitHubExtendedData["timeStats"]
): number[] {
  // 初始化 12 个月的分布
  const monthly: number[] = new Array(12).fill(0);

  if (!timeStats || timeStats.length === 0) return monthly;

  // 聚合所有仓库的 commitActivity，按月份统计
  for (const repoStats of timeStats) {
    // 确保 commitActivity 是数组
    if (repoStats.commitActivity && Array.isArray(repoStats.commitActivity)) {
      for (const week of repoStats.commitActivity) {
        if (week.week && week.total) {
          const monthIndex = new Date(week.week * 1000).getMonth();
          monthly[monthIndex] += week.total;
        }
      }
    }
  }

  return monthly;
}

/** Approximate monthly activity from 52-week participation.owner (weaker than day-level). */
function aggregateMonthlyFromParticipation(
  timeStats: GitHubExtendedData["timeStats"]
): number[] {
  const monthly: number[] = new Array(12).fill(0);
  if (!timeStats?.length) {
    return monthly;
  }

  const now = Date.now();
  for (const repoStats of timeStats) {
    const owner = repoStats.participation?.owner;
    if (!owner?.length) {
      continue;
    }

    for (let i = 0; i < owner.length; i++) {
      const weekMs = now - (owner.length - 1 - i) * 7 * 24 * 60 * 60 * 1000;
      const monthIndex = new Date(weekMs).getMonth();
      monthly[monthIndex] += owner[i] ?? 0;
    }
  }

  return monthly;
}

/**
 * 提交一致性分析
 */
export function analyzeCommitConsistency(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  // 基于时间统计数据分析
  const timeStats = extendedData?.timeStats;

  if (!timeStats || timeStats.length === 0) {
    // 回退：基于提交数量推断
    const commits = userData.commits || 0;
    if (commits > 1000) return "streak: high volume";
    if (commits > 100) return "seasonal";
    return "random";
  }

  // 聚合每日分布
  const dailyValues = aggregateDailyDistribution(timeStats);
  const total = dailyValues.reduce((a, b) => a + b, 0);

  if (total === 0) {
    // 回退：基于提交数量推断
    const commits = userData.commits || 0;
    if (commits > 1000) return "streak: high volume";
    if (commits > 100) return "seasonal";
    return "random";
  }

  const avg = total / dailyValues.length;
  const variance =
    dailyValues.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) /
    dailyValues.length;
  const stdDev = Math.sqrt(variance);
  const cv = avg > 0 ? stdDev / avg : 0; // 变异系数

  if (cv < 0.3) {
    return "streak: consistent daily activity";
  } else if (cv < 0.6) {
    return "seasonal";
  } else {
    return "random";
  }
}

/**
 * 提交活动类型分析
 */
export function analyzeCommitActivityType(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = userData.commits || 0;
  const timeStats = extendedData?.timeStats;

  // 如果没有时间统计数据，基于提交数量推断
  if (!timeStats || timeStats.length === 0) {
    if (commits > 1000) return "steady_output";
    if (commits > 500) return "early_productive";
    if (commits > 100) return "sporadic_updates";
    return "sporadic_updates";
  }

  let monthlyData = aggregateMonthlyDistribution(timeStats);
  let total = monthlyData.reduce((a, b) => a + b, 0);

  if (total === 0) {
    monthlyData = aggregateMonthlyFromParticipation(timeStats);
    total = monthlyData.reduce((a, b) => a + b, 0);
  }

  if (total === 0) {
    if (commits > 1000) return "steady_output";
    if (commits > 500) return "early_productive";
    return "sporadic_updates";
  }

  const activeMonths = monthlyData.filter((v) => v > 5).length;
  const maxCommits = Math.max(...monthlyData);
  const avgCommits = total / monthlyData.length;

  // 判断活动类型
  if (activeMonths >= 10 && maxCommits < avgCommits * 3) {
    return "steady_output";
  } else if (maxCommits > avgCommits * 5) {
    return "burst_active";
  } else if (activeMonths >= 6) {
    return "early_productive";
  } else {
    return "sporadic_updates";
  }
}

/**
 * 活跃时间分析
 */
export function analyzeActiveHours(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const hourlyData = aggregateHourlyDistribution(extendedData.timeStats);

  const hours = Object.entries(hourlyData)
    .map(([hour, count]) => ({ hour: parseInt(hour), count }))
    .sort((a, b) => b.count - a.count);

  if (hours.length === 0 || hours[0].count === 0) {
    return "inactive";
  }

  const peakHour = hours[0].hour;
  const activeHours = hours.filter(
    (h) => h.count > hours[0].count * 0.3
  ).length;

  // 判断时段
  if (peakHour >= 9 && peakHour <= 17) {
    return `peak: ${peakHour}:00-${peakHour + 2}:00, active: ${activeHours}hrs`;
  } else if (peakHour >= 22 || peakHour <= 2) {
    return `night: ${peakHour}:00-${
      (peakHour + 4) % 24
    }:00, active: ${activeHours}hrs`;
  } else {
    return `peak: ${peakHour}:00-${peakHour + 2}:00, active: ${activeHours}hrs`;
  }
}

/**
 * 从 punchCard 聚合每日分布（周日-周六）
 * punchCard 格式: [day, hour, commits]，day 0-6 表示周日到周六
 */
function aggregateDailyFromPunchCard(
  timeStats: GitHubExtendedData["timeStats"]
): number[] {
  const daily = [0, 0, 0, 0, 0, 0, 0];

  if (!timeStats || timeStats.length === 0) return daily;

  for (const repoStats of timeStats) {
    if (repoStats.punchCard && Array.isArray(repoStats.punchCard)) {
      for (const entry of repoStats.punchCard) {
        if (Array.isArray(entry) && entry.length >= 3) {
          const [day, , commits] = entry;
          if (day >= 0 && day <= 6) {
            daily[day] += commits || 0;
          }
        }
      }
    }
  }

  return daily;
}

/**
 * 周末开发分析
 */
export function analyzeWeekendDev(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData?.timeStats;

  // 如果没有时间统计数据，默认返回 unknown
  if (!timeStats || timeStats.length === 0) {
    return "unknown";
  }

  // 优先尝试使用 commitActivity 数据
  let dailyData = aggregateDailyDistribution(timeStats);
  let total = dailyData.reduce((a, b) => a + b, 0);

  // 如果 commitActivity 没有数据，使用 punchCard 数据
  if (total === 0) {
    dailyData = aggregateDailyFromPunchCard(timeStats);
    total = dailyData.reduce((a, b) => a + b, 0);
  }

  if (total === 0) {
    return "unknown";
  }

  // 周日到周六 (0-6)
  const weekdaySum =
    (dailyData[1] || 0) +
    (dailyData[2] || 0) +
    (dailyData[3] || 0) +
    (dailyData[4] || 0) +
    (dailyData[5] || 0);
  const weekendSum = (dailyData[0] || 0) + (dailyData[6] || 0);

  const weekendRatio = weekendSum / total;

  if (weekendRatio > 0.6) {
    return "only_weekends";
  } else if (weekendRatio > 0.2) {
    return "yes";
  } else {
    return "no";
  }
}

/**
 * 长间隔分析
 */
export function analyzeLongPauseGaps(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = extendedData.commits;

  if (!commits || commits.length < 2) {
    return "no_gap";
  }

  // 分析提交间隔 - 使用 author.date
  const dates = commits
    .filter((c) => c.author?.date)
    .map((c) => new Date(c.author.date).getTime())
    .sort((a, b) => b - a);

  if (dates.length < 2) {
    return "no_gap";
  }

  // 计算最大间隔
  let maxGap = 0;
  for (let i = 0; i < dates.length - 1; i++) {
    const gap = dates[i] - dates[i + 1];
    if (gap > maxGap) maxGap = gap;
  }

  const maxGapDays = maxGap / (1000 * 60 * 60 * 24);

  if (maxGapDays > 90) {
    return "huge_gap";
  } else if (maxGapDays > 30) {
    return "occasional";
  } else {
    return "no_gap";
  }
}

/**
 * 语言多样性分析
 */
export function analyzeLanguageDiversity(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const languageStats = userData.languageStats;

  if (!languageStats) {
    return "mono";
  }

  const languageCount = getLanguageCount(languageStats);

  if (languageCount >= 10) {
    return "chaotic";
  } else if (languageCount >= 5) {
    return `multi:${languageCount}`;
  } else if (languageCount >= 3) {
    return `multi:${languageCount}`;
  } else {
    return "mono";
  }
}

/**
 * 实验性项目比例分析
 */
export function analyzeExperimentalRatio(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const repos = [
    ...(extendedData.recentRepositories || []),
    ...(extendedData.popularRepositories || []),
  ];

  if (repos.length === 0) {
    return "low";
  }

  const experimentalKeywords = [
    "experimental",
    "experiment",
    "test",
    "testing",
    "sandbox",
    "demo",
    "poc",
    "prototype",
    "playground",
    "learning",
    "practice",
    "study",
  ];

  const experimentalCount = repos.filter((repo) => {
    const name = (repo.name || "").toLowerCase();
    const desc = (repo.description || "").toLowerCase();
    return experimentalKeywords.some(
      (keyword) => name.includes(keyword) || desc.includes(keyword)
    );
  }).length;

  const ratio = experimentalCount / repos.length;

  if (ratio > 0.4) {
    return "high";
  } else if (ratio > 0.15) {
    return "moderate";
  } else {
    return "low";
  }
}

/**
 * Star/Follower 比率分析
 */
export function analyzeStarToFollowerRatio(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const totalStars = userData.totalStars || 0;
  const followers = userData.followers || 0;

  if (followers === 0 && totalStars === 0) {
    return "stealthy";
  }

  if (followers === 0) {
    return totalStars > 10 ? "asymmetrical" : "stealthy";
  }

  const ratio = totalStars / followers;

  if (ratio > 5) {
    return "asymmetrical";
  } else if (ratio > 0.5 && totalStars > 50) {
    return "popular";
  } else {
    return "stealthy";
  }
}

/**
 * 项目类型分析
 *
 * 注意：此函数签名将在分析管道中更新，接收 repositoryResults 和 computationService
 * 当前保留降级逻辑以保持兼容性
 */
export function analyzeProjectType(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  // 降级逻辑：基于语言和仓库特征推断（后续将被新逻辑替换）
  const topLanguages = getTopLanguageNames(userData.languageStats, 3).map(
    (lang) => lang.toLowerCase()
  );

  // 基于主要语言推断项目类型
  if (
    topLanguages.includes("javascript") ||
    topLanguages.includes("typescript")
  ) {
    return "web_application";
  } else if (topLanguages.includes("python")) {
    return "data_science";
  } else if (topLanguages.includes("java") || topLanguages.includes("kotlin")) {
    return "mobile_application";
  } else if (topLanguages.includes("go") || topLanguages.includes("rust")) {
    return "cli_tool";
  } else if (topLanguages.includes("c") || topLanguages.includes("c++")) {
    return "desktop_application";
  } else {
    return "experimental";
  }
}

/**
 * 开源贡献分析
 */
export function analyzeOpenSourceContribution(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const stars = userData.totalStars || 0;
  const repos = userData.publicRepos || 0;
  const prs = userData.pullRequests || 0;
  const commits = userData.commits || 0;

  // 计算影响力评分 (0-100)
  const impactScore = Math.min(
    100,
    Math.round(
      Math.log10(stars + 1) * 15 +
        Math.log10(repos + 1) * 10 +
        Math.log10(prs + 1) * 20 +
        Math.log10(commits + 1) * 10
    )
  );

  // 计算贡献等级 (1-5)
  let level = 1;
  if (impactScore >= 80) level = 5;
  else if (impactScore >= 60) level = 4;
  else if (impactScore >= 40) level = 3;
  else if (impactScore >= 20) level = 2;

  return `${stars}★ ${repos}repos ${prs}PRs, impact_score: ${impactScore}, level: ${level}`;
}

/**
 * 最大连续提交天数分析
 */
export function analyzeMaxConsecutiveDays(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = extendedData.commits;

  if (!commits || commits.length === 0) {
    return "insufficient_data";
  }

  // 提取所有提交日期（UTC格式），去重并按日期排序
  const dateSet = new Set<string>();
  for (const commit of commits) {
    if (commit.author?.date) {
      const dateStr = new Date(commit.author.date).toISOString().split("T")[0];
      dateSet.add(dateStr);
    }
  }

  const dates = Array.from(dateSet).sort();

  if (dates.length === 0) {
    return "insufficient_data";
  }

  if (dates.length === 1) {
    return "1";
  }

  // 计算最大连续天数
  let maxConsecutive = 1;
  let currentConsecutive = 1;

  for (let i = 1; i < dates.length; i++) {
    const prevDate = new Date(dates[i - 1]);
    const currDate = new Date(dates[i]);
    const daysDiff = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (daysDiff === 1) {
      currentConsecutive++;
      maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
    } else {
      currentConsecutive = 1;
    }
  }

  return String(maxConsecutive);
}

/**
 * 累计提交最多的前三个仓库分析
 */
export function analyzeTopRepositories(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = extendedData.commits;

  if (!commits || commits.length === 0) {
    return "[]";
  }

  // 按仓库分组统计提交数
  const repoCounts = new Map<string, number>();
  for (const commit of commits) {
    if (commit.repository) {
      const count = repoCounts.get(commit.repository) || 0;
      repoCounts.set(commit.repository, count + 1);
    }
  }

  // 按提交数降序排序，取前3个
  const sortedRepos = Array.from(repoCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([repository, commits]) => ({ repository, commits }));

  return JSON.stringify(sortedRepos);
}

/**
 * 最长休息期分析
 */
export function analyzeLongestBreak(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = extendedData.commits;

  if (!commits || commits.length < 2) {
    return "insufficient_data";
  }

  // 提取所有提交日期（UTC格式），去重并按日期排序
  const dateSet = new Set<string>();
  for (const commit of commits) {
    if (commit.author?.date) {
      const dateStr = new Date(commit.author.date).toISOString().split("T")[0];
      dateSet.add(dateStr);
    }
  }

  const dates = Array.from(dateSet).sort();

  if (dates.length < 2) {
    return "insufficient_data";
  }

  // 计算相邻日期间隔，返回最大值
  let maxBreak = 0;

  for (let i = 1; i < dates.length; i++) {
    const prevDate = new Date(dates[i - 1]);
    const currDate = new Date(dates[i]);
    const daysDiff = Math.round(
      (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    maxBreak = Math.max(maxBreak, daysDiff);
  }

  return String(maxBreak);
}

/**
 * Aggregate weekly line changes from code_frequency (preferred) or legacy contributors.
 */
function aggregateWeeklyLineStatsFromRepo(
  repoStats: TimeStatsData
): Map<number, { added: number; deleted: number }> {
  const weekMap = new Map<number, { added: number; deleted: number }>();

  if (Array.isArray(repoStats.codeFrequency) && repoStats.codeFrequency.length > 0) {
    for (const week of repoStats.codeFrequency) {
      if (!Array.isArray(week) || week.length < 3) {
        continue;
      }
      const [weekTimestamp, added, deleted] = week;
      const existing = weekMap.get(weekTimestamp) || { added: 0, deleted: 0 };
      weekMap.set(weekTimestamp, {
        added: existing.added + (added || 0),
        deleted: existing.deleted + (deleted || 0),
      });
    }
    return weekMap;
  }

  const contributors = Array.isArray(repoStats.contributors)
    ? repoStats.contributors
    : [];

  for (const contributor of contributors) {
    if (!contributor.weeks?.length) {
      continue;
    }

    for (const week of contributor.weeks) {
      const weekTimestamp = week.w;
      const existing = weekMap.get(weekTimestamp) || { added: 0, deleted: 0 };
      weekMap.set(weekTimestamp, {
        added: existing.added + (week.a || 0),
        deleted: existing.deleted + (week.d || 0),
      });
    }
  }

  return weekMap;
}

function repoHasLineStats(repoStats: TimeStatsData): boolean {
  if (Array.isArray(repoStats.codeFrequency) && repoStats.codeFrequency.length > 0) {
    return true;
  }

  const contributors = Array.isArray(repoStats.contributors)
    ? repoStats.contributors
    : [];

  return contributors.some((contributor) => Array.isArray(contributor.weeks));
}

/**
 * Returns true when timeStats contains weekly line-change data.
 */
function hasLineStatsData(
  timeStats: GitHubExtendedData["timeStats"]
): boolean {
  if (!timeStats?.length) {
    return false;
  }

  return timeStats.some(repoHasLineStats);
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

function analyzeBusiestDayFromCommits(
  commits: CommitDetailData[]
): string | null {
  if (!commits.length) {
    return null;
  }

  const dayMap = new Map<string, number>();

  for (const commit of commits) {
    const date = commit.author?.date || commit.committer?.date;
    if (!date) continue;
    const dateStr = date.split("T")[0];
    dayMap.set(dateStr, (dayMap.get(dateStr) ?? 0) + 1);
  }

  if (dayMap.size === 0) {
    return null;
  }

  let busiestDate = "";
  let maxCommits = 0;

  for (const [date, count] of dayMap.entries()) {
    if (count > maxCommits) {
      maxCommits = count;
      busiestDate = date;
    }
  }

  return JSON.stringify({
    date: busiestDate,
    commits: maxCommits,
  });
}

function analyzeWeeklyCodeTrendFromCommits(
  commits: CommitDetailData[]
): string | null {
  if (!commits.length) {
    return null;
  }

  const weekMap = new Map<string, number>();

  for (const commit of commits) {
    const date = commit.author?.date || commit.committer?.date;
    if (!date) continue;
    const week = getIsoWeekStart(date);
    weekMap.set(week, (weekMap.get(week) ?? 0) + 1);
  }

  const trend = Array.from(weekMap.entries())
    .map(([week, commitCount]) => ({ week, commits: commitCount }))
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-52);

  if (trend.length === 0) {
    return null;
  }

  return JSON.stringify(trend);
}

export function resolveTimeDependentDataSource(
  itemName: "busiest_day" | "weekly_code_trend",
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

  if (itemName === "weekly_code_trend") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const first = parsed[0] as Record<string, unknown>;
        if ("commits" in first && !("added" in first)) {
          return "commits";
        }
        if ("added" in first || "deleted" in first || "net" in first) {
          return "time_stats";
        }
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  if (hasCommitActivityDays(extendedData.timeStats)) {
    return "time_stats";
  }

  if (extendedData.commits?.length) {
    return "commits";
  }

  return undefined;
}

/**
 * 累计代码量分析
 */
export function analyzeTotalLinesOfCode(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData.timeStats;

  if (!timeStats || timeStats.length === 0) {
    return "requires_time_stats";
  }

  let totalAdded = 0;
  let totalDeleted = 0;
  let hasLineStats = false;

  for (const repoStats of timeStats) {
    if (!repoHasLineStats(repoStats)) {
      continue;
    }

    hasLineStats = true;
    const weekMap = aggregateWeeklyLineStatsFromRepo(repoStats);
    for (const { added, deleted } of weekMap.values()) {
      totalAdded += added;
      totalDeleted += deleted;
    }
  }

  if (!hasLineStats) {
    return "requires_time_stats";
  }

  const net = totalAdded - totalDeleted;

  return JSON.stringify({
    added: totalAdded,
    deleted: totalDeleted,
    net: net,
  });
}

/**
 * 52 周代码趋势分析
 */
export function analyzeWeeklyCodeTrend(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData.timeStats;

  if (!timeStats || timeStats.length === 0) {
    const commitsTrend = analyzeWeeklyCodeTrendFromCommits(extendedData.commits);
    return commitsTrend ?? "requires_time_stats";
  }

  if (!hasLineStatsData(timeStats)) {
    const commitsTrend = analyzeWeeklyCodeTrendFromCommits(extendedData.commits);
    return commitsTrend ?? "requires_time_stats";
  }

  const weekMap = new Map<number, { added: number; deleted: number }>();

  for (const repoStats of timeStats) {
    const repoWeekMap = aggregateWeeklyLineStatsFromRepo(repoStats);
    for (const [weekTimestamp, data] of repoWeekMap.entries()) {
      const existing = weekMap.get(weekTimestamp) || { added: 0, deleted: 0 };
      weekMap.set(weekTimestamp, {
        added: existing.added + data.added,
        deleted: existing.deleted + data.deleted,
      });
    }
  }

  // 转换为数组并按周时间戳升序排序
  const trend = Array.from(weekMap.entries())
    .map(([weekTimestamp, data]) => {
      const added = data.added;
      const deleted = data.deleted;
      const net = added - deleted;
      return {
        week: new Date(weekTimestamp * 1000).toISOString().split("T")[0],
        weekTimestamp: weekTimestamp,
        added: added,
        deleted: deleted,
        net: net,
      };
    })
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-52);

  if (trend.length === 0) {
    return "requires_time_stats";
  }

  return JSON.stringify(trend);
}

/**
 * 最近 12 个月代码量统计
 */
export function analyzeMonthlyCodeStats(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData.timeStats;

  if (!timeStats || timeStats.length === 0) {
    return "requires_time_stats";
  }

  if (!hasLineStatsData(timeStats)) {
    return "requires_time_stats";
  }

  const monthMap = new Map<string, { added: number; deleted: number }>();

  for (const repoStats of timeStats) {
    const weekMap = aggregateWeeklyLineStatsFromRepo(repoStats);
    for (const [weekTimestamp, data] of weekMap.entries()) {
      const date = new Date(weekTimestamp * 1000);
      const monthStr = `${date.getUTCFullYear()}-${String(
        date.getUTCMonth() + 1
      ).padStart(2, "0")}`;

      const existing = monthMap.get(monthStr) || { added: 0, deleted: 0 };
      monthMap.set(monthStr, {
        added: existing.added + data.added,
        deleted: existing.deleted + data.deleted,
      });
    }
  }

  // 转换为数组，按月份升序排序，并计算 net
  const allStats = Array.from(monthMap.entries())
    .map(([month, data]) => ({
      month,
      added: data.added,
      deleted: data.deleted,
      net: data.added - data.deleted,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));

  if (allStats.length === 0) {
    return "requires_time_stats";
  }

  // 找到第一个非0的月份（只考虑 added > 0）
  const firstNonZeroIndex = allStats.findIndex((stat) => stat.added > 0);
  if (firstNonZeroIndex === -1) {
    return "requires_time_stats";
  }

  // 获取第一个非0月份和最新月份
  const firstNonZeroMonth = allStats[firstNonZeroIndex].month;
  const latestMonth = allStats[allStats.length - 1].month;

  // 解析月份并创建数据映射
  const [firstYear, firstMonthNum] = firstNonZeroMonth.split("-").map(Number);
  const [latestYear, latestMonthNum] = latestMonth.split("-").map(Number);
  const statsMap = new Map(allStats.map((stat) => [stat.month, stat]));

  // 生成从第一个非0月份到最新月份的所有月份，并填充数据
  const stats: Array<{
    month: string;
    added: number;
    deleted: number;
    net: number;
  }> = [];
  const currentDate = new Date(firstYear, firstMonthNum - 1, 1);
  const latestDate = new Date(latestYear, latestMonthNum - 1, 1);

  while (currentDate <= latestDate) {
    const monthStr = `${currentDate.getFullYear()}-${String(
      currentDate.getMonth() + 1
    ).padStart(2, "0")}`;
    const data = statsMap.get(monthStr) || {
      added: 0,
      deleted: 0,
      net: 0,
    };
    stats.push({ month: monthStr, ...data });
    currentDate.setMonth(currentDate.getMonth() + 1);
  }

  const limitedStats = stats.length > 12 ? stats.slice(-12) : stats;

  return JSON.stringify(limitedStats);
}

/**
 * 最繁忙的一天分析
 */
export function analyzeBusiestDay(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const timeStats = extendedData.timeStats;

  if (!timeStats || timeStats.length === 0) {
    const commitsResult = analyzeBusiestDayFromCommits(extendedData.commits);
    return commitsResult ?? "requires_time_stats";
  }

  // 使用Map按日期聚合提交数
  const dayMap = new Map<string, number>();
  let hasValidData = false;

  // 遍历所有仓库的commitActivity数据
  for (const repoStats of timeStats) {
    // 确保 commitActivity 是数组（处理向后兼容：可能是对象）
    const commitActivity = Array.isArray(repoStats.commitActivity)
      ? repoStats.commitActivity
      : [];

    for (const week of commitActivity) {
      if (week.days && Array.isArray(week.days) && week.days.length === 7) {
        const weekStartTimestamp = week.week;
        const weekStartDate = new Date(weekStartTimestamp * 1000);

        // 遍历一周的每一天（周日-周六，索引0-6）
        for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
          const commits = week.days[dayIndex] || 0;
          if (commits > 0) {
            // 计算具体日期：weekStartDate是周日，dayIndex是偏移天数
            const dayDate = new Date(weekStartDate);
            dayDate.setUTCDate(weekStartDate.getUTCDate() + dayIndex);
            const dateStr = dayDate.toISOString().split("T")[0];

            const existing = dayMap.get(dateStr) || 0;
            dayMap.set(dateStr, existing + commits);
            hasValidData = true;
          }
        }
      }
    }
  }

  // 如果 timeStats 存在但没有任何有效的 commitActivity 数据，尝试 commits 降级
  if (!hasValidData || dayMap.size === 0) {
    const commitsResult = analyzeBusiestDayFromCommits(extendedData.commits);
    return commitsResult ?? "requires_time_stats";
  }

  let busiestDate = "";
  let maxCommits = 0;

  for (const [date, commits] of dayMap.entries()) {
    if (commits > maxCommits) {
      maxCommits = commits;
      busiestDate = date;
    }
  }

  return JSON.stringify({
    date: busiestDate,
    commits: maxCommits,
  });
}

/**
 * 算法分析器映射
 */
export const ALGORITHM_ANALYZERS: Record<
  AnalysisItemName,
  ((userData: UserData, extendedData: GitHubExtendedData) => string) | null
> = {
  commit_density: analyzeCommitDensity,
  commit_consistency: analyzeCommitConsistency,
  commit_activity_type: analyzeCommitActivityType,
  active_hours: analyzeActiveHours,
  weekend_dev: analyzeWeekendDev,
  long_pause_gaps: analyzeLongPauseGaps,
  language_diversity: analyzeLanguageDiversity,
  experimental_ratio: analyzeExperimentalRatio,
  star_to_follower_ratio: analyzeStarToFollowerRatio,
  project_type: analyzeProjectType, // 注意：将在分析管道中更新为使用新的运行时计算服务
  open_source_contribution: analyzeOpenSourceContribution,
  max_consecutive_days: analyzeMaxConsecutiveDays,
  top_repositories: analyzeTopRepositories,
  longest_break: analyzeLongestBreak,
  total_lines_of_code: analyzeTotalLinesOfCode,
  weekly_code_trend: analyzeWeeklyCodeTrend,
  monthly_code_stats: analyzeMonthlyCodeStats,
  busiest_day: analyzeBusiestDay,
  // LLM 分析项设为 null
  personality_analysis: null,
  tech_stack_list: null,
};
