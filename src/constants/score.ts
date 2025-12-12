/**
 * 评分系统常量配置
 *
 * 此文件包含重构后的评分系统常量，实现计算逻辑与权重配置的分离
 * 所有子函数返回百分制分数，权重配置使用比例形式
 */

// ============================================================================
// 通用评分常量
// ============================================================================

/** 最大评分值 */
export const MAX_SCORE = 100;

/** 最小评分值 */
export const MIN_SCORE = 0;

/** 评分精度（小数位数） */
export const SCORE_PRECISION = 100;

/** 对数增长模型的最大倍数 */
export const LOG_GROWTH_MAX_MULTIPLIER = 20;

// ============================================================================
// 等级判定常量
// ============================================================================

/** 突出领域标准阈值 */
export const EXCELLENT_THRESHOLD = 80;

/** 基础合格标准阈值 */
export const GOOD_THRESHOLD = 60;

// ============================================================================
// 代码提交型评分权重配置 (Commit Score)
// ============================================================================

/** 代码提交型评分各子维度权重配置 (使用比例形式) */
export const COMMIT_SCORE_WEIGHTS = {
  /** 代码产出质量评分权重 */
  CODE_OUTPUT: 0.3, // 30%
  /** 贡献一致性评分权重 */
  CONSISTENCY: 0.25, // 25%
  /** 技术影响力评分权重 */
  TECHNICAL_IMPACT: 0.2, // 20%
  /** 效率与质量平衡评分权重 */
  EFFICIENCY: 0.15, // 15%
  /** 账号成熟度加成权重 */
  MATURITY_BONUS: 0.1, // 10%
} as const;

// ============================================================================
// 代码提交型评分计算常量
// ============================================================================

/** 代码产出质量评分阈值 */
export const CODE_OUTPUT_THRESHOLDS = {
  /** 新手阶段上限 */
  BEGINNER: 100,
  /** 成长阶段上限 */
  INTERMEDIATE: 500,
  /** 熟练阶段上限 */
  ADVANCED: 2000,
} as const;

/** 代码产出质量评分分值 (百分制) */
export const CODE_OUTPUT_SCORES = {
  /** 新手阶段最大分值 */
  BEGINNER_MAX: 30,
  /** 成长阶段最大分值 */
  INTERMEDIATE_MAX: 60,
  /** 熟练阶段最大分值 */
  ADVANCED_MAX: 100,
} as const;

/** 贡献一致性评分阈值 */
export const CONSISTENCY_THRESHOLDS = {
  /** 基础阶段上限 */
  BASIC: 5,
  /** 稳定阶段上限 */
  STABLE: 20,
  /** 广泛贡献者阈值 */
  WIDE_CONTRIBUTOR: 30,
  /** 稳定贡献者阈值 */
  STABLE_CONTRIBUTOR: 15,
  /** 活跃贡献者阈值 */
  ACTIVE_CONTRIBUTOR: 8,
} as const;

/** 贡献一致性评分分值 (百分制) */
export const CONSISTENCY_SCORES = {
  /** 基础阶段最大分值 */
  BASIC_MAX: 40,
  /** 稳定阶段最大分值 */
  STABLE_MAX: 80,
  /** 广泛贡献者加成 */
  WIDE_CONTRIBUTOR_BONUS: 20,
  /** 稳定贡献者加成 */
  STABLE_CONTRIBUTOR_BONUS: 15,
  /** 活跃贡献者加成 */
  ACTIVE_CONTRIBUTOR_BONUS: 10,
} as const;

/** 技术影响力评分阈值 */
export const TECHNICAL_IMPACT_THRESHOLDS = {
  /** 技术专家级贡献阈值 */
  EXPERT: 50,
  /** 高质量技术贡献阈值 */
  HIGH_QUALITY: 20,
  /** 良好技术贡献阈值 */
  GOOD_QUALITY: 10,
} as const;

