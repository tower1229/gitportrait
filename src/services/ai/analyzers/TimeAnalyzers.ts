/**
 * 时间相关分析器
 * 处理活跃时间、周末开发等时间模式分析
 */

import type {
  AnalyzerInput,
  AnalysisItem,
  AnalysisItemName,
} from '@/types';
import analyzerMapConfig from "@/docs/v6/analyzer-map.json";

interface AnalyzerMapItem {
  source: string;
  extractor: string;
  requiresLLM: boolean;
  values: string[];
}

export class TimeAnalyzers {
  /**
   * 分析活跃时间
   * 展示具体的活跃时间段和总活跃时长
   */
  async analyzeActiveHours(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    // 尽早报错：参数校验在函数开头
    if (
      !input.extendedData.timeStats ||
      input.extendedData.timeStats.length === 0
    ) {
      throw new Error(
        "时间统计数据不存在。" +
          "原因：数据获取阶段未完成时间统计分析。" +
          "解决方案：检查 GitHub timeStats 数据获取流程"
      );
    }

    const hourlyCommits = this.calculateHourlyCommits(
      input.extendedData.timeStats
    );
    const analysis = this.analyzeTimeDistribution(hourlyCommits);
    const value = this.formatActiveHoursValue(analysis);

    return {
      name: itemName,
      value,
      source: itemConfig.source,
      usedLLM: false,
      rawData: {
        hourlyCommits,
        ...analysis,
      },
      metadata: {
        processingTime: Date.now() - startTime,
        dataCompleteness: 1.0,
      },
    };
  }

