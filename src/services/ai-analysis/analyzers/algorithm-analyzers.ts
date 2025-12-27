/**
 * Algorithm Analyzers
 *
 * 实现 10 项算法分析器
 * 基于 GitHub 数据进行算法计算，不需要 LLM
 */

import type {
  UserData,
  GitHubExtendedData,
  RuleEngineResult,
} from "@/shared/types/core";
import type { AnalysisItemName } from "@/shared/types/ai/portrait";
import type {
  AnalysisComputationService,
  ProjectTypeResult,
} from "../../github/architecture/analysis-computation-service";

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

  const monthlyData = aggregateMonthlyDistribution(timeStats);
  const total = monthlyData.reduce((a, b) => a + b, 0);

  if (total === 0) {
    // 回退逻辑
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

  const languageCount = Object.keys(languageStats).length;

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
  const languageStats = userData.languageStats || {};
  const topLanguages = Object.entries(languageStats)
    .sort(([, a], [, b]) => (b as number) - (a as number))
    .slice(0, 3)
    .map(([lang]) => lang.toLowerCase());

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
  // LLM 分析项设为 null
  personality_analysis: null,
  tech_stack_list: null,
};
