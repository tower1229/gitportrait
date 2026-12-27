import {
  COLLABORATION_SCORE_WEIGHTS,
  ACTIVE_COLLABORATION_THRESHOLDS,
  ACTIVE_COLLABORATION_SCORES,
  REVIEW_THRESHOLDS,
  REVIEW_SCORES,
  COMMUNITY_ENGAGEMENT_THRESHOLDS,
  COMMUNITY_ENGAGEMENT_SCORES,
  SOCIAL_NETWORK_THRESHOLDS,
  SOCIAL_NETWORK_SCORES,
} from "@/shared/constants/score";
import { roundDimensionScore } from "./math";

export function calculateCollaborationScore(
  pullRequests: number,
  reviews: number,
  issues: number,
  following: number,
  followers: number
): number {
  const activeCollaborationScore =
    calculateActiveCollaborationScore(pullRequests);

  const reviewProfessionalismScore = calculateReviewProfessionalismScore(
    reviews,
    pullRequests
  );

  const communityEngagementScore = calculateCommunityEngagementScore(issues);

  const collaborationEfficiencyScore = calculateCollaborationEfficiencyScore(
    pullRequests,
    reviews,
    issues
  );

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

  return roundDimensionScore(totalScore);
}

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

  return Math.min(diversityScore + scaleBonus, 100);
}

export function calculateSocialNetworkScore(
  following: number,
  followers: number
): number {
  // 关注/被关注比例分析
  const followRatio = followers > 0 ? following / followers : following;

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

  return Math.min(socialBalance + socialScale, 100);
}
