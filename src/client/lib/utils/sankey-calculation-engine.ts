/**
 * Sankey Chart Calculation Engine
 *
 * This module provides the calculation engine for Sankey chart tooltips,
 * including caching mechanism and multi-parameter function calls.
 *
 * Features:
 * - Calculation caching to avoid repeated computations
 * - Multi-parameter function support
 * - Real-time calculation with user data
 * - Formula display generation
 */

import type { UserData } from "@/types/core/user";
import type { MultiDimensionScore } from "@/types";
import {
  calculateCodeOutputScore,
  calculateContributionConsistencyScore,
  calculateTechnicalImpactScore,
  calculateEfficiencyScore,
  calculateAccountMaturityBonus,
  calculateActiveCollaborationScore,
  calculateReviewProfessionalismScore,
  calculateCommunityEngagementScore,
  calculateCollaborationEfficiencyScore,
  calculateSocialNetworkScore,
  calculateTechnicalWorkImpactScore,
  calculateCommunityLeadershipScore,
  calculateInfluenceGrowthScore,
  calculateInfluenceQualityScore,
  calculateInfluenceSustainability,
  calculateCareerDepthScore,
  calculateTechnicalDiversityScore,
  calculateLearningActivityScore,
  calculateGrowthPotentialScore,
  calculateLearningNetworkScore,
} from "@/lib/github/score";
import {
  getMappingConfig,
  type CalculationDetail,
  type EnhancedTooltipData,
  type DataSourceToDimensionMapping,
} from "./sankey-calculation-mapping";

/**
 * 计算缓存值
 */
interface CalculationCacheValue {
  /** 计算详情 */
  calculationDetails: CalculationDetail[];
  /** 主要贡献值 */
  primaryValue: number;
  /** 总贡献值 */
  totalContribution: number;
  /** 维度总分 */
  dimensionTotal: number;
  /** 缓存时间戳 */
  cachedAt: number;
}

/**
 * 计算引擎配置
 */
interface CalculationEngineConfig {
  /** 缓存过期时间（毫秒） */
  cacheExpirationMs: number;
  /** 最大缓存大小 */
  maxCacheSize: number;
  /** 是否启用缓存 */
  enableCache: boolean;
}

// ============================================================================
// 计算引擎类
// ============================================================================

export class SankeyCalculationEngine {
  private cache: Map<string, CalculationCacheValue> = new Map();
  private config: CalculationEngineConfig;

  constructor(config: Partial<CalculationEngineConfig> = {}) {
    this.config = {
      cacheExpirationMs: 5 * 60 * 1000, // 5分钟
      maxCacheSize: 1000,
      enableCache: true,
      ...config,
    };
  }

  /**
   * 计算指定连接的详细贡献信息
   */
  async calculateConnectionDetails(
    dataSource: string,
    dimension: string,
    userData: UserData,
    scores: MultiDimensionScore
  ): Promise<EnhancedTooltipData | null> {
    // 检查缓存
    const dataVersion = userData.updatedAt?.toString() || Date.now().toString();
    const cacheKey = this.generateCacheKey(
      userData.username,
      dataSource,
      dimension,
      dataVersion
    );
    const cachedResult = this.getFromCache(cacheKey);

    if (cachedResult) {
      return this.formatTooltipData(dataSource, dimension, cachedResult);
    }

    // 获取映射配置
    const mappingConfig = getMappingConfig(dataSource, dimension);
    if (!mappingConfig) {
      return null;
    }

    // 执行计算
    const calculationDetails = await this.calculateFunctionDetails(
      mappingConfig,
      userData,
      scores
    );

    // 计算主要贡献值和总贡献值
    const primaryValue = this.calculatePrimaryValue(calculationDetails);
    const totalContribution = this.calculateTotalContribution(
      calculationDetails,
      dataSource,
      dimension
    );
    const dimensionTotal = this.getDimensionTotal(dimension, scores);

    // 缓存结果
    const cacheValue: CalculationCacheValue = {
      calculationDetails,
      primaryValue,
      totalContribution,
      dimensionTotal,
      cachedAt: Date.now(),
    };

    this.setCache(cacheKey, cacheValue);

    return this.formatTooltipData(dataSource, dimension, cacheValue);
  }

