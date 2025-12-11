/**
 * 提交相关分析器
 * 处理提交密度、一致性、活跃度等分析
 */

import type {
  AnalyzerInput,
  AnalysisItem,
  AnalysisItemName,
} from '@/types';
import type { CommitDetailData } from '@/types';
import analyzerMapConfig from "@/docs/v6/analyzer-map.json";

interface AnalyzerMapItem {
  source: string;
  extractor: string;
  requiresLLM: boolean;
  values: string[];
}

export class CommitAnalyzers {
  /**
   * 分析提交密度
   */
  async analyzeCommitDensity(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { extendedData } = input;
      const commitsData = extendedData.commits;

      if (!commitsData || commitsData.length === 0) {
        return this.createErrorResult(itemName, itemConfig, "缺少提交数据");
      }

      const commitDates = this.extractCommitDates(commitsData);
      if (commitDates.length === 0) {
        return this.createErrorResult(
          itemName,
          itemConfig,
          "没有有效的提交时间"
        );
      }

      const earliestCommit = commitDates[0];
      const latestCommit = commitDates[commitDates.length - 1];
      const timeSpanMs = latestCommit.getTime() - earliestCommit.getTime();
      const totalCommits = commitsData.length;

      const timeSpanDays = Math.max(timeSpanMs / (1000 * 60 * 60 * 24), 1);
      const timeSpanWeeks = Math.max(timeSpanDays / 7, 1);
      const timeSpanMonths = Math.max(timeSpanDays / 30, 1);

      const commitsPerDay =
        Math.round((totalCommits / timeSpanDays) * 100) / 100;
      const commitsPerWeek =
        Math.round((totalCommits / timeSpanWeeks) * 10) / 10;
      const commitsPerMonth = Math.round(totalCommits / timeSpanMonths);

      const dailyStats = this.calculateDailyCommitStats(commitDates);
      const weeklyStats = this.calculateWeeklyCommitStats(commitDates);
      const monthlyStats = this.calculateMonthlyCommitStats(commitDates);

      let value: string;
      if (commitsPerDay >= 1) {
        value = `${commitsPerDay} PerDay`;
      } else if (commitsPerWeek >= 1) {
        value = `${commitsPerWeek} PerWeek`;
      } else {
        value = `${commitsPerMonth} PerMonth`;
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          totalCommits,
          timeSpan: {
            days: Math.round(timeSpanDays * 10) / 10,
            weeks: Math.round(timeSpanWeeks * 10) / 10,
            months: Math.round(timeSpanMonths * 10) / 10,
          },
          density: {
            perDay: commitsPerDay,
            perWeek: commitsPerWeek,
            perMonth: commitsPerMonth,
          },
          actualStats: {
            daily: dailyStats,
            weekly: weeklyStats,
            monthly: monthlyStats,
          },
          timeRange: {
            earliest: earliestCommit.toISOString(),
            latest: latestCommit.toISOString(),
          },
        },
        metadata: {
          processingTime: Date.now() - startTime,
          dataCompleteness: 1.0,
        },
      };
    } catch (error) {
      return this.createErrorResult(itemName, itemConfig, error);
    }
  }

  /**
   * 分析提交一致性
   */
  async analyzeCommitConsistency(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { extendedData } = input;
      const commitsData = extendedData.commits;

      if (!commitsData || commitsData.length === 0) {
        return this.createErrorResult(itemName, itemConfig, "缺少提交数据");
      }

      if (commitsData.length === 1) {
        return {
          name: itemName,
          value: "random",
          source: itemConfig.source,
          usedLLM: false,
          rawData: { singleCommit: true },
          metadata: {
            processingTime: Date.now() - startTime,
            dataCompleteness: 1.0,
          },
        };
      }

      const commitDates = this.extractCommitDates(commitsData);
      const intervals = this.calculateCommitIntervals(commitDates);

      let value: string;
      const maxStreak = this.findMaxCommitStreak(commitDates);

      if (maxStreak >= 7) {
        value = `streak: ${maxStreak} days`;
      } else {
        const avgInterval =
          intervals.reduce((sum, interval) => sum + interval, 0) /
          intervals.length;

        if (avgInterval === 0) {
          value = "random";
        } else {
          const variance =
            intervals.reduce(
              (sum, interval) => sum + Math.pow(interval - avgInterval, 2),
              0
            ) / intervals.length;
          const stdDev = Math.sqrt(variance);
          const coefficientOfVariation = stdDev / avgInterval;

          value = coefficientOfVariation < 0.8 ? "seasonal" : "random";
        }
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          intervals: intervals.slice(0, 10),
          maxStreak,
          avgInterval:
            intervals.length > 0
              ? Math.round(
                  (intervals.reduce((sum, interval) => sum + interval, 0) /
                    intervals.length) *
                    10
                ) / 10
              : 0,
        },
        metadata: {
          processingTime: Date.now() - startTime,
          dataCompleteness: 1.0,
        },
      };
    } catch (error) {
      return this.createErrorResult(itemName, itemConfig, error);
    }
  }

  /**
   * 分析提交活跃度类型
   */
  async analyzeCommitActivityType(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { extendedData } = input;
      const commitsData = extendedData.commits;

      if (!commitsData || commitsData.length === 0) {
        return this.createErrorResult(itemName, itemConfig, "缺少提交数据");
      }

      const commitDates = this.extractCommitDates(commitsData);
      const monthlyCommits = this.calculateMonthlyCommits(commitDates);

      const totalCommits = commitsData.length;
      const activeMonths = monthlyCommits.size;
      const monthlyValues = Array.from(monthlyCommits.values());

      const sortedDates = commitDates.sort((a, b) => a.getTime() - b.getTime());
      const earliestDate = sortedDates[0];
      const latestDate = sortedDates[sortedDates.length - 1];
      const timeSpanMonths = Math.max(
        Math.ceil(
          (latestDate.getTime() - earliestDate.getTime()) /
            (1000 * 60 * 60 * 24 * 30)
        ),
        1
      );

      const yearlyAverage = (totalCommits / timeSpanMonths) * 12;

      let value: string;

      if (yearlyAverage < 10) {
        value = "sporadic_updates";
      } else {
        const maxMonthlyCommits = Math.max(...monthlyValues);
        const burstRatio = maxMonthlyCommits / totalCommits;

        if (burstRatio > 0.7) {
          value = "burst_active";
        } else {
          const sortedMonths = Array.from(monthlyCommits.keys()).sort();
          const totalMonthsSpan = sortedMonths.length;

          if (totalMonthsSpan > 6) {
            const earlyMonthsCount = Math.ceil(totalMonthsSpan / 3);
            const earlyMonths = sortedMonths.slice(0, earlyMonthsCount);
            const earlyCommits = earlyMonths.reduce(
              (sum, month) => sum + (monthlyCommits.get(month) || 0),
              0
            );
            const earlyRatio = earlyCommits / totalCommits;

            if (earlyRatio > 0.6) {
              value = "early_productive";
            } else {
              const avgCommitsPerActiveMonth = totalCommits / activeMonths;
              const variance =
                monthlyValues.reduce(
                  (sum, count) =>
                    sum + Math.pow(count - avgCommitsPerActiveMonth, 2),
                  0
                ) / monthlyValues.length;
              const stdDev = Math.sqrt(variance);
              const coefficientOfVariation = stdDev / avgCommitsPerActiveMonth;

              value =
                coefficientOfVariation < 0.6 ? "steady_output" : "burst_active";
            }
          } else {
            const avgCommitsPerActiveMonth = totalCommits / activeMonths;
            const variance =
              monthlyValues.reduce(
                (sum, count) =>
                  sum + Math.pow(count - avgCommitsPerActiveMonth, 2),
                0
              ) / monthlyValues.length;
            const stdDev = Math.sqrt(variance);
            const coefficientOfVariation = stdDev / avgCommitsPerActiveMonth;

            value =
              coefficientOfVariation < 0.6 ? "steady_output" : "burst_active";
          }
        }
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          totalCommits,
          activeMonths,
          timeSpanMonths,
          yearlyAverage: Math.round(yearlyAverage * 10) / 10,
          maxMonthlyCommits: Math.max(...monthlyValues),
          burstRatio:
            Math.round((Math.max(...monthlyValues) / totalCommits) * 1000) /
            1000,
          monthlyDistribution: Object.fromEntries(
            Array.from(monthlyCommits.entries()).slice(0, 12)
          ),
        },
        metadata: {
          processingTime: Date.now() - startTime,
          dataCompleteness: 1.0,
        },
      };
    } catch (error) {
      return this.createErrorResult(itemName, itemConfig, error);
    }
  }

  /**
   * 分析长时间暂停间隔
   */
  async analyzeLongPauseGaps(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { extendedData } = input;
      const commitsData = extendedData.commits;

      if (!commitsData || commitsData.length === 0) {
        return this.createErrorResult(itemName, itemConfig, "缺少提交数据");
      }

      const commitDates = this.extractCommitDates(commitsData);
      const gaps = this.calculateCommitGaps(commitDates);

      let value: string;

      if (gaps.length === 0) {
        value = "no_gap";
      } else {
        const maxGap = Math.max(...gaps);
        const longGaps = gaps.filter((gap) => gap > 30).length;

        if (maxGap > 180) {
          value = "huge_gap";
        } else if (longGaps > gaps.length * 0.2) {
          value = "occasional";
        } else {
          value = "no_gap";
        }
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          maxGap: Math.max(...gaps, 0),
          longGapsCount: gaps.filter((gap) => gap > 30).length,
        },
        metadata: {
          processingTime: Date.now() - startTime,
          dataCompleteness: 1.0,
        },
      };
    } catch (error) {
      return this.createErrorResult(itemName, itemConfig, error);
    }
  }

  // 私有工具方法
  private extractCommitDates(commitsData: CommitDetailData[]): Date[] {
    return commitsData
      .map((commit) => new Date(commit.author.date))
      .sort((a, b) => a.getTime() - b.getTime());
  }

  private calculateCommitIntervals(commitDates: Date[]): number[] {
    const intervals = [];
    for (let i = 1; i < commitDates.length; i++) {
      const intervalMs =
        commitDates[i].getTime() - commitDates[i - 1].getTime();
      const intervalDays = intervalMs / (1000 * 60 * 60 * 24);
      intervals.push(intervalDays);
    }
    return intervals;
  }

  private calculateCommitGaps(commitDates: Date[]): number[] {
    const gaps = [];
    for (let i = 1; i < commitDates.length; i++) {
      const gapDays =
        (commitDates[i].getTime() - commitDates[i - 1].getTime()) /
        (1000 * 60 * 60 * 24);
      gaps.push(gapDays);
    }
    return gaps;
  }

  private calculateMonthlyCommits(commitDates: Date[]): Map<string, number> {
    const monthlyCommits = new Map<string, number>();
    commitDates.forEach((date) => {
      const monthKey = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;
      monthlyCommits.set(monthKey, (monthlyCommits.get(monthKey) || 0) + 1);
    });
    return monthlyCommits;
  }

  private calculateDailyCommitStats(commitDates: Date[]) {
    const dailyCommits = new Map<string, number>();
    commitDates.forEach((date) => {
      const dayKey = date.toISOString().split("T")[0];
      dailyCommits.set(dayKey, (dailyCommits.get(dayKey) || 0) + 1);
    });

    const commitCounts = Array.from(dailyCommits.values());
    const activeDays = commitCounts.length;
    const totalCommits = commitCounts.reduce((sum, count) => sum + count, 0);
    const avgCommitsPerActiveDay =
      activeDays > 0 ? Math.round((totalCommits / activeDays) * 10) / 10 : 0;
    const maxCommitsInDay =
      commitCounts.length > 0 ? Math.max(...commitCounts) : 0;

    return { activeDays, avgCommitsPerActiveDay, maxCommitsInDay };
  }

  private calculateWeeklyCommitStats(commitDates: Date[]) {
    const weeklyCommits = new Map<string, number>();
    commitDates.forEach((date) => {
      const year = date.getFullYear();
      const weekNumber = this.getISOWeekNumber(date);
      const weekKey = `${year}-W${String(weekNumber).padStart(2, "0")}`;
      weeklyCommits.set(weekKey, (weeklyCommits.get(weekKey) || 0) + 1);
    });

    const commitCounts = Array.from(weeklyCommits.values());
    const activeWeeks = commitCounts.length;
    const totalCommits = commitCounts.reduce((sum, count) => sum + count, 0);
    const avgCommitsPerActiveWeek =
      activeWeeks > 0 ? Math.round((totalCommits / activeWeeks) * 10) / 10 : 0;
    const maxCommitsInWeek =
      commitCounts.length > 0 ? Math.max(...commitCounts) : 0;

    return { activeWeeks, avgCommitsPerActiveWeek, maxCommitsInWeek };
  }

  private calculateMonthlyCommitStats(commitDates: Date[]) {
    const monthlyCommits = new Map<string, number>();
    commitDates.forEach((date) => {
      const monthKey = `${date.getFullYear()}-${String(
        date.getMonth() + 1
      ).padStart(2, "0")}`;
      monthlyCommits.set(monthKey, (monthlyCommits.get(monthKey) || 0) + 1);
    });

    const commitCounts = Array.from(monthlyCommits.values());
    const activeMonths = commitCounts.length;
    const totalCommits = commitCounts.reduce((sum, count) => sum + count, 0);
    const avgCommitsPerActiveMonth =
      activeMonths > 0
        ? Math.round((totalCommits / activeMonths) * 10) / 10
        : 0;
    const maxCommitsInMonth =
      commitCounts.length > 0 ? Math.max(...commitCounts) : 0;

    return { activeMonths, avgCommitsPerActiveMonth, maxCommitsInMonth };
  }

  private getISOWeekNumber(date: Date): number {
    const target = new Date(date.valueOf());
    const dayNumber = (date.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNumber + 3);
    const firstThursday = target.valueOf();
    target.setMonth(0, 1);
    if (target.getDay() !== 4) {
      target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7));
    }
    return 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  }

  private findMaxCommitStreak(commitDates: Date[]): number {
    if (commitDates.length <= 1) return commitDates.length;

    const commitDays = new Set<string>();
    commitDates.forEach((date) => {
      const dayString = date.toISOString().split("T")[0];
      commitDays.add(dayString);
    });

    const sortedDays = Array.from(commitDays).sort();
    if (sortedDays.length <= 1) return sortedDays.length;

    let maxStreak = 1;
    let currentStreak = 1;

    for (let i = 1; i < sortedDays.length; i++) {
      const prevDate = new Date(sortedDays[i - 1]);
      const currDate = new Date(sortedDays[i]);
      const daysDiff = Math.floor(
        (currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)
      );

      if (daysDiff === 1) {
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 1;
      }
    }

    return maxStreak;
  }

  private createErrorResult(
    itemName: AnalysisItemName,
    itemConfig: AnalyzerMapItem,
    error: unknown
  ): AnalysisItem {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      name: itemName,
      value: "error",
      source: itemConfig.source,
      usedLLM: false,
      metadata: {
        processingTime: 0,
        dataCompleteness: 0,
        error: errorMessage,
      },
    };
  }
}
