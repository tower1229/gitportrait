import { getAllDimensionConfigs } from "@/shared/constants/dimensions";
import {
  MAX_SCORE,
  MIN_SCORE,
  LOG_GROWTH_MAX_MULTIPLIER,
  SCORE_PRECISION,
  EXCELLENT_THRESHOLD,
  GOOD_THRESHOLD,
  COMMIT_SCORE_WEIGHTS,
  CODE_OUTPUT_THRESHOLDS,
  CODE_OUTPUT_SCORES,
  CONSISTENCY_THRESHOLDS,
  CONSISTENCY_SCORES,
  TECHNICAL_IMPACT_THRESHOLDS,
  TECHNICAL_IMPACT_SCORES,
  EFFICIENCY_LINEAR_NODES,
  ACCOUNT_MATURITY_THRESHOLDS,
  ACCOUNT_MATURITY_BASE_SCORES,
  ACTIVITY_ADJUSTMENT_CONFIG,
  COLLABORATION_SCORE_WEIGHTS,
  ACTIVE_COLLABORATION_THRESHOLDS,
  ACTIVE_COLLABORATION_SCORES,
  REVIEW_THRESHOLDS,
  REVIEW_SCORES,
  COMMUNITY_ENGAGEMENT_THRESHOLDS,
  COMMUNITY_ENGAGEMENT_SCORES,
  SOCIAL_NETWORK_THRESHOLDS,
  SOCIAL_NETWORK_SCORES,
  INFLUENCE_SCORE_WEIGHTS,
  TECHNICAL_WORK_IMPACT_THRESHOLDS,
  TECHNICAL_WORK_IMPACT_SCORES,
  COMMUNITY_LEADERSHIP_THRESHOLDS,
  COMMUNITY_LEADERSHIP_SCORES,
  INFLUENCE_GROWTH_THRESHOLDS,
  INFLUENCE_GROWTH_SCORES,
  INFLUENCE_QUALITY_THRESHOLDS,
  INFLUENCE_QUALITY_SCORES,
  INFLUENCE_SUSTAINABILITY_THRESHOLDS,
  INFLUENCE_SUSTAINABILITY_SCORES,
  EXPLORATION_SCORE_WEIGHTS,
  CAREER_DEPTH_THRESHOLDS,
  CAREER_DEPTH_SCORES,
  TECHNICAL_DIVERSITY_THRESHOLDS,
  TECHNICAL_DIVERSITY_SCORES,
  LEARNING_ACTIVITY_THRESHOLDS,
  LEARNING_ACTIVITY_SCORES,
  GROWTH_POTENTIAL_THRESHOLDS,
  GROWTH_POTENTIAL_SCORES,
  LEARNING_NETWORK_THRESHOLDS,
  LEARNING_NETWORK_SCORES,
  DIMENSION_WEIGHTS,
  DATA_VERSION,
} from "@/shared/constants/score";

// Type definitions
export interface DimensionScores {
  commitScore: number;
  collaborationScore: number;
  influenceScore: number;
  explorationScore: number;
}

export interface MultiDimensionScore extends DimensionScores {
  overallGrade: string;
  totalScore: number;
  bestDimension: string;
  bestDimensionScore: number;
  dataVersion: string;
  calculatedAt: number;
}

// 辅助函数：计算单维度直接得分（基于对数增长模型）
// 注意：此函数定义了统一的对数增长模型，但实际评分中不同维度使用分段线性算法
// 这是有意为之的设计，因为不同维度的评估方式应该有所差异
export function calculateDirectScore(
  value: number,
  baseValue: number,
  maxScore: number = MAX_SCORE
): number {
  if (value <= 0) return MIN_SCORE;

  // 使用对数增长模型：score = maxScore * log(1 + value/baseValue) / log(1 + maxMultiplier)
  // 当 value = baseValue 时，得分约为 maxScore * 0.5
  // 当 value = baseValue * 10 时，得分约为 maxScore * 0.85
  const score =
    (maxScore * Math.log(1 + value / baseValue)) /
    Math.log(1 + LOG_GROWTH_MAX_MULTIPLIER);

  return Math.min(maxScore, Math.max(MIN_SCORE, score));
}

// 代码提交型评分计算 - V4.2 智能算法（重构：计算逻辑与权重分离）
export function calculateCommitScore(
  commits: number,
  contributedRepos: number,
  createdAt: number
): number {
  // 1. 💻 代码产出质量评分 (数量分析)
  const codeOutputScore = calculateCodeOutputScore(commits);

  // 2. 📈 贡献一致性评分 (数量分析) - 基于贡献仓库数评估
  const consistencyScore =
    calculateContributionConsistencyScore(contributedRepos);

  // 3. 🎯 技术影响力评分 (重要性分析) - 基于仓库贡献广度
  const technicalImpactScore = calculateTechnicalImpactScore(contributedRepos);

  // 4. ⏱️ 效率与质量平衡评分 (质量分析)
  const efficiencyScore = calculateEfficiencyScore(commits, contributedRepos);

  // 5. 🎯 账号成熟度加成 (持续性分析)
  const maturityBonus = calculateAccountMaturityBonus(createdAt, commits);

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    codeOutputScore * COMMIT_SCORE_WEIGHTS.CODE_OUTPUT +
    consistencyScore * COMMIT_SCORE_WEIGHTS.CONSISTENCY +
    technicalImpactScore * COMMIT_SCORE_WEIGHTS.TECHNICAL_IMPACT +
    efficiencyScore * COMMIT_SCORE_WEIGHTS.EFFICIENCY +
    maturityBonus * COMMIT_SCORE_WEIGHTS.MATURITY_BONUS;

  return (
    Math.round(
      Math.min(MAX_SCORE, Math.max(MIN_SCORE, totalScore)) * SCORE_PRECISION
    ) / SCORE_PRECISION
  );
}

// 协作交流型评分计算 - V4.2 智能算法（重构：计算逻辑与权重分离）
export function calculateCollaborationScore(
  pullRequests: number,
  reviews: number,
  issues: number,
  following: number,
  followers: number
): number {
  // 1. 🤝 主动协作能力评分 (数量分析)
  const activeCollaborationScore =
    calculateActiveCollaborationScore(pullRequests);

  // 2. 🔍 代码审查专业度评分 (质量分析)
  const reviewProfessionalismScore = calculateReviewProfessionalismScore(
    reviews,
    pullRequests
  );

  // 3. 🌍 社区参与广度评分 (数量分析)
  const communityEngagementScore = calculateCommunityEngagementScore(issues);

  // 4. 🎯 协作效率与质量评分 (质量分析)
  const collaborationEfficiencyScore = calculateCollaborationEfficiencyScore(
    pullRequests,
    reviews,
    issues
  );

  // 5. 🌐 社交网络活跃度评分 (质量分析)
  const socialNetworkScore = calculateSocialNetworkScore(following, followers);

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    activeCollaborationScore *
      COLLABORATION_SCORE_WEIGHTS.ACTIVE_COLLABORATION +
    reviewProfessionalismScore *
      COLLABORATION_SCORE_WEIGHTS.REVIEW_PROFESSIONALISM +
    communityEngagementScore *
      COLLABORATION_SCORE_WEIGHTS.COMMUNITY_ENGAGEMENT +
    collaborationEfficiencyScore *
      COLLABORATION_SCORE_WEIGHTS.COLLABORATION_EFFICIENCY +
    socialNetworkScore * COLLABORATION_SCORE_WEIGHTS.SOCIAL_NETWORK;

  return (
    Math.round(
      Math.min(MAX_SCORE, Math.max(MIN_SCORE, totalScore)) * SCORE_PRECISION
    ) / SCORE_PRECISION
  );
}