  /**
   * 计算函数详情
   */
  private async calculateFunctionDetails(
    mappingConfig: DataSourceToDimensionMapping,
    userData: UserData,
    scores: MultiDimensionScore
  ): Promise<CalculationDetail[]> {
    const details: CalculationDetail[] = [];

    for (const funcConfig of mappingConfig.calculationFunctions) {
      const contribution = await this.calculateFunctionContribution(
        funcConfig.functionName,
        funcConfig.weight,
        userData,
        scores
      );

      if (contribution > 0) {
        const currentConnection = `${mappingConfig.dataSource} → ${mappingConfig.dimension}`;
        const isPrimaryContributor =
          !funcConfig.sharedConnections ||
          funcConfig.sharedConnections.length === 0 ||
          funcConfig.sharedConnections[0] === currentConnection;

        details.push({
          functionName: funcConfig.functionName,
          weight: funcConfig.weight,
          contribution: contribution,
          formula: this.generateFormula(
            funcConfig.functionName,
            funcConfig.weight
          ),
          description: funcConfig.description,
          isPrimary: funcConfig.functionName === mappingConfig.primaryFunction,
          sharedWith: funcConfig.sharedConnections,
          isPrimaryContributor: isPrimaryContributor,
          shouldDisplay: isPrimaryContributor, // 只有主要贡献者才显示
        });
      }
    }

    return details;
  }

  /**
   * 计算单个函数的贡献值
   */
  private async calculateFunctionContribution(
    functionName: string,
    weight: number,
    userData: UserData,
    scores: MultiDimensionScore
  ): Promise<number> {
    // 根据函数名称调用相应的计算函数（使用主评分系统的函数）
    let rawScore: number;

    switch (functionName) {
      case "calculateCodeOutputScore":
        rawScore = calculateCodeOutputScore(userData.commits);
        break;
      case "calculateContributionConsistencyScore":
        rawScore = calculateContributionConsistencyScore(
          userData.contributedRepos
        );
        break;
      case "calculateTechnicalImpactScore":
        rawScore = calculateTechnicalImpactScore(userData.contributedRepos);
        break;
      case "calculateEfficiencyScore":
        rawScore = calculateEfficiencyScore(
          userData.commits,
          userData.contributedRepos
        );
        break;
      case "calculateAccountMaturityBonus":
        rawScore = calculateAccountMaturityBonus(
          userData.createdAt,
          userData.commits
        );
        break;
      case "calculateActiveCollaborationScore":
        rawScore = calculateActiveCollaborationScore(userData.pullRequests);
        break;
      case "calculateReviewProfessionalismScore":
        rawScore = calculateReviewProfessionalismScore(
          userData.reviews,
          userData.pullRequests
        );
        break;
      case "calculateCommunityEngagementScore":
        rawScore = calculateCommunityEngagementScore(userData.issues);
        break;
      case "calculateCollaborationEfficiencyScore":
        rawScore = calculateCollaborationEfficiencyScore(
          userData.pullRequests,
          userData.reviews,
          userData.issues
        );
        break;
      case "calculateSocialNetworkScore":
        rawScore = calculateSocialNetworkScore(
          userData.following,
          userData.followers
        );
        break;
      case "calculateTechnicalWorkImpactScore":
        rawScore = calculateTechnicalWorkImpactScore(userData.totalStars);
        break;
      case "calculateCommunityLeadershipScore":
        rawScore = calculateCommunityLeadershipScore(userData.followers);
        break;
      case "calculateInfluenceGrowthScore":
        rawScore = calculateInfluenceGrowthScore(
          userData.totalStars,
          userData.followers
        );
        break;
      case "calculateInfluenceQualityScore":
        rawScore = calculateInfluenceQualityScore(
          userData.totalStars,
          userData.totalForks
        );
        break;
      case "calculateInfluenceSustainabilityScore":
        rawScore = calculateInfluenceSustainability(
          userData.totalStars,
          userData.followers,
          userData.following,
          userData.createdAt
        );
        break;
      case "calculateCareerDepthScore":
        rawScore = calculateCareerDepthScore(userData.publicRepos);
        break;
      case "calculateTechnicalDiversityScore":
        rawScore = calculateTechnicalDiversityScore(
          userData.languageStats?.totalLanguages || 0,
          userData.publicRepos
        );
        break;
      case "calculateLearningActivityScore":
        rawScore = calculateLearningActivityScore(userData.publicRepos);
        break;
      case "calculateGrowthPotentialScore":
        rawScore = calculateGrowthPotentialScore(
          userData.languageStats?.totalLanguages || 0,
          userData.publicRepos
        );
        break;
      case "calculateLearningNetworkScore":
        rawScore = calculateLearningNetworkScore(
          userData.following,
          userData.createdAt
        );
        break;
      default:
        rawScore = 0;
    }

    // 应用权重
    return rawScore * weight;
  }

