/**
 * Sankey Chart Calculation Mapping System
 *
 * This module provides the mapping configuration between data sources and dimensions,
 * enabling the calculation of detailed formula displays for Sankey chart tooltips.
 *
 * Architecture:
 * - Data sources (e.g., "Commits", "Pull Requests") → Dimensions (e.g., "Code Architect")
 * - Each mapping includes the specific calculation functions and their weights
 * - Supports the simplified display format: "子计算结果 × 权重 = 实际得分"
 */

import type { UserData } from "@/types/core/user";
import {
  COMMIT_SCORE_WEIGHTS,
  COLLABORATION_SCORE_WEIGHTS,
  INFLUENCE_SCORE_WEIGHTS,
  EXPLORATION_SCORE_WEIGHTS,
} from "@/constants/score";

// ============================================================================
// 类型定义
// ============================================================================

/**
 * 计算函数配置接口
 */
export interface CalculationFunctionConfig {
  /** 函数名称 */
  functionName: string;
  /** 函数权重 */
  weight: number;
  /** 函数描述 */
  description: string;
  /** 是否为共享函数（在多个连接中使用） */
  isShared: boolean;
  /** 共享的其他连接 */
  sharedConnections?: string[];
}

/**
 * 数据源到维度的映射配置
 */
export interface DataSourceToDimensionMapping {
  /** 数据源名称 */
  dataSource: string;
  /** 维度名称 */
  dimension: string;
  /** 计算函数配置列表 */
  calculationFunctions: CalculationFunctionConfig[];
  /** 主要计算函数（用于显示主要贡献） */
  primaryFunction: string;
  /** 总贡献值 */
  totalContribution: number;
}

/**
 * 计算详情接口
 */
export interface CalculationDetail {
  /** 函数名称 */
  functionName: string;
  /** 权重 */
  weight: number;
  /** 贡献值 */
  contribution: number;
  /** 公式显示 */
  formula: string;
  /** 描述 */
  description: string;
  /** 是否为主要计算 */
  isPrimary: boolean;
  /** 共享的其他连接 */
  sharedWith?: string[];
  /** 是否为当前连接的主要贡献者（对于共享公式） */
  isPrimaryContributor?: boolean;
  /** 是否应该显示在tooltip中（非主要贡献者的共享公式不显示） */
  shouldDisplay?: boolean;
}

/**
 * 增强的 Tooltip 数据接口
 */
export interface EnhancedTooltipData {
  /** 源节点 */
  source: string;
  /** 目标节点 */
  target: string;
  /** 主要贡献值 */
  primaryValue: number;
  /** 总贡献值 */
  totalContribution: number;
  /** 计算详情列表 */
  calculationDetails: CalculationDetail[];
  /** 维度总分 */
  dimensionTotal: number;
  /** 贡献百分比 */
  contributionPercentage: number;
}

// ============================================================================
// 计算映射配置
// ============================================================================

/**
 * 数据源到维度的映射配置表
 * 基于实际评分函数的输入参数和权重配置
 */