  /**
   * 分析周末开发
   */
  async analyzeWeekendDev(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { extendedData } = input;
      const timeStatsData = extendedData.timeStats;

      if (!timeStatsData || timeStatsData.length === 0) {
        return this.createErrorResult(itemName, itemConfig, "缺少时间统计数据");
      }

      // day: 0=Sunday, 1=Monday, ..., 6=Saturday
      const weekdayCommits = new Array(7).fill(0);

      timeStatsData.forEach((repoStats) => {
        if (repoStats.punchCard) {
          repoStats.punchCard.forEach(
            ([day, , commits]: [number, number, number]) => {
              weekdayCommits[day] += commits;
            }
          );
        }
      });

      const weekendCommits = weekdayCommits[0] + weekdayCommits[6]; // Sunday + Saturday
      const weekdayCommitsTotal = weekdayCommits
        .slice(1, 6)
        .reduce((sum, commits) => sum + commits, 0);
      const totalCommits = weekendCommits + weekdayCommitsTotal;

      let value: string;

      if (totalCommits === 0) {
        value = "no";
      } else {
        const weekendRatio = weekendCommits / totalCommits;

        if (weekendRatio > 0.7) {
          value = "only_weekends";
        } else if (weekendRatio > 0.3) {
          value = "yes";
        } else {
          value = "no";
        }
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          weekendCommits,
          weekdayCommitsTotal,
          weekendRatio: weekendCommits / Math.max(totalCommits, 1),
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
   * 计算每小时提交分布
   */
  private calculateHourlyCommits(timeStatsData: any[]): number[] {
    const hourlyCommits = new Array(24).fill(0);

    timeStatsData.forEach((repoStats) => {
      if (repoStats.punchCard) {
        repoStats.punchCard.forEach(
          ([, hour, commits]: [number, number, number]) => {
            hourlyCommits[hour] += commits;
          }
        );
      }
    });

    return hourlyCommits;
  }

  /**
   * 分析时间分布模式
   */
  private analyzeTimeDistribution(hourlyCommits: number[]) {
    const totalCommits = hourlyCommits.reduce(
      (sum, commits) => sum + commits,
      0
    );

    if (totalCommits === 0) {
      throw new Error("提交数据为空，无法分析活跃时间");
    }

    const avgCommits = totalCommits / 24;
    const threshold = avgCommits * 0.5;

    // 找出活跃时间段
    const activeHours = this.findActiveTimeSegments(hourlyCommits, threshold);
    const primaryPeak = this.findPrimaryPeak(hourlyCommits);
    const totalActiveHours = hourlyCommits.filter(
      (commits) => commits > threshold
    ).length;

    return {
      primaryPeak,
      activeHours,
      totalActiveHours,
      pattern: this.classifyPattern(activeHours, totalActiveHours),
    };
  }

  /**
   * 找出连续的活跃时间段
   */
  private findActiveTimeSegments(hourlyCommits: number[], threshold: number) {
    const segments: Array<{ start: number; end: number; intensity: number }> =
      [];
    let currentStart = -1;

    for (let hour = 0; hour < 24; hour++) {
      const isActive = hourlyCommits[hour] > threshold;

      if (isActive && currentStart === -1) {
        currentStart = hour;
      } else if (!isActive && currentStart !== -1) {
        const intensity = this.calculateSegmentIntensity(
          hourlyCommits,
          currentStart,
          hour - 1
        );
        segments.push({ start: currentStart, end: hour - 1, intensity });
        currentStart = -1;
      }
    }

    // 处理跨越午夜的情况
    if (currentStart !== -1) {
      const intensity = this.calculateSegmentIntensity(
        hourlyCommits,
        currentStart,
        23
      );
      segments.push({ start: currentStart, end: 23, intensity });
    }

    return segments.sort((a, b) => b.intensity - a.intensity);
  }

  /**
   * 找出主峰值时间
   */
  private findPrimaryPeak(hourlyCommits: number[]) {
    const maxCommits = Math.max(...hourlyCommits);
    const peakHour = hourlyCommits.indexOf(maxCommits);

    return {
      hour: peakHour,
      commits: maxCommits,
    };
  }

  /**
   * 计算时间段强度
   */
  private calculateSegmentIntensity(
    hourlyCommits: number[],
    start: number,
    end: number
  ): number {
    let total = 0;
    for (let hour = start; hour <= end; hour++) {
      total += hourlyCommits[hour];
    }
    return total / (end - start + 1);
  }

  /**
   * 分类时间模式
   */
  private classifyPattern(
    activeHours: any[],
    totalActiveHours: number
  ): string {
    if (totalActiveHours <= 4) return "concentrated";
    if (totalActiveHours >= 12) return "distributed";
    if (activeHours.length === 1) return "steady";
    return "mixed";
  }

  /**
   * 格式化活跃时间值
   */
  private formatActiveHoursValue(analysis: any): string {
    const { primaryPeak, activeHours, totalActiveHours } = analysis;

    if (activeHours.length === 0) {
      return "inactive";
    }

    // 主要活跃时间段
    const mainSegment = activeHours[0];
    const peakTime = this.formatTimeRange(mainSegment.start, mainSegment.end);

    // 总活跃时长
    const activeHoursText = `${totalActiveHours}hrs`;

    // 组合输出
    if (activeHours.length === 1) {
      return `peak: ${peakTime}, active: ${activeHoursText}`;
    } else if (activeHours.length === 2) {
      const secondSegment = activeHours[1];
      const secondTime = this.formatTimeRange(
        secondSegment.start,
        secondSegment.end
      );
      return `${this.getTimeLabel(
        mainSegment.start
      )}: ${peakTime}, ${this.getTimeLabel(
        secondSegment.start
      )}: ${secondTime}`;
    } else {
      return `peak: ${peakTime}, active: ${activeHoursText}`;
    }
  }

  /**
   * 格式化时间范围
   */
  private formatTimeRange(start: number, end: number): string {
    const formatHour = (hour: number) =>
      hour.toString().padStart(2, "0") + ":00";

    if (start === end) {
      return formatHour(start);
    }

    return `${formatHour(start)}-${formatHour(end + 1)}`;
  }

  /**
   * 获取时间段标签
   */
  private getTimeLabel(hour: number): string {
    if (hour >= 6 && hour < 12) return "morning";
    if (hour >= 12 && hour < 18) return "afternoon";
    if (hour >= 18 && hour < 22) return "evening";
    return "night";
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