// 开源影响型评分计算 - V4.2 智能算法（优化影响力深度评估）
export function calculateInfluenceScore(
  totalStars: number,
  totalForks: number,
  followers: number,
  following: number,
  createdAt: number
): number {
  // 1. 🌟 技术作品影响力评分 (数量分析)
  const technicalImpactScore = calculateTechnicalWorkImpactScore(totalStars);

  // 2. 👥 社区领导力评分 (数量分析)
  const communityLeadershipScore = calculateCommunityLeadershipScore(followers);

  // 3. 📈 影响力增长潜力评分 (重要性分析)
  const influenceGrowthScore = calculateInfluenceGrowthScore(
    totalStars,
    followers
  );

  // 4. 🎯 影响力质量与深度评分 (质量分析)
  const influenceQualityScore = calculateInfluenceQualityScore(
    totalStars,
    totalForks
  );

  // 5. 🔄 影响力持续性评分 (持续性分析)
  const influenceSustainabilityScore = calculateInfluenceSustainability(
    totalStars,
    followers,
    following,
    createdAt
  );

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    technicalImpactScore * INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT +
    communityLeadershipScore * INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP +
    influenceGrowthScore * INFLUENCE_SCORE_WEIGHTS.INFLUENCE_GROWTH +
    influenceQualityScore * INFLUENCE_SCORE_WEIGHTS.INFLUENCE_QUALITY +
    influenceSustainabilityScore *
      INFLUENCE_SCORE_WEIGHTS.INFLUENCE_SUSTAINABILITY;

  return (
    Math.round(
      Math.min(Math.max(totalScore, MIN_SCORE), MAX_SCORE) * SCORE_PRECISION
    ) / SCORE_PRECISION
  );
}

// 学习探索型评分计算 - V4.2 智能算法（增加学习网络评估）
export function calculateExplorationScore(
  languageDiversity: number,
  publicRepos: number,
  following: number,
  createdAt: number
): number {
  // 1. 📅 开发生涯深度评分 (数量分析)
  const careerDepthScore = calculateCareerDepthScore(publicRepos);

  // 2. 🌈 技术多样性评分 (质量分析)
  const diversityScore = calculateTechnicalDiversityScore(
    languageDiversity,
    publicRepos
  );

  // 3. 🔄 学习活跃度评分 (数量分析)
  const learningActivityScore = calculateLearningActivityScore(publicRepos);

  // 4. 🌱 成长潜力评分 (质量分析)
  const growthPotentialScore = calculateGrowthPotentialScore(
    languageDiversity,
    publicRepos
  );

  // 5. 🌐 学习网络活跃度评分 (质量分析)
  const learningNetworkScore = calculateLearningNetworkScore(
    following,
    createdAt
  );

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    careerDepthScore * EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH +
    diversityScore * EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY +
    learningActivityScore * EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY +
    growthPotentialScore * EXPLORATION_SCORE_WEIGHTS.GROWTH_POTENTIAL +
    learningNetworkScore * EXPLORATION_SCORE_WEIGHTS.LEARNING_NETWORK;

  return (
    Math.round(
      Math.min(Math.max(totalScore, MIN_SCORE), MAX_SCORE) * SCORE_PRECISION
    ) / SCORE_PRECISION
  );
}

// V4 优化：基于领域突出度的等级判定算法（修复逻辑缺陷）
export function getOptimizedContributionGrade(scores: DimensionScores): string {
  const { commitScore, collaborationScore, influenceScore, explorationScore } =
    scores;
  const allScores = [
    commitScore,
    collaborationScore,
    influenceScore,
    explorationScore,
  ];

  // 定义突出标准

  // 统计突出领域数量
  const excellentDomains = allScores.filter(
    (score) => score >= EXCELLENT_THRESHOLD
  ).length;
  const maxScore = Math.max(...allScores);

  // 基于领域突出度的等级判定
  if (maxScore < GOOD_THRESHOLD) {
    // 最高分连60分都达不到 -> D级
    return "D";
  }

  if (maxScore < EXCELLENT_THRESHOLD) {
    // 最突出领域未达到80分 -> C级
    return "C";
  }

  // 修复逻辑：正确处理所有情况
  if (excellentDomains >= 3) {
    // 三个或四个领域突出 -> S级
    return "S";
  } else if (excellentDomains === 2) {
    // 两个领域突出 -> A级
    return "A";
  } else if (excellentDomains === 1) {
    // 一个领域突出 -> B级
    return "B";
  } else {
    // 当maxScore >= 80但excellentDomains = 0时，返回C
    // 这种情况理论上不应该发生，但作为保险
    return "C";
  }
}

// 获取用户的突出领域信息
export function getExcellentDomains(scores: DimensionScores): {
  count: number;
  domains: Array<{
    name: string;
    score: number;
    label: string;
  }>;
  maxScore: number;
} {
  const dimensions = getAllDimensionConfigs().map((config) => ({
    name: config.scoreKey,
    score: scores[config.scoreKey],
    label: config.label,
  }));

  const excellentDomains = dimensions.filter(
    (d) => d.score >= EXCELLENT_THRESHOLD
  );
  const maxScore = Math.max(...dimensions.map((d) => d.score));

  return {
    count: excellentDomains.length,
    domains: excellentDomains,
    maxScore,
  };
}

// 四维度综合评分计算
export function calculateMultiDimensionScores(data: {
  commits: number;
  contributedRepos: number;
  pullRequests: number;
  reviews: number;
  issues: number;
  totalStars: number;
  totalForks: number;
  followers: number;
  languageDiversity: number;
  publicRepos: number;
  // V4.2 新增参数
  following: number; // 关注数
  createdAt: number; // 账号创建时间（毫秒时间戳）
}): MultiDimensionScore {
  const commitScore = calculateCommitScore(
    data.commits,
    data.contributedRepos,
    data.createdAt
  );

  const collaborationScore = calculateCollaborationScore(
    data.pullRequests,
    data.reviews,
    data.issues,
    data.following,
    data.followers
  );

  const influenceScore = calculateInfluenceScore(
    data.totalStars,
    data.totalForks,
    data.followers,
    data.following,
    data.createdAt
  );

  const explorationScore = calculateExplorationScore(
    data.languageDiversity,
    data.publicRepos,
    data.following,
    data.createdAt
  );

  // V4 优化：使用基于领域突出度的等级判定算法
  const dimensionScores: DimensionScores = {
    commitScore,
    collaborationScore,
    influenceScore,
    explorationScore,
  };

  const overallGrade = getOptimizedContributionGrade(dimensionScores);
  // 计算最佳维度
  const bestDimension = getBestDimension(dimensionScores);
  // 🏆 综合得分计算：四维度均衡平均
  const totalScore =
    Math.floor(
      (commitScore + collaborationScore + influenceScore + explorationScore) *
        DIMENSION_WEIGHTS.CODE_ARCHITECT *
        SCORE_PRECISION
    ) / SCORE_PRECISION;

  return {
    commitScore,
    collaborationScore,
    influenceScore,
    explorationScore,
    overallGrade,
    totalScore,
    bestDimension: bestDimension.label,
    bestDimensionScore: bestDimension.score,
    dataVersion: DATA_VERSION,
    calculatedAt: new Date().getTime(),
  };
}