/** 技术影响力评分分值 (百分制) */
export const TECHNICAL_IMPACT_SCORES = {
  /** 基础影响力最大分值 */
  BASE_MAX: 70,
  /** 技术专家级贡献加成 */
  EXPERT_BONUS: 30,
  /** 高质量技术贡献加成 */
  HIGH_QUALITY_BONUS: 20,
  /** 良好技术贡献加成 */
  GOOD_QUALITY_BONUS: 10,
} as const;

/** 效率评分线性节点配置 (基于平均每个仓库的commit数) */
export const EFFICIENCY_LINEAR_NODES = {
  /** 节点1: 极低效率 (0-1 commits/repo) */
  VERY_LOW: {
    threshold: 1,
    score: 0,
  },
  /** 节点2: 低效率 (1-10 commits/repo) */
  LOW: {
    threshold: 10,
    score: 25,
  },
  /** 节点3: 中等效率 (10-50 commits/repo) */
  MEDIUM: {
    threshold: 50,
    score: 50,
  },
  /** 节点4: 高效率 (50-100 commits/repo) */
  HIGH: {
    threshold: 100,
    score: 75,
  },
  /** 节点5: 极高效率 (100+ commits/repo) */
  VERY_HIGH: {
    threshold: Infinity,
    score: 100,
  },
} as const;

/** 账号成熟度评分阈值（进入各阶段的最低年龄） */
export const ACCOUNT_MATURITY_THRESHOLDS = {
  /** 进入初级阶段：1年 */
  JUNIOR: 1,
  /** 进入中级阶段：2年 */
  INTERMEDIATE: 2,
  /** 进入高级阶段：3年 */
  SENIOR: 3,
  /** 进入专家阶段：5年 */
  EXPERT: 5,
  /** 进入资深阶段：8年 */
  VETERAN: 8,
} as const;

/** 账号成熟度基础分（完全基于账号年龄，不考虑活跃度） */
export const ACCOUNT_MATURITY_BASE_SCORES = {
  /** 新手阶段基础分：0-1年 */
  BEGINNER: 20,
  /** 初级阶段基础分：1-2年 */
  JUNIOR: 35,
  /** 中级阶段基础分：2-3年 */
  INTERMEDIATE: 50,
  /** 高级阶段基础分：3-5年 */
  SENIOR: 70,
  /** 专家阶段基础分：5-8年 */
  EXPERT: 85,
  /** 资深阶段基础分：8年以上 */
  VETERAN: 100,
} as const;

/** 活跃度调整系数配置 */
export const ACTIVITY_ADJUSTMENT_CONFIG = {
  /** 最低活跃度系数（即使0提交也有此系数） */
  MIN_FACTOR: 0.5,
  /** 最高活跃度系数 */
  MAX_FACTOR: 1.0,
  /** 年均提交数基准值（达到此值即为满活跃度） */
  BASELINE_ANNUAL_COMMITS: 50,
} as const;

// ============================================================================
// 协作交流型评分权重配置 (Collaboration Score)
// ============================================================================

/** 协作交流型评分各子维度权重配置 (使用比例形式) */
export const COLLABORATION_SCORE_WEIGHTS = {
  /** 主动协作能力评分权重 */
  ACTIVE_COLLABORATION: 0.34, // 34%
  /** 代码审查专业度评分权重 */
  REVIEW_PROFESSIONALISM: 0.255, // 25.5%
  /** 社区参与广度评分权重 */
  COMMUNITY_ENGAGEMENT: 0.17, // 17%
  /** 协作效率与质量评分权重 */
  COLLABORATION_EFFICIENCY: 0.085, // 8.5%
  /** 社交网络活跃度评分权重 */
  SOCIAL_NETWORK: 0.15, // 15%
} as const;

// ============================================================================
// 协作交流型评分计算常量
// ============================================================================

/** 主动协作评分阈值 */
export const ACTIVE_COLLABORATION_THRESHOLDS = {
  /** 初学协作阶段上限 */
  BEGINNER: 20,
  /** 熟练协作阶段上限 */
  INTERMEDIATE: 80,
  /** 高频协作者阈值 */
  HIGH_FREQUENCY: 100,
  /** 稳定协作者阈值 */
  STABLE: 50,
  /** 活跃协作者阈值 */
  ACTIVE: 25,
} as const;

