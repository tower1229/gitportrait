/**
 * Sankey Chart Configuration System
 * Centralized configuration for all Sankey chart formulas, weights, visual settings, and tooltip data
 */

import {
  DIMENSION_WEIGHTS,
  COMMIT_SCORE_WEIGHTS,
  COLLABORATION_SCORE_WEIGHTS,
  INFLUENCE_SCORE_WEIGHTS,
  EXPLORATION_SCORE_WEIGHTS,
} from "@/constants/score";
import { DIMENSION_CONFIGS } from "@/constants/dimensions";

export interface SankeyConfig {
  engines: {
    quantity: EngineConfig;
    importance: EngineConfig;
    quality: EngineConfig;
    sustainability: EngineConfig;
  };
  dimensions: {
    codeArchitect: DimensionConfig;
    communityBuilder: DimensionConfig;
    openSourcePioneer: DimensionConfig;
    innovationExplorer: DimensionConfig;
  };
  dataMappings: DataMappingConfig[];
}

export interface EngineConfig {
  name: string;
  description: string;
  weights: Record<string, number>;
  formula: string;
}

interface DimensionConfig {
  name: string;
  description: string;
  contributions: Record<string, number>;
  formula: string;
}

export interface DataMappingConfig {
  dataType: string;
  displayName: string;
  engines: {
    [engineName: string]: {
      weight: number;
      formula: string;
      description: string;
    };
  };
}

export interface TooltipData {
  source: string;
  target: string;
  value: number;
  formula: string;
  description: string;
  variables: Record<string, number>;
  calculation: string;
}

/**
 * 增强的 Tooltip 数据接口 - 支持详细的计算公式展示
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
}

// ============================================================================
// 桑基图渲染权重常量
// ============================================================================

/** 桑基图渲染值权重常量 - 用于将真实评分转换为适合桑基图显示的渲染数值 */
export const SANKEY_RENDER_WEIGHTS = {
  /** 贡献仓库权重 */
  CONTRIBUTED_REPOS: 0.3,
  /** 拉取请求权重 */
  PULL_REQUESTS: 0.4,
  /** 代码审查权重 */
  REVIEWS: 0.3,
  /** 问题权重 */
  ISSUES: 0.2,
  /** 总星标权重 */
  TOTAL_STARS: 0.4,
  /** 总分支权重 */
  TOTAL_FORKS: 0.2,
  /** 关注者权重 */
  FOLLOWERS: 0.3,
  /** 关注权重 */
  FOLLOWING: 0.15,
  /** 公开仓库权重 */
  PUBLIC_REPOS: 0.25,
  /** 语言多样性权重 */
  LANGUAGE_DIVERSITY: 0.3,
} as const;

/** 桑基图基础计算权重常量 - 控制各个评分引擎对最终维度得分的贡献权重 */
export const SANKEY_BASE_CALCULATION_WEIGHTS = {
  /** 代码提交基础权重 */
  COMMIT_BASE: 0.4,
  /** 代码提交质量权重 */
  COMMIT_QUALITY: 0.2,
  /** 代码提交时间权重 */
  COMMIT_TIME: 0.1,
  /** 协作基础权重 */
  COLLABORATION_BASE: 0.35,
  /** 协作质量权重 */
  COLLABORATION_QUALITY: 0.15,
  /** 协作时间权重 */
  COLLABORATION_TIME: 0.1,
  /** 影响力基础权重 */
  INFLUENCE_BASE: 0.3,
  /** 影响力质量权重 */
  INFLUENCE_QUALITY: 0.35,
  /** 影响力时间权重 */
  INFLUENCE_TIME: 0.1,
  /** 探索基础权重 */
  EXPLORATION_BASE: 0.25,
  /** 探索质量权重 */
  EXPLORATION_QUALITY: 0.3,
  /** 探索时间权重 */
  EXPLORATION_TIME: 0.25,
} as const;

// ============================================================================
// 桑基图视觉配置常量
// ============================================================================

