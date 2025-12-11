/**
 * 开源贡献分析器
 * 提供量化的开源贡献指标分析
 */

import type { AnalyzerInput, AnalysisItem, AnalysisItemName } from "@/types";
import type { UserData } from "@/types";
import type { CommitDetailData, GitHubExtendedData } from "@/types";
import analyzerMapConfig from "@/docs/v6/analyzer-map.json";

interface AnalyzerMapItem {
  source: string;
  extractor: string;
  requiresLLM: boolean;
  values: string[];
}

interface ContributionMetrics {
  totalStars: number;
  publicRepos: number;
  pullRequests: number;
  totalCommits: number;
  impactScore: number;
  contributionLevel: number;
  commitStreak: number;
}

export class OpenSourceContributionAnalyzer {
  /**
   * 分析开源贡献指标
   */
  async analyzeOpenSourceContribution(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { userData, extendedData } = input;

      // 提取基础数据
      const metrics = this.extractContributionMetrics(userData, extendedData);

      // 计算衍生指标
      const enhancedMetrics = this.calculateDerivedMetrics(metrics);

      // 生成主要输出格式
      const primaryValue = this.formatContribution(enhancedMetrics, "primary");

      return {
        name: itemName,
        value: primaryValue,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          ...enhancedMetrics,
          alternativeFormats: {
            detailed: this.formatContribution(enhancedMetrics, "detailed"),
            score: this.formatContribution(enhancedMetrics, "score"),
            level: this.formatContribution(enhancedMetrics, "level"),
          },
        },
        metadata: {
          processingTime: Date.now() - startTime,
          dataCompleteness: this.calculateDataCompleteness(enhancedMetrics),
        },
      };
    } catch (error) {
      return this.createErrorResult(itemName, itemConfig, error);
    }
  }

  /**
   * 提取贡献指标数据
   */
  private extractContributionMetrics(
    userData: UserData,
    extendedData: GitHubExtendedData
  ): ContributionMetrics {
    const totalStars = userData.totalStars || 0;
    const publicRepos = userData.publicRepos || 0;
    const pullRequests = userData.pullRequests || 0;
    const totalCommits = extendedData.commits?.length || 0;

    // 计算提交连续天数
    const commitStreak = this.calculateCommitStreak(extendedData.commits || []);

    return {
      totalStars,
      publicRepos,
      pullRequests,
      totalCommits,
      impactScore: 0, // 将在 calculateDerivedMetrics 中计算
      contributionLevel: 0, // 将在 calculateDerivedMetrics 中计算
      commitStreak,
    };
  }

  /**
   * 计算衍生指标
   */
  private calculateDerivedMetrics(
    metrics: ContributionMetrics
  ): ContributionMetrics {
    // 计算影响力评分 (0-100)
    const impactScore = this.calculateImpactScore(metrics);

    // 计算贡献等级 (1-5)
    const contributionLevel = this.calculateContributionLevel(impactScore);

    return {
      ...metrics,
      impactScore,
      contributionLevel,
    };
  }

  /**
   * 计算影响力评分
   */
  private calculateImpactScore(metrics: ContributionMetrics): number {
    const { totalStars, publicRepos, pullRequests } = metrics;

    // 权重分配：Stars 50%, Repos 25%, PRs 25%
    const starsScore = Math.min((totalStars / 1000) * 50, 50); // 1000 stars = 50分
    const reposScore = Math.min((publicRepos / 20) * 25, 25); // 20 repos = 25分
    const prsScore = Math.min((pullRequests / 100) * 25, 25); // 100 PRs = 25分

    const totalScore = starsScore + reposScore + prsScore;
    return Math.round(Math.min(totalScore, 100));
  }

  /**
   * 计算贡献等级
   */
  private calculateContributionLevel(impactScore: number): number {
    if (impactScore >= 81) return 5;
    if (impactScore >= 61) return 4;
    if (impactScore >= 41) return 3;
    if (impactScore >= 21) return 2;
    return 1;
  }

  /**
   * 计算提交连续天数
   */
  private calculateCommitStreak(commits: CommitDetailData[]): number {
    if (!commits || commits.length === 0) return 0;

    const commitDates = commits
      .map((commit) => new Date(commit.author.date))
      .sort((a, b) => a.getTime() - b.getTime());

    const uniqueDays = new Set(
      commitDates.map((date) => date.toISOString().split("T")[0])
    );

    const sortedDays = Array.from(uniqueDays).sort();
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

  /**
   * 格式化数字显示
   */
  private formatNumber(num: number): string {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
    return num.toString();
  }

  /**
   * 格式化贡献指标 - 支持多种格式
   */
  private formatContribution(
    metrics: ContributionMetrics,
    format: "primary" | "detailed" | "score" | "level"
  ): string {
    switch (format) {
      case "primary":
        const stars = this.formatNumber(metrics.totalStars);
        return `${stars}★ ${metrics.publicRepos}repos ${metrics.pullRequests}PRs`;
      case "detailed":
        return `${metrics.totalCommits}commits ${metrics.commitStreak}days`;
      case "score":
        return `impact_score: ${metrics.impactScore}`;
      case "level":
        return `contribution_level: ${metrics.contributionLevel}`;
      default:
        return "";
    }
  }

  /**
   * 计算数据完整性
   */
  private calculateDataCompleteness(metrics: ContributionMetrics): number {
    let completeness = 0;

    if (metrics.totalStars >= 0) completeness += 0.25;
    if (metrics.publicRepos >= 0) completeness += 0.25;
    if (metrics.pullRequests >= 0) completeness += 0.25;
    if (metrics.totalCommits >= 0) completeness += 0.25;

    return completeness;
  }

  /**
   * 创建错误结果
   */
  private createErrorResult(
    itemName: AnalysisItemName,
    itemConfig: AnalyzerMapItem,
    error: unknown
  ): AnalysisItem {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      name: itemName,
      value: "0★ 0repos 0PRs",
      source: itemConfig.source,
      usedLLM: false,
      rawData: {
        error: true,
        errorMessage,
      },
      metadata: {
        processingTime: 0,
        dataCompleteness: 0,
        error: errorMessage,
      },
    };
  }
}