// 根据多维度评分获取最优维度
export function getBestDimension(scores: DimensionScores): {
  dimension: string;
  score: number;
  label: string;
} {
  const dimensions = getAllDimensionConfigs().map((config) => ({
    key: config.scoreKey,
    score: scores[config.scoreKey],
    label: config.label,
  }));

  const best = dimensions.reduce((prev, current) =>
    current.score > prev.score ? current : prev
  );

  return {
    dimension: best.key,
    score: best.score,
    label: best.label,
  };
}

// ==================== 辅助函数 ====================

// 代码提交型维度的辅助函数
export function calculateCodeOutputScore(commits: number): number {
  // 基础commit产出评分（非线性增长）
  let commitScore: number;
  if (commits <= CODE_OUTPUT_THRESHOLDS.BEGINNER) {
    // 新手阶段：每个commit价值更高
    commitScore =
      (commits / CODE_OUTPUT_THRESHOLDS.BEGINNER) *
      CODE_OUTPUT_SCORES.BEGINNER_MAX;
  } else if (commits <= CODE_OUTPUT_THRESHOLDS.INTERMEDIATE) {
    // 成长阶段：稳定增长
    commitScore =
      CODE_OUTPUT_SCORES.BEGINNER_MAX +
      ((commits - CODE_OUTPUT_THRESHOLDS.BEGINNER) /
        (CODE_OUTPUT_THRESHOLDS.INTERMEDIATE -
          CODE_OUTPUT_THRESHOLDS.BEGINNER)) *
        (CODE_OUTPUT_SCORES.INTERMEDIATE_MAX - CODE_OUTPUT_SCORES.BEGINNER_MAX);
  } else if (commits <= CODE_OUTPUT_THRESHOLDS.ADVANCED) {
    // 熟练阶段：缓慢增长
    commitScore =
      CODE_OUTPUT_SCORES.INTERMEDIATE_MAX +
      ((commits - CODE_OUTPUT_THRESHOLDS.INTERMEDIATE) /
        (CODE_OUTPUT_THRESHOLDS.ADVANCED -
          CODE_OUTPUT_THRESHOLDS.INTERMEDIATE)) *
        (CODE_OUTPUT_SCORES.ADVANCED_MAX - CODE_OUTPUT_SCORES.INTERMEDIATE_MAX);
  } else {
    // 专家阶段：接近满分
    commitScore = CODE_OUTPUT_SCORES.ADVANCED_MAX;
  }

  // 返回百分制分数，最大100分
  return Math.min(commitScore, 100);
}

export function calculateContributionConsistencyScore(
  contributedRepos: number
): number {
  // 基于贡献仓库数评估持续贡献能力
  let consistencyScore: number;
  if (contributedRepos <= CONSISTENCY_THRESHOLDS.BASIC) {
    consistencyScore =
      (contributedRepos / CONSISTENCY_THRESHOLDS.BASIC) *
      CONSISTENCY_SCORES.BASIC_MAX;
  } else if (contributedRepos <= CONSISTENCY_THRESHOLDS.STABLE) {
    consistencyScore =
      CONSISTENCY_SCORES.BASIC_MAX +
      ((contributedRepos - CONSISTENCY_THRESHOLDS.BASIC) /
        (CONSISTENCY_THRESHOLDS.STABLE - CONSISTENCY_THRESHOLDS.BASIC)) *
        (CONSISTENCY_SCORES.STABLE_MAX - CONSISTENCY_SCORES.BASIC_MAX);
  } else {
    consistencyScore = CONSISTENCY_SCORES.STABLE_MAX;
  }

  // 一致性加成：基于仓库贡献广度
  let consistencyBonus = 0;
  if (contributedRepos >= CONSISTENCY_THRESHOLDS.WIDE_CONTRIBUTOR) {
    consistencyBonus = CONSISTENCY_SCORES.WIDE_CONTRIBUTOR_BONUS; // 广泛贡献者
  } else if (contributedRepos >= CONSISTENCY_THRESHOLDS.STABLE_CONTRIBUTOR) {
    consistencyBonus = CONSISTENCY_SCORES.STABLE_CONTRIBUTOR_BONUS; // 稳定贡献者
  } else if (contributedRepos >= CONSISTENCY_THRESHOLDS.ACTIVE_CONTRIBUTOR) {
    consistencyBonus = CONSISTENCY_SCORES.ACTIVE_CONTRIBUTOR_BONUS; // 活跃贡献者
  }

  // 返回百分制分数，最大100分
  return Math.min(consistencyScore + consistencyBonus, 100);
}

export function calculateTechnicalImpactScore(
  contributedRepos: number
): number {
  // 基于仓库贡献广度评估技术影响力
  const impactScore = Math.min(
    (contributedRepos / TECHNICAL_IMPACT_THRESHOLDS.HIGH_QUALITY) *
      TECHNICAL_IMPACT_SCORES.BASE_MAX,
    TECHNICAL_IMPACT_SCORES.BASE_MAX
  );

  // 质量加成：贡献仓库数量体现技术广度
  let qualityBonus = 0;
  if (contributedRepos >= TECHNICAL_IMPACT_THRESHOLDS.EXPERT) {
    qualityBonus = TECHNICAL_IMPACT_SCORES.EXPERT_BONUS; // 技术专家级贡献
  } else if (contributedRepos >= TECHNICAL_IMPACT_THRESHOLDS.HIGH_QUALITY) {
    qualityBonus = TECHNICAL_IMPACT_SCORES.HIGH_QUALITY_BONUS; // 高质量技术贡献
  } else if (contributedRepos >= TECHNICAL_IMPACT_THRESHOLDS.GOOD_QUALITY) {
    qualityBonus = TECHNICAL_IMPACT_SCORES.GOOD_QUALITY_BONUS; // 良好技术贡献
  }

  // 返回百分制分数，最大100分
  return Math.min(impactScore + qualityBonus, 100);
}

