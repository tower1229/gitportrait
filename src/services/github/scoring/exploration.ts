import {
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
} from "@/shared/constants/score";
import { roundDimensionScore, scoringAgeYears } from "./math";

export function calculateExplorationScore(
  languageDiversity: number,
  publicRepos: number,
  following: number,
  createdAt: number,
  nowMs = Date.now(),
): number {
  const careerDepthScore = calculateCareerDepthScore(publicRepos);

  const diversityScore = calculateTechnicalDiversityScore(
    languageDiversity,
    publicRepos
  );

  const learningActivityScore = calculateLearningActivityScore(publicRepos);

  const growthPotentialScore = calculateGrowthPotentialScore(
    languageDiversity,
    publicRepos
  );

  const learningNetworkScore = calculateLearningNetworkScore(
    following,
    createdAt,
    nowMs,
  );

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    careerDepthScore * EXPLORATION_SCORE_WEIGHTS.CAREER_DEPTH +
    diversityScore * EXPLORATION_SCORE_WEIGHTS.TECHNICAL_DIVERSITY +
    learningActivityScore * EXPLORATION_SCORE_WEIGHTS.LEARNING_ACTIVITY +
    growthPotentialScore * EXPLORATION_SCORE_WEIGHTS.GROWTH_POTENTIAL +
    learningNetworkScore * EXPLORATION_SCORE_WEIGHTS.LEARNING_NETWORK;

  return roundDimensionScore(totalScore);
}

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

  return Math.min(diversityGrowthScore + creativityScore + potentialBonus, 100);
}

export function calculateLearningNetworkScore(
  following: number,
  createdAt: number,
  nowMs = Date.now(),
): number {
  const accountAgeYears = scoringAgeYears(createdAt, nowMs);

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

  return Math.min(networkScore + consistencyBonus, 100);
}
