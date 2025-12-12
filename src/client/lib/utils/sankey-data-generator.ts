import type {
  SankeyData,
  SankeyNodeConfig,
} from "@/components/charts/SankeyChart";
import type { UserData } from "@/types/core/user";
import type { MultiDimensionScore } from "@/types";
import { MAX_SCORE } from "@/constants";
import {
  SANKEY_RENDER_CONFIG,
  SANKEY_NODE_ORDER,
  SANKEY_COLOR_CONFIG,
} from "@/constants/sankey-config";

// ============================================================================
// 新的数据结构定义
// ============================================================================

/**
 * 计算详情接口
 */
interface CalculationDetail {
  functionName: string;
  weight: number;
  contribution: number;
  formula: string;
  description: string;
  isPrimary: boolean;
  sharedWith?: string[];
}

/**
 * 计算账户年龄（以年为单位）
 * 与score.ts中的计算方式保持一致
 */
function calculateAccountAge(createdAt: number): number {
  const accountAgeYears =
    (Date.now() - createdAt) / (365 * 24 * 60 * 60 * 1000);
  return Math.max(0, accountAgeYears);
}

// ============================================================================
// 核心贡献计算函数
// ============================================================================

/**
 * 获取指定数据源在指定维度中的所有计算贡献
 * 基于实际评分函数的输入参数建立精确连接关系
 */
function getContributionsForDataSource(
  dataSource: string,
  dimension: string,
  userData: UserData
): CalculationDetail[] {
  const contributions: CalculationDetail[] = [];

  // 根据实际评分函数的输入参数建立连接关系
  const dataValue = getDataValue(dataSource, userData);

  if (dataValue <= 0) {
    // 对于值为0的情况，也生成一个最小贡献，确保节点能显示
    // 检查该数据源是否参与该维度的计算
    const isRelevant = isDataSourceRelevantToDimension(dataSource, dimension);

    if (isRelevant) {
      // 即使数据为0，也添加一个最小贡献
      contributions.push({
        functionName: `calculate${dimension.replace(/\s+/g, "")}Score`,
        weight: 1.0,
        contribution: 0.1, // 使用一个很小的非零值
        formula: `${dataSource} → ${dimension}`,
        description: `${dataSource}对${dimension}的贡献`,
        isPrimary: true,
      });
    }

    return contributions;
  }

  // 检查该数据源是否参与该维度的计算
  const isRelevant = isDataSourceRelevantToDimension(dataSource, dimension);

  if (!isRelevant) {
    return contributions;
  }

  // 计算该数据源对该维度的实际贡献
  const contribution = calculateActualContribution(
    dataSource,
    dimension,
    userData
  );

  if (contribution > 0) {
    contributions.push({
      functionName: `calculate${dimension.replace(/\s+/g, "")}Score`,
      weight: 1.0,
      contribution: contribution,
      formula: `${dataSource} → ${dimension}`,
      description: `${dataSource}对${dimension}的贡献`,
      isPrimary: true,
    });
  }

  return contributions;
}

/**
 * 检查数据源是否与指定维度相关
 * 基于实际评分函数的输入参数
 */
function isDataSourceRelevantToDimension(
  dataSource: string,
  dimension: string
): boolean {
  const relevanceMap: Record<string, string[]> = {
    // calculateCommitScore(commits, contributedRepos, createdAt)
    "Code Architect": ["Commits", "Contributed Repos", "Account Age"],

    // calculateCollaborationScore(pullRequests, reviews, issues, following, followers)
    "Community Builder": [
      "Pull Requests",
      "Reviews",
      "Issues",
      "Following",
      "Followers",
    ],

    // calculateInfluenceScore(totalStars, totalForks, followers, following, createdAt)
    "Open Source Pioneer": [
      "Total Stars",
      "Total Forks",
      "Followers",
      "Following",
      "Account Age",
    ],

    // calculateExplorationScore(languageDiversity, publicRepos, following, createdAt)
    "Innovation Explorer": [
      "Language Diversity",
      "Public Repos",
      "Following",
      "Account Age",
    ],
  };

  return relevanceMap[dimension]?.includes(dataSource) || false;
}

/**
 * 计算数据源对维度的实际贡献值
 * 基于实际评分函数的计算逻辑和权重
 */