export function calculateEfficiencyScore(
  commits: number,
  contributedRepos: number
): number {
  // 防止除零错误
  if (contributedRepos <= 0) return Math.min(100, commits / 10); // 基础分，最大100分

  // 平均每个仓库的commit数（效率指标）
  const commitsPerRepo = commits / contributedRepos;

  // 线性评分：基于5个判断节点进行线性插值
  const nodes = [
    EFFICIENCY_LINEAR_NODES.VERY_LOW,
    EFFICIENCY_LINEAR_NODES.LOW,
    EFFICIENCY_LINEAR_NODES.MEDIUM,
    EFFICIENCY_LINEAR_NODES.HIGH,
    EFFICIENCY_LINEAR_NODES.VERY_HIGH,
  ];

  // 找到当前值所在的区间
  for (let i = 0; i < nodes.length - 1; i++) {
    const current = nodes[i];
    const next = nodes[i + 1];

    if (commitsPerRepo <= current.threshold) {
      // 如果值小于等于当前节点阈值，直接返回当前节点分数
      return current.score;
    } else if (commitsPerRepo <= next.threshold) {
      // 如果值在当前节点和下一个节点之间，进行线性插值
      const progress =
        (commitsPerRepo - current.threshold) /
        (next.threshold - current.threshold);
      return current.score + (next.score - current.score) * progress;
    }
  }

  // 如果值超过所有节点，返回最高分数
  return EFFICIENCY_LINEAR_NODES.VERY_HIGH.score;
}

// 协作交流型维度的辅助函数
export function calculateActiveCollaborationScore(
  pullRequests: number
): number {
  // Pull Request 主动协作评分（非线性增长）
  let prScore: number;
  if (pullRequests <= ACTIVE_COLLABORATION_THRESHOLDS.BEGINNER) {
    // 初学协作阶段：每个PR价值高
    prScore =
      (pullRequests / ACTIVE_COLLABORATION_THRESHOLDS.BEGINNER) *
      ACTIVE_COLLABORATION_SCORES.BEGINNER_MAX;
  } else if (pullRequests <= ACTIVE_COLLABORATION_THRESHOLDS.INTERMEDIATE) {
    // 熟练协作阶段：稳定增长
    prScore =
      ACTIVE_COLLABORATION_SCORES.BEGINNER_MAX +
      ((pullRequests - ACTIVE_COLLABORATION_THRESHOLDS.BEGINNER) /
        (ACTIVE_COLLABORATION_THRESHOLDS.INTERMEDIATE -
          ACTIVE_COLLABORATION_THRESHOLDS.BEGINNER)) *
        (ACTIVE_COLLABORATION_SCORES.INTERMEDIATE_MAX -
          ACTIVE_COLLABORATION_SCORES.BEGINNER_MAX);
  } else {
    // 专家协作阶段：接近满分
    prScore = ACTIVE_COLLABORATION_SCORES.INTERMEDIATE_MAX;
  }

  // 协作持续性加成
  let sustainabilityBonus = 0;
  if (pullRequests >= ACTIVE_COLLABORATION_THRESHOLDS.HIGH_FREQUENCY) {
    sustainabilityBonus = ACTIVE_COLLABORATION_SCORES.HIGH_FREQUENCY_BONUS; // 高频协作者
  } else if (pullRequests >= ACTIVE_COLLABORATION_THRESHOLDS.STABLE) {
    sustainabilityBonus = ACTIVE_COLLABORATION_SCORES.STABLE_BONUS; // 稳定协作者
  } else if (pullRequests >= ACTIVE_COLLABORATION_THRESHOLDS.ACTIVE) {
    sustainabilityBonus = ACTIVE_COLLABORATION_SCORES.ACTIVE_BONUS; // 活跃协作者
  }

  // 返回百分制分数，最大100分
  return Math.min(prScore + sustainabilityBonus, 100);
}

export function calculateReviewProfessionalismScore(
  reviews: number,
  pullRequests: number
): number {
  // 基础审查能力评分
  let reviewScore: number;
  if (reviews <= REVIEW_THRESHOLDS.BEGINNER) {
    // 审查新手阶段
    reviewScore =
      (reviews / REVIEW_THRESHOLDS.BEGINNER) * REVIEW_SCORES.BEGINNER_MAX;
  } else if (reviews <= REVIEW_THRESHOLDS.INTERMEDIATE) {
    // 审查熟练阶段
    reviewScore =
      REVIEW_SCORES.BEGINNER_MAX +
      ((reviews - REVIEW_THRESHOLDS.BEGINNER) /
        (REVIEW_THRESHOLDS.INTERMEDIATE - REVIEW_THRESHOLDS.BEGINNER)) *
        (REVIEW_SCORES.INTERMEDIATE_MAX - REVIEW_SCORES.BEGINNER_MAX);
  } else {
    // 审查专家阶段
    reviewScore = REVIEW_SCORES.INTERMEDIATE_MAX;
  }

  // 审查质量推断：基于reviews与PR的比例
  let qualityBonus = 0;
  if (pullRequests > 0) {
    const reviewToPrRatio = reviews / pullRequests;
    if (reviewToPrRatio >= REVIEW_THRESHOLDS.HIGH_QUALITY_RATIO) {
      // 高质量审查者：给出的审查比自己的PR还多
      qualityBonus = REVIEW_SCORES.HIGH_QUALITY_BONUS;
    } else if (reviewToPrRatio >= REVIEW_THRESHOLDS.ACTIVE_RATIO) {
      // 积极审查者：有一定的审查参与度
      qualityBonus = REVIEW_SCORES.ACTIVE_BONUS;
    }
  } else if (reviews > 10) {
    // 纯审查贡献者
    qualityBonus = 10;
  }

  // 返回百分制分数，最大100分
  return Math.min(reviewScore + qualityBonus, 100);
}

export function calculateCommunityEngagementScore(issues: number): number {
  // Issue 参与度评分
  const issueEngagement = Math.min(
    (issues / 100) * COMMUNITY_ENGAGEMENT_SCORES.BASE_MAX,
    COMMUNITY_ENGAGEMENT_SCORES.BASE_MAX
  );

  // 社区参与度基础分
  let engagementBonus = 0;
  if (issues >= COMMUNITY_ENGAGEMENT_THRESHOLDS.HIGH_PARTICIPATION) {
    engagementBonus = COMMUNITY_ENGAGEMENT_SCORES.HIGH_PARTICIPATION_BONUS; // 高度参与社区
  } else if (issues >= COMMUNITY_ENGAGEMENT_THRESHOLDS.ACTIVE_PARTICIPATION) {
    engagementBonus = COMMUNITY_ENGAGEMENT_SCORES.ACTIVE_PARTICIPATION_BONUS; // 积极参与社区
  } else if (issues >= COMMUNITY_ENGAGEMENT_THRESHOLDS.BASIC_PARTICIPATION) {
    engagementBonus = COMMUNITY_ENGAGEMENT_SCORES.BASIC_PARTICIPATION_BONUS; // 基础参与社区
  }

  // 返回百分制分数，最大100分
  return Math.min(issueEngagement + engagementBonus, 100);
}

