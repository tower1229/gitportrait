/**
 * 技术栈和语言分析器
 * 处理语言多样性、框架专注度、实验性比例等分析
 */

import type {
  AnalyzerInput,
  AnalysisItem,
  AnalysisItemName,
} from '@/types';
import type { RepositoryDetailData } from '@/types';
import analyzerMapConfig from "@/docs/v6/analyzer-map.json";

interface AnalyzerMapItem {
  source: string;
  extractor: string;
  requiresLLM: boolean;
  values: string[];
}

export class TechStackAnalyzers {
  /**
   * 分析语言多样性
   */
  async analyzeLanguageDiversity(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { userData } = input;
      const languageStats = userData.languageStats;

      if (
        !languageStats ||
        !languageStats.languages ||
        languageStats.languages.length === 0
      ) {
        return this.createErrorResult(itemName, itemConfig, "缺少语言统计数据");
      }

      const languages = languageStats.languages.map((lang) => lang.language);
      const languageCount = languages.length;

      let value: string;

      if (languageCount === 1) {
        value = "mono";
      } else if (languageCount <= 3) {
        value = "multi:3";
      } else if (languageCount <= 5) {
        value = "multi:5";
      } else {
        value = "chaotic";
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: { languageCount, languages: languages.slice(0, 10) },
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
   * 分析实验性比例
   */
  async analyzeExperimentalRatio(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { extendedData } = input;
      const repositories = [
        ...(extendedData.recentRepositories || []),
        ...(extendedData.popularRepositories || []),
      ];

      if (!repositories || repositories.length === 0) {
        return this.createErrorResult(itemName, itemConfig, "缺少仓库数据");
      }

      const experimentalCount = this.countExperimentalRepos(repositories);
      const totalRepos = repositories.length;
      const experimentalRatio = experimentalCount / totalRepos;

      let value: string;

      if (experimentalRatio < 0.3) {
        value = "low";
      } else if (experimentalRatio < 0.6) {
        value = "moderate";
      } else {
        value = "high";
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: { experimentalCount, totalRepos, experimentalRatio },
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
   * 分析星标与关注者比例
   */
  async analyzeStarToFollowerRatio(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();
    const itemConfig = (analyzerMapConfig as Record<string, AnalyzerMapItem>)[
      itemName
    ];

    try {
      const { userData } = input;
      const totalStars = userData.totalStars || 0;
      const followers = userData.followers || 0;

      let value: string;

      if (followers === 0) {
        value = totalStars > 0 ? "stealthy" : "asymmetrical";
      } else {
        const ratio = totalStars / followers;

        if (ratio < 2) {
          value = "popular";
        } else if (ratio < 10) {
          value = "stealthy";
        } else {
          value = "asymmetrical";
        }
      }

      return {
        name: itemName,
        value,
        source: itemConfig.source,
        usedLLM: false,
        rawData: {
          totalStars,
          followers,
          ratio: followers > 0 ? totalStars / followers : 0,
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

  private countExperimentalRepos(repositories: RepositoryDetailData[]): number {
    let experimentalCount = 0;

    for (const repo of repositories) {
      try {
        const name = (repo.name || "").toLowerCase();
        const description = (repo.description || "").toLowerCase();
        const topics = (repo.topics || []).map((t: string) => t.toLowerCase());

        const experimentalKeywords = [
          "test",
          "demo",
          "example",
          "playground",
          "experiment",
          "prototype",
          "poc",
          "trial",
          "sample",
          "learning",
          "tutorial",
          "practice",
        ];

        const isExperimental = experimentalKeywords.some(
          (keyword) =>
            name.includes(keyword) ||
            description.includes(keyword) ||
            topics.includes(keyword)
        );

        if (isExperimental) {
          experimentalCount++;
        }
      } catch (error) {
        console.error("分析仓库实验性失败:", error);
      }
    }

    return experimentalCount;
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