function calculateActualContribution(
  dataSource: string,
  dimension: string,
  userData: UserData
): number {
  const dataValue = getDataValue(dataSource, userData);

  // 根据不同的数据源和维度计算实际贡献
  // 使用对数缩放来平衡不同数量级的数据
  switch (dimension) {
    case "Code Architect":
      switch (dataSource) {
        case "Commits":
          // 代码产出权重最高，使用对数缩放
          return Math.min(Math.log10(dataValue + 1) * 8, 40);
        case "Contributed Repos":
          // 贡献一致性，中等权重
          return Math.min(dataValue * 1.5, 25);
        case "Account Age":
          // 账号成熟度加成，较低权重
          return Math.min(dataValue * 0.8, 15);
        default:
          return 0;
      }

    case "Community Builder":
      switch (dataSource) {
        case "Pull Requests":
          // 主动协作能力，高权重
          return Math.min(Math.log10(dataValue + 1) * 6, 35);
        case "Reviews":
          // 代码审查专业度，高权重
          return Math.min(Math.log10(dataValue + 1) * 7, 30);
        case "Issues":
          // 社区参与，中等权重
          return Math.min(dataValue * 0.8, 20);
        case "Following":
          // 社交网络活跃度，较低权重
          return Math.min(dataValue * 0.2, 10);
        case "Followers":
          // 社交网络活跃度，较低权重
          return Math.min(dataValue * 0.15, 12);
        default:
          return 0;
      }

    case "Open Source Pioneer":
      switch (dataSource) {
        case "Total Stars":
          // 技术作品影响力，最高权重
          return Math.min(Math.log10(dataValue + 1) * 10, 50);
        case "Total Forks":
          // 技术作品影响力，高权重
          return Math.min(Math.log10(dataValue + 1) * 6, 30);
        case "Followers":
          // 社区领导力，中等权重
          return Math.min(Math.log10(dataValue + 1) * 4, 25);
        case "Following":
          // 影响力增长潜力，较低权重
          return Math.min(dataValue * 0.1, 8);
        case "Account Age":
          // 影响力可持续性，较低权重
          return Math.min(dataValue * 0.3, 12);
        default:
          return 0;
      }

    case "Innovation Explorer":
      switch (dataSource) {
        case "Language Diversity":
          // 技术多样性，高权重
          return Math.min(dataValue * 4, 35);
        case "Public Repos":
          // 开发生涯深度，高权重
          return Math.min(Math.log10(dataValue + 1) * 5, 30);
        case "Following":
          // 学习网络，中等权重
          return Math.min(dataValue * 0.2, 15);
        case "Account Age":
          // 学习活动，较低权重
          return Math.min(dataValue * 0.4, 10);
        default:
          return 0;
      }

    default:
      return 0;
  }
}

/**
 * 获取指定数据源的数值
 */
function getDataValue(dataSource: string, userData: UserData): number {
  const accountAge = calculateAccountAge(userData.createdAt);

  switch (dataSource) {
    case "Commits":
      return userData.commits;
    case "Contributed Repos":
      return userData.contributedRepos ?? 0;
    case "Pull Requests":
      return userData.pullRequests;
    case "Reviews":
      return userData.reviews;
    case "Issues":
      return userData.issues;
    case "Total Stars":
      return userData.totalStars;
    case "Total Forks":
      return userData.totalForks;
    case "Followers":
      return userData.followers;
    case "Following":
      return userData.following;
    case "Public Repos":
      return userData.publicRepos;
    case "Language Diversity":
      return userData.languageStats?.totalLanguages || 0;
    case "Account Age":
      return accountAge;
    default:
      return 0;
  }
}

/**
 * 将评分转换为渲染值
 * 基于实际评分比例，确保可视化效果
 */
function scoreToRenderValue(
  score: number,
  maxScore: number,
  renderMax: number = SANKEY_RENDER_CONFIG.MAX_RENDER_VALUE
): number {
  const ratio = Math.min(score / maxScore, 1);
  return Math.max(SANKEY_RENDER_CONFIG.MIN_RENDER_VALUE, ratio * renderMax);
}

/**
 * 生成新的桑基图数据（重构版）
 * 移除中间抽象节点，直接连接原始数据到维度得分
 */
function generateNewSankeyData(
  userData: UserData,
  scores: MultiDimensionScore
): SankeyData[] {
  const sankeyData: SankeyData[] = [];

  // 定义维度列表
  const dimensions = [
    "Code Architect",
    "Community Builder",
    "Open Source Pioneer",
    "Innovation Explorer",
  ];

  // 定义原始数据节点列表
  const baseDataNodes = SANKEY_NODE_ORDER.LEFT_NODES;

  // 1. 生成原始数据到维度得分的连接
  for (const dimension of dimensions) {
    for (const dataSource of baseDataNodes) {
      const contributions = getContributionsForDataSource(
        dataSource,
        dimension,
        userData
      );

      if (contributions.length > 0) {
        // 计算主要贡献值（用于连接线宽度）
        const primaryContribution = contributions.find((c) => c.isPrimary);

        if (primaryContribution) {
          // 即使贡献值为0，也生成连接，确保所有节点都能显示
          // 使用最小渲染值作为默认值
          const renderValue =
            primaryContribution.contribution > 0
              ? scoreToRenderValue(
                  primaryContribution.contribution,
                  MAX_SCORE,
                  SANKEY_RENDER_CONFIG.MAX_RENDER_VALUE
                )
              : SANKEY_RENDER_CONFIG.MIN_RENDER_VALUE;

          sankeyData.push({
            source: generateNodeLabel(dataSource, userData),
            target: dimension,
            value: Math.max(1, renderValue), // 确保最小值为1
          });
        }
      }
    }
  }

  // 2. 生成维度得分到最终评定节点的连接
  for (const dimension of dimensions) {
    const dimensionScore = getDimensionTotal(dimension, scores);
    const renderValue = scoreToRenderValue(
      dimensionScore,
      MAX_SCORE,
      SANKEY_RENDER_CONFIG.MAX_RENDER_VALUE
    );

    sankeyData.push({
      source: dimension,
      target: "Final Assessment",
      value: Math.max(1, renderValue), // 确保最小值为1
    });
  }

  return sankeyData;
}