export function calculateCollaborationEfficiencyScore(
  pullRequests: number,
  reviews: number,
  issues: number
): number {
  // 协作活动总量
  const totalCollaboration = pullRequests + reviews + issues;

  if (totalCollaboration === 0) return 0;

  // 协作多样性评分
  const activities = [pullRequests, reviews, issues];
  const nonZeroActivities = activities.filter((count) => count > 0).length;

  let diversityScore: number;
  switch (nonZeroActivities) {
    case 3:
      // 全面协作者：PR、Review、Issue 都有参与
      diversityScore = 60;
      break;
    case 2:
      // 双向协作者：参与两种协作方式
      diversityScore = 40;
      break;
    case 1:
      // 单向协作者：只参与一种协作方式
      diversityScore = 20;
      break;
    default:
      diversityScore = 0;
  }

  // 协作规模加成
  const scaleBonus = Math.min(totalCollaboration / 100, 40);

  // 返回百分制分数，最大100分
  return Math.min(diversityScore + scaleBonus, 100);
}

// 开源影响型维度的辅助函数
export function calculateTechnicalWorkImpactScore(totalStars: number): number {
  // Stars 技术认可度评分（非线性增长）
  let starScore: number;
  if (totalStars <= TECHNICAL_WORK_IMPACT_THRESHOLDS.BEGINNER) {
    // 初期影响阶段：每个star价值较高
    starScore =
      (totalStars / TECHNICAL_WORK_IMPACT_THRESHOLDS.BEGINNER) *
      TECHNICAL_WORK_IMPACT_SCORES.BEGINNER_MAX;
  } else if (totalStars <= TECHNICAL_WORK_IMPACT_THRESHOLDS.INTERMEDIATE) {
    // 成长影响阶段：稳定增长
    starScore =
      TECHNICAL_WORK_IMPACT_SCORES.BEGINNER_MAX +
      ((totalStars - TECHNICAL_WORK_IMPACT_THRESHOLDS.BEGINNER) /
        (TECHNICAL_WORK_IMPACT_THRESHOLDS.INTERMEDIATE -
          TECHNICAL_WORK_IMPACT_THRESHOLDS.BEGINNER)) *
        (TECHNICAL_WORK_IMPACT_SCORES.INTERMEDIATE_MAX -
          TECHNICAL_WORK_IMPACT_SCORES.BEGINNER_MAX);
  } else if (totalStars <= TECHNICAL_WORK_IMPACT_THRESHOLDS.ADVANCED) {
    // 显著影响阶段：持续增长
    starScore =
      TECHNICAL_WORK_IMPACT_SCORES.INTERMEDIATE_MAX +
      ((totalStars - TECHNICAL_WORK_IMPACT_THRESHOLDS.INTERMEDIATE) /
        (TECHNICAL_WORK_IMPACT_THRESHOLDS.ADVANCED -
          TECHNICAL_WORK_IMPACT_THRESHOLDS.INTERMEDIATE)) *
        (TECHNICAL_WORK_IMPACT_SCORES.ADVANCED_MAX -
          TECHNICAL_WORK_IMPACT_SCORES.INTERMEDIATE_MAX);
  } else {
    // 顶级影响阶段：接近满分
    starScore = TECHNICAL_WORK_IMPACT_SCORES.ADVANCED_MAX;
  }

  // 影响力质量加成
  let qualityBonus = 0;
  if (totalStars >= 500) {
    qualityBonus = TECHNICAL_WORK_IMPACT_SCORES.HIGH_IMPACT_BONUS; // 高影响力项目
  } else if (totalStars >= 100) {
    qualityBonus = TECHNICAL_WORK_IMPACT_SCORES.MEDIUM_IMPACT_BONUS; // 有影响力项目
  }

  // 返回百分制分数，最大100分
  return Math.min(starScore + qualityBonus, 100);
}

export function calculateCommunityLeadershipScore(followers: number): number {
  // 基础社区影响力评分
  let leadershipScore: number;
  if (followers <= COMMUNITY_LEADERSHIP_THRESHOLDS.BEGINNER) {
    // 新兴影响者阶段
    leadershipScore =
      (followers / COMMUNITY_LEADERSHIP_THRESHOLDS.BEGINNER) *
      COMMUNITY_LEADERSHIP_SCORES.BEGINNER_MAX;
  } else if (followers <= COMMUNITY_LEADERSHIP_THRESHOLDS.INTERMEDIATE) {
    // 稳定影响者阶段
    leadershipScore =
      COMMUNITY_LEADERSHIP_SCORES.BEGINNER_MAX +
      ((followers - COMMUNITY_LEADERSHIP_THRESHOLDS.BEGINNER) /
        (COMMUNITY_LEADERSHIP_THRESHOLDS.INTERMEDIATE -
          COMMUNITY_LEADERSHIP_THRESHOLDS.BEGINNER)) *
        (COMMUNITY_LEADERSHIP_SCORES.INTERMEDIATE_MAX -
          COMMUNITY_LEADERSHIP_SCORES.BEGINNER_MAX);
  } else if (followers <= COMMUNITY_LEADERSHIP_THRESHOLDS.ADVANCED) {
    // 知名影响者阶段
    leadershipScore =
      COMMUNITY_LEADERSHIP_SCORES.INTERMEDIATE_MAX +
      ((followers - COMMUNITY_LEADERSHIP_THRESHOLDS.INTERMEDIATE) /
        (COMMUNITY_LEADERSHIP_THRESHOLDS.ADVANCED -
          COMMUNITY_LEADERSHIP_THRESHOLDS.INTERMEDIATE)) *
        (COMMUNITY_LEADERSHIP_SCORES.ADVANCED_MAX -
          COMMUNITY_LEADERSHIP_SCORES.INTERMEDIATE_MAX);
  } else {
    // 顶级影响者阶段
    leadershipScore = COMMUNITY_LEADERSHIP_SCORES.ADVANCED_MAX;
  }

  // 领导力质量加成
  let qualityBonus = 0;
  if (followers >= 200) {
    qualityBonus = COMMUNITY_LEADERSHIP_SCORES.HIGH_LEADER_BONUS; // 高影响力领导者
  } else if (followers >= 50) {
    qualityBonus = COMMUNITY_LEADERSHIP_SCORES.MEDIUM_LEADER_BONUS; // 有影响力领导者
  }

  // 返回百分制分数，最大100分
  return Math.min(leadershipScore + qualityBonus, 100);
}