export const CALCULATION_MAPPING_CONFIG: DataSourceToDimensionMapping[] = [
  // Code Architect 维度映射
  {
    dataSource: "Commits",
    dimension: "Code Architect",
    calculationFunctions: [
      {
        functionName: "calculateCodeOutputScore",
        weight: COMMIT_SCORE_WEIGHTS.CODE_OUTPUT,
        description: "insights.sankey.calculations.calculateCodeOutputScore",
        isShared: false,
      },
      {
        functionName: "calculateEfficiencyScore",
        weight: COMMIT_SCORE_WEIGHTS.EFFICIENCY,
        description: "insights.sankey.calculations.calculateEfficiencyScore",
        isShared: true,
        sharedConnections: [
          "Commits → Code Architect",
          "Contributed Repos → Code Architect",
        ],
      },
      {
        functionName: "calculateAccountMaturityBonus",
        weight: COMMIT_SCORE_WEIGHTS.MATURITY_BONUS,
        description: "insights.sankey.calculations.calculateAccountMaturityBonus",
        isShared: true,
        sharedConnections: [
          "Commits → Code Architect",
          "Contributed Repos → Code Architect",
        ],
      },
    ],
    primaryFunction: "calculateCodeOutputScore",
    totalContribution: 0,
  },
  {
    dataSource: "Contributed Repos",
    dimension: "Code Architect",
    calculationFunctions: [
      {
        functionName: "calculateContributionConsistencyScore",
        weight: COMMIT_SCORE_WEIGHTS.CONSISTENCY,
        description: "insights.sankey.calculations.calculateContributionConsistencyScore",
        isShared: false,
      },
      {
        functionName: "calculateTechnicalImpactScore",
        weight: COMMIT_SCORE_WEIGHTS.TECHNICAL_IMPACT,
        description: "insights.sankey.calculations.calculateTechnicalImpactScore",
        isShared: false,
      },
      {
        functionName: "calculateEfficiencyScore",
        weight: COMMIT_SCORE_WEIGHTS.EFFICIENCY,
        description: "insights.sankey.calculations.calculateEfficiencyScore",
        isShared: true,
        sharedConnections: [
          "Commits → Code Architect",
          "Contributed Repos → Code Architect",
        ],
      },
      {
        functionName: "calculateAccountMaturityBonus",
        weight: COMMIT_SCORE_WEIGHTS.MATURITY_BONUS,
        description: "insights.sankey.calculations.calculateAccountMaturityBonus",
        isShared: true,
        sharedConnections: [
          "Commits → Code Architect",
          "Contributed Repos → Code Architect",
        ],
      },
    ],
    primaryFunction: "calculateContributionConsistencyScore",
    totalContribution: 0,
  },
  {
    dataSource: "Account Age",
    dimension: "Code Architect",
    calculationFunctions: [
      {
        functionName: "calculateAccountMaturityBonus",
        weight: COMMIT_SCORE_WEIGHTS.MATURITY_BONUS,
        description: "insights.sankey.calculations.calculateAccountMaturityBonus",
        isShared: true,
        sharedConnections: [
          "Commits → Code Architect",
          "Contributed Repos → Code Architect",
        ],
      },
    ],
    primaryFunction: "calculateAccountMaturityBonus",
    totalContribution: 0,
  },

  // Community Builder 维度映射
  {
    dataSource: "Pull Requests",
    dimension: "Community Builder",
    calculationFunctions: [
      {
        functionName: "calculateActiveCollaborationScore",
        weight: COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION,
        description: "insights.sankey.calculations.calculateActiveCollaborationScore",
        isShared: false,
      },
      {
        functionName: "calculateCollaborationEfficiencyScore",
        weight: COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY,
        description: "insights.sankey.calculations.calculateCollaborationEfficiencyScore",
        isShared: true,
        sharedConnections: [
          "Pull Requests → Community Builder",
          "Reviews → Community Builder",
        ],
      },
    ],
    primaryFunction: "calculateActiveCollaborationScore",
    totalContribution: 0,
  },
  {
    dataSource: "Reviews",
    dimension: "Community Builder",
    calculationFunctions: [
      {
        functionName: "calculateReviewProfessionalismScore",
        weight: COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM,
        description: "insights.sankey.calculations.calculateReviewProfessionalismScore",
        isShared: false,
      },
      {
        functionName: "calculateCollaborationEfficiencyScore",
        weight: COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY,
        description: "insights.sankey.calculations.calculateCollaborationEfficiencyScore",
        isShared: true,
        sharedConnections: [
          "Pull Requests → Community Builder",
          "Reviews → Community Builder",
        ],
      },
    ],
    primaryFunction: "calculateReviewProfessionalismScore",
    totalContribution: 0,
  },
  {
    dataSource: "Issues",
    dimension: "Community Builder",
    calculationFunctions: [
      {
        functionName: "calculateCommunityEngagementScore",
        weight: COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT,
        description: "insights.sankey.calculations.calculateCommunityEngagementScore",
        isShared: false,
      },
    ],
    primaryFunction: "calculateCommunityEngagementScore",
    totalContribution: 0,
  },
  {
    dataSource: "Following",
    dimension: "Community Builder",
    calculationFunctions: [
      {
        functionName: "calculateSocialNetworkScore",
        weight: COLLABORATION_SCORE_WEIGHTS.SOCIAL_NETWORK,
        description: "insights.sankey.calculations.calculateSocialNetworkScore",
        isShared: true,
        sharedConnections: [
          "Following → Community Builder",
          "Followers → Community Builder",
        ],
      },
    ],
    primaryFunction: "calculateSocialNetworkScore",
    totalContribution: 0,
  },
  {
    dataSource: "Followers",
    dimension: "Community Builder",
    calculationFunctions: [
      {
        functionName: "calculateSocialNetworkScore",
        weight: COLLABORATION_SCORE_WEIGHTS.SOCIAL_NETWORK,
        description: "insights.sankey.calculations.calculateSocialNetworkScore",
        isShared: true,
        sharedConnections: [
          "Following → Community Builder",
          "Followers → Community Builder",
        ],
      },
    ],
    primaryFunction: "calculateSocialNetworkScore",
    totalContribution: 0,
  },

  // Open Source Pioneer 维度映射
  {
    dataSource: "Total Stars",
    dimension: "Open Source Pioneer",
    calculationFunctions: [
      {
        functionName: "calculateTechnicalWorkImpactScore",
        weight: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT,
        description: "insights.sankey.calculations.calculateTechnicalWorkImpactScore",
        isShared: true,
        sharedConnections: [
          "Total Stars → Open Source Pioneer",
          "Total Forks → Open Source Pioneer",
        ],
      },
      {
        functionName: "calculateInfluenceGrowthScore",
        weight: INFLUENCE_SCORE_WEIGHTS.INFLUENCE_GROWTH,
        description: "insights.sankey.calculations.calculateInfluenceGrowthScore",
        isShared: true,
        sharedConnections: [
          "Total Stars → Open Source Pioneer",
          "Followers → Open Source Pioneer",
        ],
      },
    ],
    primaryFunction: "calculateTechnicalWorkImpactScore",
    totalContribution: 0,
  },
  {
    dataSource: "Total Forks",
    dimension: "Open Source Pioneer",
    calculationFunctions: [
      {
        functionName: "calculateTechnicalWorkImpactScore",
        weight: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT,
        description: "技术作品影响力评分",
        isShared: true,
        sharedConnections: [
          "Total Stars → Open Source Pioneer",
          "Total Forks → Open Source Pioneer",
        ],
      },
      {
        functionName: "calculateInfluenceQualityScore",
        weight: INFLUENCE_SCORE_WEIGHTS.INFLUENCE_QUALITY,
        description: "insights.sankey.calculations.calculateInfluenceQualityScore",
        isShared: false,
      },
    ],
    primaryFunction: "calculateTechnicalWorkImpactScore",
    totalContribution: 0,
  },
  {
    dataSource: "Followers",
    dimension: "Open Source Pioneer",
    calculationFunctions: [
      {
        functionName: "calculateCommunityLeadershipScore",
        weight: INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP,
        description: "insights.sankey.calculations.calculateCommunityLeadershipScore",
        isShared: false,
      },
      {
        functionName: "calculateInfluenceGrowthScore",
        weight: INFLUENCE_SCORE_WEIGHTS.INFLUENCE_GROWTH,
        description: "insights.sankey.calculations.calculateInfluenceGrowthScore",
        isShared: true,
        sharedConnections: [
          "Total Stars → Open Source Pioneer",
          "Followers → Open Source Pioneer",
        ],
      },
      {
        functionName: "calculateInfluenceSustainabilityScore",
        weight: INFLUENCE_SCORE_WEIGHTS.INFLUENCE_SUSTAINABILITY,
        description: "insights.sankey.calculations.calculateInfluenceSustainabilityScore",
        isShared: true,
        sharedConnections: [
          "Followers → Open Source Pioneer",
          "Following → Open Source Pioneer",
        ],
      },
    ],
    primaryFunction: "calculateCommunityLeadershipScore",
    totalContribution: 0,
  },
  {
    dataSource: "Following",
    dimension: "Open Source Pioneer",
    calculationFunctions: [
      {
        functionName: "calculateInfluenceSustainabilityScore",
        weight: INFLUENCE_SCORE_WEIGHTS.INFLUENCE_SUSTAINABILITY,
        description: "insights.sankey.calculations.calculateInfluenceSustainabilityScore",
        isShared: true,
        sharedConnections: [
          "Followers → Open Source Pioneer",
          "Following → Open Source Pioneer",
        ],
      },
    ],
    primaryFunction: "calculateInfluenceSustainabilityScore",
    totalContribution: 0,
  },
  {
    dataSource: "Account Age",
    dimension: "Open Source Pioneer",
    calculationFunctions: [
      {
        functionName: "calculateInfluenceSustainabilityScore",
        weight: INFLUENCE_SCORE_WEIGHTS.INFLUENCE_SUSTAINABILITY,
        description: "insights.sankey.calculations.calculateInfluenceSustainabilityScore",
        isShared: true,
        sharedConnections: [
          "Followers → Open Source Pioneer",
          "Following → Open Source Pioneer",
        ],
      },
    ],
    primaryFunction: "calculateInfluenceSustainabilityScore",
    totalContribution: 0,
  },

  // Innovation Explorer 维度映射
  {
    dataSource: "Language Diversity",
    dimension: "Innovation Explorer",
    calculationFunctions: [
      {
        functionName: "calculateTechnicalDiversityScore",
        weight: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY,
        description: "insights.sankey.calculations.calculateTechnicalDiversityScore",
        isShared: false,
      },
      {
        functionName: "calculateGrowthPotentialScore",
        weight: EXPLORATION_SCORE_WEIGHTS.GROWTH_POTENTIAL,
        description: "insights.sankey.calculations.calculateGrowthPotentialScore",
        isShared: true,
        sharedConnections: [
          "Language Diversity → Innovation Explorer",
          "Public Repos → Innovation Explorer",
        ],
      },
    ],
    primaryFunction: "calculateTechnicalDiversityScore",
    totalContribution: 0,
  },
  {
    dataSource: "Public Repos",
    dimension: "Innovation Explorer",
    calculationFunctions: [
      {
        functionName: "calculateCareerDepthScore",
        weight: EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH,
        description: "insights.sankey.calculations.calculateCareerDepthScore",
        isShared: false,
      },
      {
        functionName: "calculateLearningActivityScore",
        weight: EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY,
        description: "insights.sankey.calculations.calculateLearningActivityScore",
        isShared: false,
      },
      {
        functionName: "calculateGrowthPotentialScore",
        weight: EXPLORATION_SCORE_WEIGHTS.GROWTH_POTENTIAL,
        description: "insights.sankey.calculations.calculateGrowthPotentialScore",
        isShared: true,
        sharedConnections: [
          "Language Diversity → Innovation Explorer",
          "Public Repos → Innovation Explorer",
        ],
      },
    ],
    primaryFunction: "calculateCareerDepthScore",
    totalContribution: 0,
  },
  {
    dataSource: "Following",
    dimension: "Innovation Explorer",
    calculationFunctions: [
      {
        functionName: "calculateLearningNetworkScore",
        weight: EXPLORATION_SCORE_WEIGHTS.LEARNING_NETWORK,
        description: "insights.sankey.calculations.calculateLearningNetworkScore",
        isShared: false,
      },
    ],
    primaryFunction: "calculateLearningNetworkScore",
    totalContribution: 0,
  },
  {
    dataSource: "Account Age",
    dimension: "Innovation Explorer",
    calculationFunctions: [
      {
        functionName: "calculateLearningActivityScore",
        weight: EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY,
        description: "insights.sankey.calculations.calculateLearningActivityScore",
        isShared: true,
        sharedConnections: [
          "Public Repos → Innovation Explorer",
          "Account Age → Innovation Explorer",
        ],
      },
    ],
    primaryFunction: "calculateLearningActivityScore",
    totalContribution: 0,
  },
];