/** 桑基图布局配置 */
export const SANKEY_LAYOUT_CONFIG = {
  /** 节点宽度 */
  NODE_WIDTH: 60,
  /** 节点间距 */
  NODE_PADDING: 10,
  /** 最小连接线宽度 */
  MIN_LINK_WIDTH: 1,
  /** 默认宽度 */
  DEFAULT_WIDTH: 800,
  /** 默认高度 */
  DEFAULT_HEIGHT: 400,
  /** 左边距 */
  LEFT_MARGIN: 180,
  /** 右边距 */
  RIGHT_MARGIN: 120,
  /** 上边距 */
  TOP_MARGIN: 20,
  /** 下边距 */
  BOTTOM_MARGIN: 20,
} as const;

/** 桑基图节点排序配置 */
export const SANKEY_NODE_ORDER = {
  /** 左侧节点顺序 */
  LEFT_NODES: [
    "Commits",
    "Contributed Repos",
    "Pull Requests",
    "Reviews",
    "Issues",
    "Followers",
    "Total Stars",
    "Total Forks",
    "Following",
    "Public Repos",
    "Language Diversity",
    "Account Age",
  ],
  /** 引擎节点顺序 */
  ENGINE_NODES: [
    "Quantity Analysis",
    "Importance Analysis",
    "Quality Analysis",
    "Sustainability Analysis",
  ],
  /** 右侧节点顺序 */
  RIGHT_NODES: [
    "Code Architect",
    "Community Builder",
    "Open Source Pioneer",
    "Innovation Explorer",
  ],
} as const;

/** 桑基图颜色配置 */
export const SANKEY_COLOR_CONFIG = {
  /** 左侧节点渐变颜色 */
  LEFT_NODE_GRADIENT: [
    "#df910b",
    "#d18a0f",
    "#c78613",
    "#bd8217",
    "#b37e1b",
    "#a97a1f",
    "#9f7623",
    "#957227",
    "#8b6e2b",
    "#816a2f",
    "#776633",
    "#6d5c37",
  ],
  /** 引擎节点颜色 */
  ENGINE_COLORS: [
    "#3b82f6", // Blue - Quantity Analysis
    "#2563eb", // Darker blue - Importance Analysis
    "#1d4ed8", // Even darker blue - Quality Analysis
    "#1e40af", // Darkest blue - Sustainability Analysis
  ],
  /** 最终得分节点颜色 */
  SCORE_COLORS: [
    DIMENSION_CONFIGS.commit.colors.bg, // Code Architect
    DIMENSION_CONFIGS.collaboration.colors.bg, // Community Builder
    DIMENSION_CONFIGS.influence.colors.bg, // Open Source Pioneer
    DIMENSION_CONFIGS.exploration.colors.bg, // Innovation Explorer
  ],
  /** 默认节点颜色 */
  DEFAULT_NODE_COLOR: "#6b7280",
} as const;

// ============================================================================
// 桑基图数据生成配置常量
// ============================================================================

/** 桑基图渲染值配置 */
export const SANKEY_RENDER_CONFIG = {
  /** 最小渲染值 */
  MIN_RENDER_VALUE: 5,
  /** 最大渲染值 */
  MAX_RENDER_VALUE: 35,
  /** 账号年龄特殊处理倍数 */
  ACCOUNT_AGE_MULTIPLIER: 2,
  /** 账号年龄最大渲染值 */
  ACCOUNT_AGE_MAX_RENDER: 15,
} as const;

/** 桑基图引擎权重调整配置 */
export const SANKEY_ENGINE_WEIGHT_ADJUSTMENTS = {
  /** 权重引擎调整系数 */
  WEIGHT_ENGINE: 0.8,
  /** 质量引擎调整系数 */
  QUALITY_ENGINE: 0.6,
  /** 时间引擎调整系数 */
  TIME_ENGINE: 0.3,
} as const;

/** 桑基图节点标签配置 */
export const SANKEY_NODE_LABEL_CONFIG = {
  /** 提交数后缀 */
  COMMITS_SUFFIX: " commits",
  /** 仓库数后缀 */
  REPOS_SUFFIX: " repos",
  /** 拉取请求后缀 */
  PRS_SUFFIX: " PRs",
  /** 代码审查后缀 */
  REVIEWS_SUFFIX: " reviews",
  /** 问题数后缀 */
  ISSUES_SUFFIX: " issues",
  /** 星标数后缀 */
  STARS_SUFFIX: " stars",
  /** 分支数后缀 */
  FORKS_SUFFIX: " forks",
  /** 关注者后缀 */
  FOLLOWERS_SUFFIX: " followers",
  /** 关注数后缀 */
  FOLLOWING_SUFFIX: " following",
  /** 语言多样性后缀 */
  LANGUAGES_SUFFIX: " languages",
  /** 账号年龄后缀 */
  ACCOUNT_AGE_SUFFIX: " years",
} as const;