/** 主动协作评分分值 (百分制) */
export const ACTIVE_COLLABORATION_SCORES = {
  /** 初学协作阶段最大分值 */
  BEGINNER_MAX: 40,
  /** 熟练协作阶段最大分值 */
  INTERMEDIATE_MAX: 80,
  /** 高频协作者加成 */
  HIGH_FREQUENCY_BONUS: 20,
  /** 稳定协作者加成 */
  STABLE_BONUS: 15,
  /** 活跃协作者加成 */
  ACTIVE_BONUS: 10,
} as const;

/** 代码审查评分阈值 */
export const REVIEW_THRESHOLDS = {
  /** 审查新手阶段上限 */
  BEGINNER: 15,
  /** 审查熟练阶段上限 */
  INTERMEDIATE: 60,
  /** 高质量审查者比例阈值 */
  HIGH_QUALITY_RATIO: 0.5,
  /** 积极审查者比例阈值 */
  ACTIVE_RATIO: 0.2,
} as const;

/** 代码审查评分分值 (百分制) */
export const REVIEW_SCORES = {
  /** 审查新手阶段最大分值 */
  BEGINNER_MAX: 40,
  /** 审查熟练阶段最大分值 */
  INTERMEDIATE_MAX: 80,
  /** 高质量审查者加成 */
  HIGH_QUALITY_BONUS: 20,
  /** 积极审查者加成 */
  ACTIVE_BONUS: 10,
} as const;

/** 社区参与评分阈值 */
export const COMMUNITY_ENGAGEMENT_THRESHOLDS = {
  /** 高度参与阈值 */
  HIGH_PARTICIPATION: 50,
  /** 积极参与阈值 */
  ACTIVE_PARTICIPATION: 20,
  /** 基础参与阈值 */
  BASIC_PARTICIPATION: 10,
} as const;

/** 社区参与评分分值 (百分制) */
export const COMMUNITY_ENGAGEMENT_SCORES = {
  /** 基础参与最大分值 */
  BASE_MAX: 60,
  /** 高度参与加成 */
  HIGH_PARTICIPATION_BONUS: 40,
  /** 积极参与加成 */
  ACTIVE_PARTICIPATION_BONUS: 25,
  /** 基础参与加成 */
  BASIC_PARTICIPATION_BONUS: 15,
} as const;

/** 社交网络评分阈值 */
export const SOCIAL_NETWORK_THRESHOLDS = {
  /** 平衡社交网络比例下限 */
  BALANCED_MIN: 0.1,
  /** 平衡社交网络比例上限 */
  BALANCED_MAX: 2.0,
  /** 较为平衡比例下限 */
  REASONABLE_MIN: 0.05,
  /** 较为平衡比例上限 */
  REASONABLE_MAX: 5.0,
} as const;

/** 社交网络评分分值 (百分制) */
export const SOCIAL_NETWORK_SCORES = {
  /** 平衡的社交网络分值 */
  BALANCED: 80,
  /** 较为平衡分值 */
  REASONABLE: 60,
} as const;

// ============================================================================
// 开源影响型评分权重配置 (Influence Score)
// ============================================================================

/** 开源影响型评分各子维度权重配置 (使用比例形式) */
export const INFLUENCE_SCORE_WEIGHTS = {
  /** 技术作品影响力评分权重 */
  TECHNICAL_IMPACT: 0.35, // 35%
  /** 社区领导力评分权重 */
  COMMUNITY_LEADERSHIP: 0.25, // 25%
  /** 影响力增长潜力评分权重 */
  INFLUENCE_GROWTH: 0.2, // 20%
  /** 影响力质量与深度评分权重 */
  INFLUENCE_QUALITY: 0.1, // 10%
  /** 影响力持续性评分权重 */
  INFLUENCE_SUSTAINABILITY: 0.1, // 10%
} as const;

// ============================================================================
// 开源影响型评分计算常量
// ============================================================================

/** 技术作品影响力评分阈值 */
export const TECHNICAL_WORK_IMPACT_THRESHOLDS = {
  /** 新手阶段上限 */
  BEGINNER: 50,
  /** 成长阶段上限 */
  INTERMEDIATE: 200,
  /** 熟练阶段上限 */
  ADVANCED: 1000,
} as const;

