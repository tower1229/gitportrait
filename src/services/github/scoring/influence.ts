import {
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
} from "@/shared/constants/score";
import { roundDimensionScore, scoringAgeYears } from "./math";

export function calculateInfluenceScore(
  totalStars: number,
  totalForks: number,
  followers: number,
  following: number,
  createdAt: number,
  nowMs = Date.now(),
): number {
  const technicalImpactScore = calculateTechnicalWorkImpactScore(totalStars);

  const communityLeadershipScore = calculateCommunityLeadershipScore(followers);

  const influenceGrowthScore = calculateInfluenceGrowthScore(
    totalStars,
    followers
  );

  const influenceQualityScore = calculateInfluenceQualityScore(
    totalStars,
    totalForks
  );

  const influenceSustainabilityScore = calculateInfluenceSustainability(
    totalStars,
    followers,
    following,
    createdAt,
    nowMs,
  );

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    technicalImpactScore * INFLUENCE_SCORE_WEIGHTS.TECHNICAL_IMPACT +
    communityLeadershipScore * INFLUENCE_SCORE_WEIGHTS.COMMUNITY_LEADERSHIP +
    influenceGrowthScore * INFLUENCE_SCORE_WEIGHTS.INFLUENCE_GROWTH +
    influenceQualityScore * INFLUENCE_SCORE_WEIGHTS.INFLUENCE_QUALITY +
    influenceSustainabilityScore *
      INFLUENCE_SCORE_WEIGHTS.INFLUENCE_SUSTAINABILITY;

  return roundDimensionScore(totalScore);
}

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

  return Math.min(
    concentrationScore + authenticityScore + sustainabilityScore,
    100
  );
}

export function calculateInfluenceSustainability(
  totalStars: number,
  followers: number,
  following: number,
  createdAt: number,
  nowMs = Date.now(),
): number {
  const accountAgeYears = scoringAgeYears(createdAt, nowMs);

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

  return Math.min(sustainabilityScore + learningBonus, 100);
}