/** 桑基图时间引擎处理的数据类型 */
export const SANKEY_TIME_ENGINE_DATA_TYPES = [
  "Commits",
  "Account Age",
  "Followers",
  "Following",
] as const;

// Default Sankey configuration with all weights and formulas
export const DEFAULT_SANKEY_CONFIG: SankeyConfig = {
  engines: {
    quantity: {
      name: "Quantity Analysis",
      description: "Basic quantity analysis for direct data transformation",
      formula: "QuantityScore = DataValue × Weight",
      weights: {
        commits: COMMIT_SCORE_WEIGHTS.CODE_OUTPUT / 100,
        contributedRepos: COMMIT_SCORE_WEIGHTS.CONSISTENCY / 100,
        pullRequests: COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION / 100,
        reviews: COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM / 100,
        issues: COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT / 100,
        totalStars: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
        totalForks: 0,
        followers: INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100,
        following: 0,
        publicRepos: EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY / 100,
        languageDiversity: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100,
        accountAge: 0,
      },
    },
    importance: {
      name: "Importance Analysis",
      description:
        "Importance analysis for importance-based weighted calculations",
      formula: "ImportanceScore = DataValue × Weight",
      weights: {
        commits: COMMIT_SCORE_WEIGHTS.CODE_OUTPUT / 100,
        contributedRepos: COMMIT_SCORE_WEIGHTS.CONSISTENCY / 100,
        pullRequests: COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION / 100,
        reviews: COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM / 100,
        issues: COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT / 100,
        totalStars: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
        totalForks: 0,
        followers: INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100,
        following: 0,
        publicRepos: EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY / 100,
        languageDiversity: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100,
        accountAge: 0,
      },
    },
    quality: {
      name: "Quality Analysis",
      description:
        "Quality analysis for data quality and impact depth evaluation",
      formula: "QualityScore = DataValue × Weight",
      weights: {
        commits: COMMIT_SCORE_WEIGHTS.EFFICIENCY / 100,
        contributedRepos: COMMIT_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
        pullRequests:
          COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY / 100,
        reviews: COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY / 100,
        issues: 0,
        totalStars: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
        totalForks: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
        followers: 0,
        following: 0,
        publicRepos: EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY / 100,
        languageDiversity: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100,
        accountAge: 0,
      },
    },
    sustainability: {
      name: "Sustainability Analysis",
      description:
        "Sustainability analysis considering account maturity and continuous contribution",
      formula: "SustainabilityScore = DataValue × Weight",
      weights: {
        commits: COMMIT_SCORE_WEIGHTS.MATURITY_BONUS / 100, // 10% - 账号成熟度加成
        contributedRepos: 0,
        pullRequests: 0,
        reviews: 0,
        issues: 0,
        totalStars: 0,
        totalForks: 0,
        followers: INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100, // 年均影响力增长
        following: EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY / 100, // 年均关注增长
        publicRepos: 0,
        languageDiversity: 0,
        accountAge: 1.0, // 100% - 账号年龄用于年均增长计算
      },
    },
  },
  dimensions: {
    codeArchitect: {
      name: "Code Architect",
      description:
        "Code Architect dimension evaluating code output and technical impact",
      formula: `CodeArchitect = (Quantity + Importance + Quality + Sustainability) × ${DIMENSION_WEIGHTS.CODE_ARCHITECT}`,
      contributions: {
        quantity: DIMENSION_WEIGHTS.CODE_ARCHITECT,
        importance: DIMENSION_WEIGHTS.CODE_ARCHITECT,
        quality: DIMENSION_WEIGHTS.CODE_ARCHITECT,
        sustainability: DIMENSION_WEIGHTS.CODE_ARCHITECT,
      },
    },
    communityBuilder: {
      name: "Community Builder",
      description:
        "Community Builder dimension evaluating collaboration skills and community engagement",
      formula: `CommunityBuilder = (Quantity + Importance + Quality + Sustainability) × ${DIMENSION_WEIGHTS.COMMUNITY_BUILDER}`,
      contributions: {
        quantity: DIMENSION_WEIGHTS.COMMUNITY_BUILDER,
        importance: DIMENSION_WEIGHTS.COMMUNITY_BUILDER,
        quality: DIMENSION_WEIGHTS.COMMUNITY_BUILDER,
        sustainability: DIMENSION_WEIGHTS.COMMUNITY_BUILDER,
      },
    },
    openSourcePioneer: {
      name: "Open Source Pioneer",
      description:
        "Open Source Pioneer dimension evaluating open source impact and technical recognition",
      formula: `OpenSourcePioneer = (Quantity + Importance + Quality + Sustainability) × ${DIMENSION_WEIGHTS.OPEN_SOURCE_PIONEER}`,
      contributions: {
        quantity: DIMENSION_WEIGHTS.OPEN_SOURCE_PIONEER,
        importance: DIMENSION_WEIGHTS.OPEN_SOURCE_PIONEER,
        quality: DIMENSION_WEIGHTS.OPEN_SOURCE_PIONEER,
        sustainability: DIMENSION_WEIGHTS.OPEN_SOURCE_PIONEER,
      },
    },
    innovationExplorer: {
      name: "Innovation Explorer",
      description:
        "Innovation Explorer dimension evaluating learning ability and technical diversity",
      formula: `InnovationExplorer = (Quantity + Importance + Quality + Sustainability) × ${DIMENSION_WEIGHTS.INNOVATION_EXPLORER}`,
      contributions: {
        quantity: DIMENSION_WEIGHTS.INNOVATION_EXPLORER,
        importance: DIMENSION_WEIGHTS.INNOVATION_EXPLORER,
        quality: DIMENSION_WEIGHTS.INNOVATION_EXPLORER,
        sustainability: DIMENSION_WEIGHTS.INNOVATION_EXPLORER,
      },
    },
  },
  dataMappings: [
    {
      dataType: "commits",
      displayName: "Commits",
      engines: {
        quantity: {
          weight: COMMIT_SCORE_WEIGHTS.CODE_OUTPUT / 100,
          formula: `Commits × ${COMMIT_SCORE_WEIGHTS.CODE_OUTPUT / 100}`,
          description: "Basic code output scoring",
        },
        importance: {
          weight: COMMIT_SCORE_WEIGHTS.CODE_OUTPUT / 100,
          formula: `Commits × ${COMMIT_SCORE_WEIGHTS.CODE_OUTPUT / 100}`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: COMMIT_SCORE_WEIGHTS.EFFICIENCY / 100,
          formula: `Commits × ${COMMIT_SCORE_WEIGHTS.EFFICIENCY / 100}`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: COMMIT_SCORE_WEIGHTS.MATURITY_BONUS / 100,
          formula: `Commits × ${COMMIT_SCORE_WEIGHTS.MATURITY_BONUS / 100}`,
          description: "Sustainability analysis scoring",
        },
      },
    },
    {
      dataType: "contributedRepos",
      displayName: "Contributed Repos",
      engines: {
        quantity: {
          weight: COMMIT_SCORE_WEIGHTS.CONSISTENCY / 100,
          formula: `Repos × ${COMMIT_SCORE_WEIGHTS.CONSISTENCY / 100}`,
          description: "Basic contribution breadth scoring",
        },
        importance: {
          weight: COMMIT_SCORE_WEIGHTS.CONSISTENCY / 100,
          formula: `Repos × ${COMMIT_SCORE_WEIGHTS.CONSISTENCY / 100}`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: COMMIT_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
          formula: `Repos × ${COMMIT_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100}`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "pullRequests",
      displayName: "Pull Requests",
      engines: {
        quantity: {
          weight: COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION / 100,
          formula: `PRs × ${
            COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION / 100
          }`,
          description: "Basic collaboration ability scoring",
        },
        importance: {
          weight: COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION / 100,
          formula: `PRs × ${
            COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION / 100
          }`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY / 100,
          formula: `PRs × ${
            COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY / 100
          }`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "reviews",
      displayName: "Reviews",
      engines: {
        quantity: {
          weight: COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM / 100,
          formula: `Reviews × ${
            COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM / 100
          }`,
          description: "Basic review professionalism scoring",
        },
        importance: {
          weight: COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM / 100,
          formula: `Reviews × ${
            COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM / 100
          }`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY / 100,
          formula: `Reviews × ${
            COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY / 100
          }`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "issues",
      displayName: "Issues",
      engines: {
        quantity: {
          weight: COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT / 100,
          formula: `Issues × ${
            COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT / 100
          }`,
          description: "Basic community engagement scoring",
        },
        importance: {
          weight: COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT / 100,
          formula: `Issues × ${
            COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT / 100
          }`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: 0,
          formula: "0",
          description: "No quality analysis",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "totalStars",
      displayName: "Total Stars",
      engines: {
        quantity: {
          weight: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
          formula: `Stars × ${INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100}`,
          description: "Basic technical impact scoring",
        },
        importance: {
          weight: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
          formula: `Stars × ${INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100}`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
          formula: `Stars × ${INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100}`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "totalForks",
      displayName: "Total Forks",
      engines: {
        quantity: {
          weight: 0,
          formula: "0",
          description: "No basic scoring",
        },
        importance: {
          weight: 0,
          formula: "0",
          description: "No importance analysis",
        },
        quality: {
          weight: INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100,
          formula: `Forks × ${INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT / 100}`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "followers",
      displayName: "Followers",
      engines: {
        quantity: {
          weight: INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100,
          formula: `Followers × ${
            INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100
          }`,
          description: "Basic community leadership scoring",
        },
        importance: {
          weight: INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100,
          formula: `Followers × ${
            INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP / 100
          }`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: 0,
          formula: "0",
          description: "No quality analysis",
        },
        sustainability: {
          weight: 0.15,
          formula: "Followers × 0.15",
          description: "Sustainability analysis scoring",
        },
      },
    },
    {
      dataType: "following",
      displayName: "Following",
      engines: {
        quantity: {
          weight: 0,
          formula: "0",
          description: "No basic scoring",
        },
        importance: {
          weight: 0,
          formula: "0",
          description: "No importance analysis",
        },
        quality: {
          weight: 0,
          formula: "0",
          description: "No quality analysis",
        },
        sustainability: {
          weight: 0.15,
          formula: "Following × 0.15",
          description: "Sustainability analysis scoring",
        },
      },
    },
    {
      dataType: "publicRepos",
      displayName: "Public Repos",
      engines: {
        quantity: {
          weight: EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH / 100,
          formula: `PublicRepos × ${
            EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH / 100
          }`,
          description: "Basic development career depth scoring",
        },
        importance: {
          weight: EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH / 100,
          formula: `PublicRepos × ${
            EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH / 100
          }`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH / 100,
          formula: `PublicRepos × ${
            EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH / 100
          }`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "languageDiversity",
      displayName: "Language Diversity",
      engines: {
        quantity: {
          weight: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100,
          formula: `Languages × ${
            EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100
          }`,
          description: "Basic technical diversity scoring",
        },
        importance: {
          weight: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100,
          formula: `Languages × ${
            EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100
          }`,
          description: "Importance analysis scoring",
        },
        quality: {
          weight: EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100,
          formula: `Languages × ${
            EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY / 100
          }`,
          description: "Quality analysis scoring",
        },
        sustainability: {
          weight: 0,
          formula: "0",
          description: "No sustainability analysis impact",
        },
      },
    },
    {
      dataType: "accountAge",
      displayName: "Account Age",
      engines: {
        quantity: {
          weight: 0,
          formula: "0",
          description: "No basic scoring",
        },
        importance: {
          weight: 0,
          formula: "0",
          description: "No importance analysis",
        },
        quality: {
          weight: 0,
          formula: "0",
          description: "No quality analysis",
        },
        sustainability: {
          weight: 1.0,
          formula: "AccountAge × 1.0",
          description: "Sustainability analysis scoring",
        },
      },
    },
  ],
};