/** 技术作品影响力评分分值 (百分制) */
export const TECHNICAL_WORK_IMPACT_SCORES = {
  /** 新手阶段最大分值 */
  BEGINNER_MAX: 40,
  /** 成长阶段最大分值 */
  INTERMEDIATE_MAX: 70,
  /** 熟练阶段最大分值 */
  ADVANCED_MAX: 100,
  /** 高影响力项目加成 */
  HIGH_IMPACT_BONUS: 10,
  /** 有影响力项目加成 */
  MEDIUM_IMPACT_BONUS: 5,
} as const;

/** 社区领导力评分阈值 */
export const COMMUNITY_LEADERSHIP_THRESHOLDS = {
  /** 新手阶段上限 */
  BEGINNER: 100,
  /** 成长阶段上限 */
  INTERMEDIATE: 500,
  /** 熟练阶段上限 */
  ADVANCED: 2000,
} as const;

/** 社区领导力评分分值 (百分制) */
export const COMMUNITY_LEADERSHIP_SCORES = {
  /** 新手阶段最大分值 */
  BEGINNER_MAX: 40,
  /** 成长阶段最大分值 */
  INTERMEDIATE_MAX: 70,
  /** 熟练阶段最大分值 */
  ADVANCED_MAX: 100,
  /** 高影响力领导者加成 */
  HIGH_LEADER_BONUS: 10,
  /** 有影响力领导者加成 */
  MEDIUM_LEADER_BONUS: 5,
} as const;

/** 影响力增长潜力评分阈值 */
export const INFLUENCE_GROWTH_THRESHOLDS = {
  /** 快速增长技术影响力阈值 */
  HIGH_STAR_GROWTH: 100,
  /** 稳定增长技术影响力阈值 */
  MEDIUM_STAR_GROWTH: 20,
  /** 基础技术影响力增长阈值 */
  BASIC_STAR_GROWTH: 5,
  /** 快速增长社区影响力阈值 */
  HIGH_FOLLOWER_GROWTH: 50,
  /** 稳定增长社区影响力阈值 */
  MEDIUM_FOLLOWER_GROWTH: 10,
  /** 基础社区影响力增长阈值 */
  BASIC_FOLLOWER_GROWTH: 2,
} as const;

/** 影响力增长潜力评分分值 (百分制) */
export const INFLUENCE_GROWTH_SCORES = {
  /** 快速增长技术影响力分值 */
  HIGH_STAR_GROWTH: 60,
  /** 稳定增长技术影响力分值 */
  MEDIUM_STAR_GROWTH: 40,
  /** 基础技术影响力增长分值 */
  BASIC_STAR_GROWTH: 25,
  /** 缓慢技术影响力增长分值 */
  LOW_STAR_GROWTH: 10,
  /** 快速增长社区影响力分值 */
  HIGH_FOLLOWER_GROWTH: 40,
  /** 稳定增长社区影响力分值 */
  MEDIUM_FOLLOWER_GROWTH: 25,
  /** 基础社区影响力增长分值 */
  BASIC_FOLLOWER_GROWTH: 15,
  /** 缓慢社区影响力增长分值 */
  LOW_FOLLOWER_GROWTH: 5,
} as const;

/** 影响力质量评分阈值 */
export const INFLUENCE_QUALITY_THRESHOLDS = {
  /** 优秀影响力质量比例下限 */
  EXCELLENT_RATIO_MIN: 3,
  /** 优秀影响力质量比例上限 */
  EXCELLENT_RATIO_MAX: 10,
  /** 良好影响力质量比例下限 */
  GOOD_RATIO_MIN: 1,
  /** 良好影响力质量比例上限 */
  GOOD_RATIO_MAX: 20,
  /** 有影响力项目阈值 */
  IMPACTFUL_PROJECT: 10,
  /** 真实影响力阈值 */
  REAL_IMPACT_STARS: 10,
  /** 真实影响力Forks阈值 */
  REAL_IMPACT_FORKS: 5,
  /** 一定影响力阈值 */
  SOME_IMPACT: 5,
} as const;