// ============================================================================
// 工具函数
// ============================================================================

/**
 * 根据数据源和维度获取映射配置
 */
export function getMappingConfig(
  dataSource: string,
  dimension: string
): DataSourceToDimensionMapping | null {
  return (
    CALCULATION_MAPPING_CONFIG.find(
      (mapping) =>
        mapping.dataSource === dataSource && mapping.dimension === dimension
    ) || null
  );
}

/**
 * 获取所有相关的映射配置
 */
export function getAllMappingConfigs(): DataSourceToDimensionMapping[] {
  return CALCULATION_MAPPING_CONFIG;
}

/**
 * 获取指定维度的所有映射配置
 */
export function getMappingsForDimension(
  dimension: string
): DataSourceToDimensionMapping[] {
  return CALCULATION_MAPPING_CONFIG.filter(
    (mapping) => mapping.dimension === dimension
  );
}

/**
 * 获取指定数据源的所有映射配置
 */
export function getMappingsForDataSource(
  dataSource: string
): DataSourceToDimensionMapping[] {
  return CALCULATION_MAPPING_CONFIG.filter(
    (mapping) => mapping.dataSource === dataSource
  );
}

/**
 * 检查两个连接是否共享计算函数
 */
export function areConnectionsShared(
  connection1: string,
  connection2: string
): boolean {
  const [source1, target1] = connection1.split(" → ");
  const [source2, target2] = connection2.split(" → ");

  const mapping1 = getMappingConfig(source1, target1);
  const mapping2 = getMappingConfig(source2, target2);

  if (!mapping1 || !mapping2) return false;

  // 检查是否有共享的计算函数
  return mapping1.calculationFunctions.some((func1) =>
    mapping2.calculationFunctions.some(
      (func2) => func1.functionName === func2.functionName
    )
  );
}

/**
 * 获取共享的计算函数列表
 */
export function getSharedCalculationFunctions(
  connection1: string,
  connection2: string
): CalculationFunctionConfig[] {
  const [source1, target1] = connection1.split(" → ");
  const [source2, target2] = connection2.split(" → ");

  const mapping1 = getMappingConfig(source1, target1);
  const mapping2 = getMappingConfig(source2, target2);

  if (!mapping1 || !mapping2) return [];

  return mapping1.calculationFunctions.filter((func1) =>
    mapping2.calculationFunctions.some(
      (func2) => func1.functionName === func2.functionName
    )
  );
}