  /**
   * 生成公式显示
   */
  private generateFormula(functionName: string, weight: number): string {
    return `${functionName} × ${(weight * 100).toFixed(1)}%`;
  }

  /**
   * 计算主要贡献值
   */
  private calculatePrimaryValue(
    calculationDetails: CalculationDetail[]
  ): number {
    const primaryDetail = calculationDetails.find((detail) => detail.isPrimary);
    return primaryDetail ? primaryDetail.contribution : 0;
  }

  /**
   * 计算总贡献值（排除共享公式的重复计算）
   */
  private calculateTotalContribution(
    calculationDetails: CalculationDetail[],
    dataSource: string,
    dimension: string
  ): number {
    return calculationDetails.reduce((total, detail) => {
      // 如果是共享公式，需要检查是否为当前连接的主要贡献者
      if (detail.sharedWith && detail.sharedWith.length > 0) {
        const currentConnection = `${dataSource} → ${dimension}`;

        // 检查当前连接是否为主要贡献者（通常是第一个在sharedConnections中的连接）
        const isPrimaryConnection = detail.sharedWith[0] === currentConnection;

        // 只有主要贡献者才计入总分
        return isPrimaryConnection ? total + detail.contribution : total;
      }

      // 非共享公式直接计入总分
      return total + detail.contribution;
    }, 0);
  }

  /**
   * 获取维度总分
   */
  private getDimensionTotal(
    dimension: string,
    scores: MultiDimensionScore
  ): number {
    switch (dimension) {
      case "Code Architect":
        return scores.commitScore;
      case "Community Builder":
        return scores.collaborationScore;
      case "Open Source Pioneer":
        return scores.influenceScore;
      case "Innovation Explorer":
        return scores.explorationScore;
      default:
        return 0;
    }
  }

  /**
   * 格式化 Tooltip 数据
   */
  private formatTooltipData(
    dataSource: string,
    dimension: string,
    cacheValue: CalculationCacheValue
  ): EnhancedTooltipData {
    const contributionPercentage =
      cacheValue.dimensionTotal > 0
        ? (cacheValue.totalContribution / cacheValue.dimensionTotal) * 100
        : 0;

    return {
      source: dataSource,
      target: dimension,
      primaryValue: cacheValue.primaryValue,
      totalContribution: cacheValue.totalContribution,
      calculationDetails: cacheValue.calculationDetails,
      dimensionTotal: cacheValue.dimensionTotal,
      contributionPercentage,
    };
  }

  /**
   * 生成缓存键
   */
  private generateCacheKey(
    userId: string,
    dataSource: string,
    dimension: string,
    dataVersion: string
  ): string {
    return `${userId}:${dataSource}:${dimension}:${dataVersion}`;
  }

  /**
   * 从缓存获取数据
   */
  private getFromCache(cacheKey: string): CalculationCacheValue | null {
    if (!this.config.enableCache) return null;

    const cached = this.cache.get(cacheKey);
    if (!cached) return null;

    // 检查是否过期
    if (Date.now() - cached.cachedAt > this.config.cacheExpirationMs) {
      this.cache.delete(cacheKey);
      return null;
    }

    return cached;
  }

  /**
   * 设置缓存
   */
  private setCache(cacheKey: string, value: CalculationCacheValue): void {
    if (!this.config.enableCache) return;

    // 检查缓存大小
    if (this.cache.size >= this.config.maxCacheSize) {
      // 删除最旧的缓存项
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(cacheKey, value);
  }

  /**
   * 清理缓存
   */
  public clearCache(): void {
    this.cache.clear();
  }

  /**
   * 获取缓存统计信息
   */
  public getCacheStats(): { size: number; maxSize: number; hitRate: number } {
    return {
      size: this.cache.size,
      maxSize: this.config.maxCacheSize,
      hitRate: 0, // TODO: 实现命中率统计
    };
  }
}

// ============================================================================
// 单例实例
// ============================================================================

export const sankeyCalculationEngine = new SankeyCalculationEngine();