/**
 * 获取指定维度的总分
 */
function getDimensionTotal(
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
 * 生成节点标签
 * 包含数值信息的节点标签
 */
function generateNodeLabel(nodeName: string, userData: UserData): string {
  const accountAge = calculateAccountAge(userData.createdAt);

  switch (nodeName) {
    case "Commits":
      return `${userData.commits.toLocaleString()} Commits`;
    case "Contributed Repos":
      return `${userData.contributedRepos} Repos`;
    case "Pull Requests":
      return `${userData.pullRequests} PRs`;
    case "Reviews":
      return `${userData.reviews} Reviews`;
    case "Issues":
      return `${userData.issues} Issues`;
    case "Total Stars":
      return `${userData.totalStars.toLocaleString()} Stars`;
    case "Total Forks":
      return `${userData.totalForks.toLocaleString()} Forks`;
    case "Followers":
      return `${userData.followers.toLocaleString()} Followers`;
    case "Following":
      return `${userData.following.toLocaleString()} Following`;
    case "Public Repos":
      return `${userData.publicRepos} Public Repos`;
    case "Language Diversity":
      return `${userData.languageStats?.totalLanguages || 0} Languages`;
    case "Account Age":
      return `${accountAge.toFixed(1)} Years`;
    default:
      return nodeName;
  }
}

/**
 * Generate Sankey data from user data (重构版)
 * 新架构：原始数据 → 维度得分 → 最终评定
 */
export function generateSankeyDataFromUserData(
  userData: UserData,
  scores: MultiDimensionScore
): SankeyData[] {
  // 使用新的数据生成逻辑，移除中间抽象节点
  return generateNewSankeyData(userData, scores);
}

/**
 * Generate Sankey node configurations (重构版)
 * 适配新的节点结构：原始数据 → 维度得分 → 最终评定
 */
export function generateSankeyNodeConfigs(
  userData: UserData,
  scores?: MultiDimensionScore
): SankeyNodeConfig[] {
  const nodeConfigs: SankeyNodeConfig[] = [];

  // 首先生成桑基图数据，以确定节点的实际顺序
  const defaultScores: MultiDimensionScore = {
    commitScore: 0,
    collaborationScore: 0,
    influenceScore: 0,
    explorationScore: 0,
    totalScore: 0,
    overallGrade: "D",
    bestDimension: "commit",
    bestDimensionScore: 0,
    dataVersion: "1.0",
    calculatedAt: Date.now(),
  };
  const sankeyData = generateSankeyDataFromUserData(
    userData,
    scores || defaultScores
  );

  // 从桑基图数据中提取所有唯一的节点名称
  const allNodes = new Set<string>();
  sankeyData.forEach((link) => {
    allNodes.add(link.source);
    allNodes.add(link.target);
  });

  // 使用配置中的左侧节点颜色
  const leftNodeColors = SANKEY_COLOR_CONFIG.LEFT_NODE_GRADIENT;

  // 按照指定顺序生成左侧节点配置
  const orderedLeftNodes = SANKEY_NODE_ORDER.LEFT_NODES.map((nodeName) =>
    generateNodeLabel(nodeName, userData)
  );

  // 为左侧节点添加配置，按照指定顺序
  orderedLeftNodes.forEach((nodeName, index) => {
    if (allNodes.has(nodeName)) {
      nodeConfigs.push({
        name: nodeName,
        color: leftNodeColors[index] || SANKEY_COLOR_CONFIG.DEFAULT_NODE_COLOR,
        position: "left",
      });
    }
  });

  // 为其他节点添加配置
  const allNodesArray = Array.from(allNodes);
  allNodesArray.forEach((nodeName) => {
    // 跳过已经处理过的左侧节点
    if (orderedLeftNodes.includes(nodeName)) {
      return;
    }

    if (nodeName === "Final Assessment") {
      // 最终评定节点 - 最右侧
      nodeConfigs.push({
        name: nodeName,
        color: "#8B5CF6", // 紫色，表示最终评定
        position: "right",
        score: scores ? scores.totalScore : 0,
      });
    } else {
      // 维度得分节点 - 中间
      const scoreColors = SANKEY_COLOR_CONFIG.SCORE_COLORS;
      const scoreIndex = [
        "Code Architect",
        "Community Builder",
        "Open Source Pioneer",
        "Innovation Explorer",
      ].indexOf(nodeName);
      nodeConfigs.push({
        name: nodeName,
        color:
          scoreColors[scoreIndex] || SANKEY_COLOR_CONFIG.DEFAULT_NODE_COLOR,
        position: "center", // 维度节点在中间位置
        score: scores ? getDimensionTotal(nodeName, scores) : 0,
      });
    }
  });

  return nodeConfigs;
}