/** 影响力质量评分分值 (百分制) */
export const INFLUENCE_QUALITY_SCORES = {
  /** 优秀的影响力质量分值 */
  EXCELLENT_QUALITY: 50,
  /** 良好的影响力质量分值 */
  GOOD_QUALITY: 30,
  /** 基础影响力质量分值 */
  BASIC_QUALITY: 20,
  /** 有一定影响力分值 */
  SOME_IMPACT: 30,
  /** 真实的技术影响力分值 */
  REAL_IMPACT: 30,
  /** 一定的真实性分值 */
  SOME_AUTHENTICITY: 20,
} as const;

/** 影响力持续性评分阈值 */
export const INFLUENCE_SUSTAINABILITY_THRESHOLDS = {
  /** 高持续增长年均Stars阈值 */
  HIGH_ANNUAL_STARS: 100,
  /** 高持续增长年均Followers阈值 */
  HIGH_ANNUAL_FOLLOWERS: 20,
  /** 稳定增长年均Stars阈值 */
  MEDIUM_ANNUAL_STARS: 50,
  /** 稳定增长年均Followers阈值 */
  MEDIUM_ANNUAL_FOLLOWERS: 10,
  /** 缓慢增长年均Stars阈值 */
  LOW_ANNUAL_STARS: 10,
  /** 缓慢增长年均Followers阈值 */
  LOW_ANNUAL_FOLLOWERS: 5,
  /** 学习态度关注数阈值 */
  LEARNING_FOLLOWING_THRESHOLD: 50,
} as const;

/** 影响力持续性评分分值 (百分制) */
export const INFLUENCE_SUSTAINABILITY_SCORES = {
  /** 高持续增长分值 */
  HIGH_GROWTH: 80,
  /** 稳定增长分值 */
  STABLE_GROWTH: 60,
  /** 缓慢增长分值 */
  SLOW_GROWTH: 40,
  /** 基础分分值 */
  BASE_SCORE: 20,
  /** 学习态度最大加成 */
  LEARNING_BONUS_MAX: 20,
} as const;

// ============================================================================
// 学习探索型评分权重配置 (Exploration Score)
// ============================================================================

/** 学习探索型评分各子维度权重配置 (使用比例形式) */
export const EXPLORATION_SCORE_WEIGHTS = {
  /** 开发生涯深度评分权重 */
  CAREER_DEPTH: 0.2, // 20%
  /** 技术多样性评分权重 */
  TECHNICAL_DIVERSITY: 0.25, // 25%
  /** 学习活跃度评分权重 */
  LEARNING_ACTIVITY: 0.25, // 25%
  /** 成长潜力评分权重 */
  GROWTH_POTENTIAL: 0.15, // 15%
  /** 学习网络活跃度评分权重 */
  LEARNING_NETWORK: 0.15, // 15%
} as const;

// ============================================================================
// 学习探索型评分计算常量
// ============================================================================

/** 开发生涯深度评分阈值 */
export const CAREER_DEPTH_THRESHOLDS = {
  /** 新手期上限 */
  BEGINNER: 5,
  /** 成长期上限 */
  INTERMEDIATE: 15,
  /** 熟练期上限 */
  ADVANCED: 30,
} as const;

/** 开发生涯深度评分分值 (百分制) */
export const CAREER_DEPTH_SCORES = {
  /** 新手期最大分值 */
  BEGINNER_MAX: 40,
  /** 成长期最大分值 */
  INTERMEDIATE_MAX: 70,
  /** 熟练期最大分值 */
  ADVANCED_MAX: 100,
  /** 丰富经验加成 */
  RICH_EXPERIENCE_BONUS: 10,
} as const;

/** 技术多样性评分阈值 */
export const TECHNICAL_DIVERSITY_THRESHOLDS = {
  /** 中级多样性阈值 */
  INTERMEDIATE: 5,
  /** 高级多样性阈值 */
  ADVANCED: 8,
} as const;