export function calculateInfluenceGrowthScore(
  totalStars: number,
  followers: number
): number {
  // Stars 增长潜力评分
  let starGrowthScore: number;
  if (totalStars >= INFLUENCE_GROWTH_THRESHOLDS.HIGH_STAR_GROWTH) {
    starGrowthScore = INFLUENCE_GROWTH_SCORES.HIGH_STAR_GROWTH; // 快速增长的技术影响力
  } else if (totalStars >= INFLUENCE_GROWTH_THRESHOLDS.MEDIUM_STAR_GROWTH) {
    starGrowthScore = INFLUENCE_GROWTH_SCORES.MEDIUM_STAR_GROWTH; // 稳定增长的技术影响力
  } else if (totalStars >= INFLUENCE_GROWTH_THRESHOLDS.BASIC_STAR_GROWTH) {
    starGrowthScore = INFLUENCE_GROWTH_SCORES.BASIC_STAR_GROWTH; // 基础技术影响力增长
  } else {
    starGrowthScore = INFLUENCE_GROWTH_SCORES.LOW_STAR_GROWTH; // 缓慢技术影响力增长
  }

  // Followers 增长潜力评分
  let followerGrowthScore: number;
  if (followers >= INFLUENCE_GROWTH_THRESHOLDS.HIGH_FOLLOWER_GROWTH) {
    followerGrowthScore = INFLUENCE_GROWTH_SCORES.HIGH_FOLLOWER_GROWTH; // 快速增长的社区影响力
  } else if (followers >= INFLUENCE_GROWTH_THRESHOLDS.MEDIUM_FOLLOWER_GROWTH) {
    followerGrowthScore = INFLUENCE_GROWTH_SCORES.MEDIUM_FOLLOWER_GROWTH; // 稳定增长的社区影响力
  } else if (followers >= INFLUENCE_GROWTH_THRESHOLDS.BASIC_FOLLOWER_GROWTH) {
    followerGrowthScore = INFLUENCE_GROWTH_SCORES.BASIC_FOLLOWER_GROWTH; // 基础社区影响力增长
  } else {
    followerGrowthScore = INFLUENCE_GROWTH_SCORES.LOW_FOLLOWER_GROWTH; // 缓慢社区影响力增长
  }

  // 返回百分制分数，最大100分
  return Math.min(starGrowthScore + followerGrowthScore, 100);
}

export function calculateInfluenceQualityScore(
  totalStars: number,
  totalForks: number
): number {
  // 影响力集中度：基于stars和forks的关系
  let concentrationScore = 0;
  if (totalStars > 0 && totalForks > 0) {
    const starToForkRatio = totalStars / totalForks;

    // 理想比例：3-10个star对应1个fork
    if (
      starToForkRatio >= INFLUENCE_QUALITY_THRESHOLDS.EXCELLENT_RATIO_MIN &&
      starToForkRatio <= INFLUENCE_QUALITY_THRESHOLDS.EXCELLENT_RATIO_MAX
    ) {
      concentrationScore = INFLUENCE_QUALITY_SCORES.EXCELLENT_QUALITY; // 优秀的影响力质量
    } else if (
      starToForkRatio >= INFLUENCE_QUALITY_THRESHOLDS.GOOD_RATIO_MIN &&
      starToForkRatio <= INFLUENCE_QUALITY_THRESHOLDS.GOOD_RATIO_MAX
    ) {
      concentrationScore = INFLUENCE_QUALITY_SCORES.GOOD_QUALITY; // 良好的影响力质量
    } else {
      concentrationScore = INFLUENCE_QUALITY_SCORES.BASIC_QUALITY; // 基础影响力质量
    }
  } else if (totalStars >= INFLUENCE_QUALITY_THRESHOLDS.IMPACTFUL_PROJECT) {
    concentrationScore = INFLUENCE_QUALITY_SCORES.SOME_IMPACT; // 有一定影响力但缺乏实用性
  }

  // 影响力真实性：避免纯粹的数字游戏
  let authenticityScore = 0;
  const hasRealImpact =
    totalStars >= INFLUENCE_QUALITY_THRESHOLDS.REAL_IMPACT_STARS ||
    totalForks >= INFLUENCE_QUALITY_THRESHOLDS.REAL_IMPACT_FORKS;

  if (hasRealImpact) {
    authenticityScore = INFLUENCE_QUALITY_SCORES.REAL_IMPACT; // 真实的技术影响力
  } else if (totalStars >= INFLUENCE_QUALITY_THRESHOLDS.SOME_IMPACT) {
    authenticityScore = INFLUENCE_QUALITY_SCORES.SOME_AUTHENTICITY; // 一定的真实性
  }

  // 影响力可持续性
  let sustainabilityScore = 0;
  if (totalStars >= 50 && totalForks >= 5) {
    sustainabilityScore = 20; // 可持续的影响力
  } else if (totalStars >= 20) {
    sustainabilityScore = 10; // 基础可持续性
  }

  // 返回百分制分数，最大100分
  return Math.min(
    concentrationScore + authenticityScore + sustainabilityScore,
    100
  );
}

// 学习探索型维度的辅助函数
export function calculateCareerDepthScore(publicRepos: number): number {
  // 基于仓库数量推断开发经验深度
  let baseScore: number;
  if (publicRepos <= CAREER_DEPTH_THRESHOLDS.BEGINNER) {
    // 新手期：0-5个仓库
    baseScore =
      (publicRepos / CAREER_DEPTH_THRESHOLDS.BEGINNER) *
      CAREER_DEPTH_SCORES.BEGINNER_MAX;
  } else if (publicRepos <= CAREER_DEPTH_THRESHOLDS.INTERMEDIATE) {
    // 成长期：5-15个仓库
    baseScore =
      CAREER_DEPTH_SCORES.BEGINNER_MAX +
      ((publicRepos - CAREER_DEPTH_THRESHOLDS.BEGINNER) /
        (CAREER_DEPTH_THRESHOLDS.INTERMEDIATE -
          CAREER_DEPTH_THRESHOLDS.BEGINNER)) *
        (CAREER_DEPTH_SCORES.INTERMEDIATE_MAX -
          CAREER_DEPTH_SCORES.BEGINNER_MAX);
  } else if (publicRepos <= CAREER_DEPTH_THRESHOLDS.ADVANCED) {
    // 熟练期：15-30个仓库
    baseScore =
      CAREER_DEPTH_SCORES.INTERMEDIATE_MAX +
      ((publicRepos - CAREER_DEPTH_THRESHOLDS.INTERMEDIATE) /
        (CAREER_DEPTH_THRESHOLDS.ADVANCED -
          CAREER_DEPTH_THRESHOLDS.INTERMEDIATE)) *
        (CAREER_DEPTH_SCORES.ADVANCED_MAX -
          CAREER_DEPTH_SCORES.INTERMEDIATE_MAX);
  } else {
    // 专家期：30+个仓库
    baseScore = CAREER_DEPTH_SCORES.ADVANCED_MAX;
  }

  // 经验深度加成
  let depthBonus = 0;
  if (publicRepos >= 50) {
    depthBonus = CAREER_DEPTH_SCORES.RICH_EXPERIENCE_BONUS; // 丰富经验
  }

  // 返回百分制分数，最大100分
  return Math.min(baseScore + depthBonus, 100);
}