/** 技术多样性评分分值 (百分制) */
export const TECHNICAL_DIVERSITY_SCORES = {
  /** 中级多样性最大分值 */
  INTERMEDIATE_MAX: 70,
  /** 高级多样性最大分值 */
  ADVANCED_MAX: 100,
  /** 项目多样性基础分值 */
  PROJECT_DIVERSITY_BASE: 40,
  /** 全面探索者加成 */
  COMPREHENSIVE_EXPLORER_BONUS: 20,
  /** 积极探索者加成 */
  ACTIVE_EXPLORER_BONUS: 10,
} as const;

/** 学习活跃度评分阈值 */
export const LEARNING_ACTIVITY_THRESHOLDS = {
  /** 新手期上限 */
  BEGINNER: 10,
  /** 成长期上限 */
  INTERMEDIATE: 25,
} as const;

/** 学习活跃度评分分值 (百分制) */
export const LEARNING_ACTIVITY_SCORES = {
  /** 新手期最大分值 */
  BEGINNER_MAX: 50,
  /** 成长期最大分值 */
  INTERMEDIATE_MAX: 100,
  /** 持续学习者加成 */
  CONTINUOUS_LEARNER_BONUS: 20,
  /** 稳定学习者加成 */
  STABLE_LEARNER_BONUS: 10,
} as const;

/** 成长潜力评分阈值 */
export const GROWTH_POTENTIAL_THRESHOLDS = {
  /** 中级潜力阈值 */
  INTERMEDIATE: 5,
  /** 高级潜力阈值 */
  ADVANCED: 8,
} as const;

/** 成长潜力评分分值 (百分制) */
export const GROWTH_POTENTIAL_SCORES = {
  /** 中级潜力最大分值 */
  INTERMEDIATE_MAX: 70,
  /** 高级潜力最大分值 */
  ADVANCED_MAX: 100,
  /** 高成长潜力加成 */
  HIGH_POTENTIAL_BONUS: 20,
  /** 良好成长潜力加成 */
  GOOD_POTENTIAL_BONUS: 10,
} as const;

/** 学习网络活跃度评分阈值 */
export const LEARNING_NETWORK_THRESHOLDS = {
  /** 广泛学习网络阈值 */
  EXTENSIVE: 200,
  /** 良好学习网络阈值 */
  GOOD: 100,
  /** 基础学习网络阈值 */
  BASIC: 50,
  /** 有限学习网络阈值 */
  LIMITED: 20,
} as const;

/** 学习网络活跃度评分分值 (百分制) */
export const LEARNING_NETWORK_SCORES = {
  /** 广泛学习网络分值 */
  EXTENSIVE: 80,
  /** 良好学习网络分值 */
  GOOD: 60,
  /** 基础学习网络分值 */
  BASIC: 40,
  /** 有限学习网络分值 */
  LIMITED: 20,
  /** 较少学习网络分值 */
  MINIMAL: 10,
  /** 学习持续性最大加成 */
  CONSISTENCY_BONUS_MAX: 70,
} as const;

// ============================================================================
// 综合评分常量
// ============================================================================

/** 四维度均衡权重 */
export const DIMENSION_WEIGHTS = {
  /** 代码架构师维度权重 */
  CODE_ARCHITECT: 0.25,
  /** 社区建设者维度权重 */
  COMMUNITY_BUILDER: 0.25,
  /** 开源先锋维度权重 */
  OPEN_SOURCE_PIONEER: 0.25,
  /** 创新探索者维度权重 */
  INNOVATION_EXPLORER: 0.25,
} as const;

/** 数据版本标识 */
export const DATA_VERSION = "v4.2";

// ============================================================================
// 类型定义
// ============================================================================

export type CommitScoreWeights = typeof COMMIT_SCORE_WEIGHTS;
export type CollaborationScoreWeights = typeof COLLABORATION_SCORE_WEIGHTS;
export type InfluenceScoreWeights = typeof INFLUENCE_SCORE_WEIGHTS;
export type ExplorationScoreWeights = typeof EXPLORATION_SCORE_WEIGHTS;
export type DimensionWeights = typeof DIMENSION_WEIGHTS;