export function calculateTechnicalDiversityScore(
  languageDiversity: number,
  publicRepos: number
): number {
  // 基础多样性评分：基于语言多样性
  const languageScore = Math.min(
    (languageDiversity / TECHNICAL_DIVERSITY_THRESHOLDS.INTERMEDIATE) *
      TECHNICAL_DIVERSITY_SCORES.INTERMEDIATE_MAX,
    TECHNICAL_DIVERSITY_SCORES.INTERMEDIATE_MAX
  );

  // 项目多样性：基于仓库数量
  const projectDiversityScore = Math.min(
    (publicRepos / 20) * TECHNICAL_DIVERSITY_SCORES.PROJECT_DIVERSITY_BASE,
    TECHNICAL_DIVERSITY_SCORES.PROJECT_DIVERSITY_BASE
  );

  // 探索广度加成
  let explorationBonus = 0;
  if (languageDiversity >= 5 && publicRepos >= 10) {
    explorationBonus = TECHNICAL_DIVERSITY_SCORES.COMPREHENSIVE_EXPLORER_BONUS; // 全面探索者
  } else if (languageDiversity >= 3 || publicRepos >= 8) {
    explorationBonus = TECHNICAL_DIVERSITY_SCORES.ACTIVE_EXPLORER_BONUS; // 积极探索者
  }

  // 返回百分制分数，最大100分
  return Math.min(
    languageScore + projectDiversityScore + explorationBonus,
    100
  );
}

export function calculateLearningActivityScore(publicRepos: number): number {
  // 基于仓库创建活跃度评估学习活跃度
  let activityScore: number;
  if (publicRepos <= LEARNING_ACTIVITY_THRESHOLDS.BEGINNER) {
    activityScore =
      (publicRepos / LEARNING_ACTIVITY_THRESHOLDS.BEGINNER) *
      LEARNING_ACTIVITY_SCORES.BEGINNER_MAX;
  } else if (publicRepos <= LEARNING_ACTIVITY_THRESHOLDS.INTERMEDIATE) {
    activityScore =
      LEARNING_ACTIVITY_SCORES.BEGINNER_MAX +
      ((publicRepos - LEARNING_ACTIVITY_THRESHOLDS.BEGINNER) /
        (LEARNING_ACTIVITY_THRESHOLDS.INTERMEDIATE -
          LEARNING_ACTIVITY_THRESHOLDS.BEGINNER)) *
        (LEARNING_ACTIVITY_SCORES.INTERMEDIATE_MAX -
          LEARNING_ACTIVITY_SCORES.BEGINNER_MAX);
  } else {
    activityScore = LEARNING_ACTIVITY_SCORES.INTERMEDIATE_MAX;
  }

  // 学习持续性加成
  let sustainabilityBonus = 0;
  if (publicRepos >= 25) {
    sustainabilityBonus = LEARNING_ACTIVITY_SCORES.CONTINUOUS_LEARNER_BONUS; // 持续学习者
  } else if (publicRepos >= 15) {
    sustainabilityBonus = LEARNING_ACTIVITY_SCORES.STABLE_LEARNER_BONUS; // 稳定学习者
  }

  // 返回百分制分数，最大100分
  return Math.min(activityScore + sustainabilityBonus, 100);
}

export function calculateGrowthPotentialScore(
  languageDiversity: number,
  publicRepos: number
): number {
  // 技术广度增长潜力
  const diversityGrowthScore = Math.min(
    (languageDiversity / GROWTH_POTENTIAL_THRESHOLDS.INTERMEDIATE) *
      GROWTH_POTENTIAL_SCORES.INTERMEDIATE_MAX,
    GROWTH_POTENTIAL_SCORES.INTERMEDIATE_MAX
  );

  // 项目创造力增长潜力
  const creativityScore = Math.min(
    (publicRepos / GROWTH_POTENTIAL_THRESHOLDS.INTERMEDIATE) *
      GROWTH_POTENTIAL_SCORES.INTERMEDIATE_MAX,
    GROWTH_POTENTIAL_SCORES.INTERMEDIATE_MAX
  );

  // 综合成长潜力加成
  let potentialBonus = 0;
  if (languageDiversity >= 4 && publicRepos >= 15) {
    potentialBonus = GROWTH_POTENTIAL_SCORES.HIGH_POTENTIAL_BONUS; // 高成长潜力
  } else if (languageDiversity >= 2 && publicRepos >= 8) {
    potentialBonus = GROWTH_POTENTIAL_SCORES.GOOD_POTENTIAL_BONUS; // 良好成长潜力
  }

  // 返回百分制分数，最大100分
  return Math.min(diversityGrowthScore + creativityScore + potentialBonus, 100);
}

// V4.2 新增：账号成熟度加成计算
/**
 * 计算账号成熟度分数
 *
 * 核心理念：
 * - 成熟度主要由账号存在时长决定（基础分）
 * - 活跃度作为调整系数，不作为门槛
 * - 即使0次提交的老账号也有基础分 × 50%
 *
 * 计算公式：
 * 最终分 = 基础分（年龄） × 活跃度系数（提交数）
 *
 * 基础分阶梯（完全基于年龄）：
 * - 0-1年：20分
 * - 1-2年：35分
 * - 2-3年：50分
 * - 3-5年：70分
 * - 5-8年：85分
 * - 8年+：100分
 *
 * 活跃度系数（基于年均提交数）：
 * - 0次提交：0.5系数
 * - 年均50次：1.0系数（满分）
 * - 线性插值
 *
 * @param createdAt - 账号创建时间戳（毫秒）
 * @param commits - 总提交次数
 * @returns 成熟度分数（10-100分，不存在0分）
 *
 * @example
 * // 10年老账号，0次提交
 * calculateAccountMaturityBonus(tenYearsAgo, 0)
 * // 返回：100 × 0.5 = 50分
 *
 * @example
 * // 3年账号，150次提交（年均50次）
 * calculateAccountMaturityBonus(threeYearsAgo, 150)
 * // 返回：70 × 1.0 = 70分
 *
 * @example
 * // 1年新账号，25次提交（年均25次，50%活跃度）
 * calculateAccountMaturityBonus(oneYearAgo, 25)
 * // 返回：35 × 0.75 = 26.25分
 */
export function calculateAccountMaturityBonus(
  createdAt: number,
  commits: number
): number {
  const accountAgeYears =
    (Date.now() - createdAt) / (365 * 24 * 60 * 60 * 1000);

  // ============================================================================
  // 第一步：计算基础分（完全基于账号年龄）
  // ============================================================================
  let baseScore: number;

  if (accountAgeYears >= ACCOUNT_MATURITY_THRESHOLDS.VETERAN) {
    // 8年及以上：资深阶段
    baseScore = ACCOUNT_MATURITY_BASE_SCORES.VETERAN;
  } else if (accountAgeYears >= ACCOUNT_MATURITY_THRESHOLDS.EXPERT) {
    // 5年-8年：专家阶段
    baseScore = ACCOUNT_MATURITY_BASE_SCORES.EXPERT;
  } else if (accountAgeYears >= ACCOUNT_MATURITY_THRESHOLDS.SENIOR) {
    // 3年-5年：高级阶段
    baseScore = ACCOUNT_MATURITY_BASE_SCORES.SENIOR;
  } else if (accountAgeYears >= ACCOUNT_MATURITY_THRESHOLDS.INTERMEDIATE) {
    // 2年-3年：中级阶段
    baseScore = ACCOUNT_MATURITY_BASE_SCORES.INTERMEDIATE;
  } else if (accountAgeYears >= ACCOUNT_MATURITY_THRESHOLDS.JUNIOR) {
    // 1年-2年：初级阶段
    baseScore = ACCOUNT_MATURITY_BASE_SCORES.JUNIOR;
  } else {
    // 0-1年：新手阶段
    baseScore = ACCOUNT_MATURITY_BASE_SCORES.BEGINNER;
  }

  // ============================================================================
  // 第二步：计算活跃度调整系数（基于年均提交数）
  // ============================================================================
  // 防止除零，至少按0.1年计算（约36天）
  const safeAgeYears = Math.max(accountAgeYears, 0.1);
  const annualCommits = commits / safeAgeYears;

  // 活跃度系数：从最低50%到最高100%线性插值
  // 年均提交数达到基准值(50次)时为满分系数1.0
  const activityFactor = Math.min(
    ACTIVITY_ADJUSTMENT_CONFIG.MAX_FACTOR,
    ACTIVITY_ADJUSTMENT_CONFIG.MIN_FACTOR +
      (annualCommits / ACTIVITY_ADJUSTMENT_CONFIG.BASELINE_ANNUAL_COMMITS) *
        (ACTIVITY_ADJUSTMENT_CONFIG.MAX_FACTOR -
          ACTIVITY_ADJUSTMENT_CONFIG.MIN_FACTOR)
  );

  // ============================================================================
  // 第三步：计算最终分数
  // ============================================================================
  const finalScore = baseScore * activityFactor;

  // 返回最终分数，保留1位小数
  return Math.round(finalScore * 10) / 10;
}

// V4.2 新增：社交网络活跃度计算
export function calculateSocialNetworkScore(
  following: number,
  followers: number
): number {
  // 关注/被关注比例分析
  const followRatio = followers > 0 ? following / followers : following / 1;

  // 理想的社交比例：既有输出(followers)也有学习(following)
  let socialBalance: number;
  if (
    followRatio >= SOCIAL_NETWORK_THRESHOLDS.BALANCED_MIN &&
    followRatio <= SOCIAL_NETWORK_THRESHOLDS.BALANCED_MAX
  ) {
    socialBalance = SOCIAL_NETWORK_SCORES.BALANCED;
  } else if (
    followRatio >= SOCIAL_NETWORK_THRESHOLDS.REASONABLE_MIN &&
    followRatio <= SOCIAL_NETWORK_THRESHOLDS.REASONABLE_MAX
  ) {
    socialBalance = SOCIAL_NETWORK_SCORES.REASONABLE;
  } else {
    socialBalance = 20; // 不够平衡
  }

  // 社交规模加成
  const socialScale = Math.min((following + followers) / 100, 20);

  // 返回百分制分数，最大100分
  return Math.min(socialBalance + socialScale, 100);
}

// V4.2 新增：影响力持续性计算
export function calculateInfluenceSustainability(
  totalStars: number,
  followers: number,
  following: number,
  createdAt: number
): number {
  const accountAgeYears =
    (Date.now() - createdAt) / (365 * 24 * 60 * 60 * 1000);

  // 年均影响力增长
  const annualStarsGrowth =
    accountAgeYears > 0 ? totalStars / accountAgeYears : 0;
  const annualFollowersGrowth =
    accountAgeYears > 0 ? followers / accountAgeYears : 0;

  // 持续性评分
  let sustainabilityScore: number;

  // 基于年均增长的持续性评估
  if (
    annualStarsGrowth >=
      INFLUENCE_SUSTAINABILITY_THRESHOLDS.HIGH_ANNUAL_STARS &&
    annualFollowersGrowth >=
      INFLUENCE_SUSTAINABILITY_THRESHOLDS.HIGH_ANNUAL_FOLLOWERS
  ) {
    sustainabilityScore = INFLUENCE_SUSTAINABILITY_SCORES.HIGH_GROWTH; // 高持续增长
  } else if (
    annualStarsGrowth >=
      INFLUENCE_SUSTAINABILITY_THRESHOLDS.MEDIUM_ANNUAL_STARS &&
    annualFollowersGrowth >=
      INFLUENCE_SUSTAINABILITY_THRESHOLDS.MEDIUM_ANNUAL_FOLLOWERS
  ) {
    sustainabilityScore = INFLUENCE_SUSTAINABILITY_SCORES.STABLE_GROWTH; // 稳定增长
  } else if (
    annualStarsGrowth >= INFLUENCE_SUSTAINABILITY_THRESHOLDS.LOW_ANNUAL_STARS &&
    annualFollowersGrowth >=
      INFLUENCE_SUSTAINABILITY_THRESHOLDS.LOW_ANNUAL_FOLLOWERS
  ) {
    sustainabilityScore = INFLUENCE_SUSTAINABILITY_SCORES.SLOW_GROWTH; // 缓慢增长
  } else {
    sustainabilityScore = INFLUENCE_SUSTAINABILITY_SCORES.BASE_SCORE; // 基础分
  }

  // 学习态度加成：关注他人体现学习精神
  const learningBonus = Math.min(
    following /
      INFLUENCE_SUSTAINABILITY_THRESHOLDS.LEARNING_FOLLOWING_THRESHOLD,
    INFLUENCE_SUSTAINABILITY_SCORES.LEARNING_BONUS_MAX
  );

  // 返回百分制分数，最大100分
  return Math.min(sustainabilityScore + learningBonus, 100);
}

// V4.2 新增：学习网络活跃度计算
export function calculateLearningNetworkScore(
  following: number,
  createdAt: number
): number {
  const accountAgeYears =
    (Date.now() - createdAt) / (365 * 24 * 60 * 60 * 1000);

  // 年均关注增长（体现学习积极性）
  const annualFollowingGrowth =
    accountAgeYears > 0 ? following / accountAgeYears : following;

  // 学习网络规模评分
  let networkScore: number;
  if (following >= LEARNING_NETWORK_THRESHOLDS.EXTENSIVE) {
    networkScore = LEARNING_NETWORK_SCORES.EXTENSIVE; // 广泛的学习网络
  } else if (following >= LEARNING_NETWORK_THRESHOLDS.GOOD) {
    networkScore = LEARNING_NETWORK_SCORES.GOOD; // 良好的学习网络
  } else if (following >= LEARNING_NETWORK_THRESHOLDS.BASIC) {
    networkScore = LEARNING_NETWORK_SCORES.BASIC; // 基础学习网络
  } else if (following >= LEARNING_NETWORK_THRESHOLDS.LIMITED) {
    networkScore = LEARNING_NETWORK_SCORES.LIMITED; // 有限学习网络
  } else {
    networkScore = LEARNING_NETWORK_SCORES.MINIMAL; // 较少学习网络
  }

  // 学习持续性加成
  const consistencyBonus = Math.min(
    annualFollowingGrowth / 10,
    LEARNING_NETWORK_SCORES.CONSISTENCY_BONUS_MAX
  );

  // 返回百分制分数，最大100分
  return Math.min(networkScore + consistencyBonus, 100);
}
