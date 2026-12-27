import {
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
} from "@/shared/constants/score";
import { roundDimensionScore, scoringAgeYears } from "./math";

export function calculateCommitScore(
  commits: number,
  contributedRepos: number,
  createdAt: number,
  nowMs = Date.now(),
): number {
  const codeOutputScore = calculateCodeOutputScore(commits);

  const consistencyScore =
    calculateContributionConsistencyScore(contributedRepos);

  const technicalImpactScore = calculateTechnicalImpactScore(contributedRepos);

  const efficiencyScore = calculateEfficiencyScore(commits, contributedRepos);

  const maturityBonus = calculateAccountMaturityBonus(createdAt, commits, nowMs);

  // 使用权重配置计算最终分数：各子项分数 × 对应权重
  const totalScore =
    codeOutputScore * COMMIT_SCORE_WEIGHTS.CODE_OUTPUT +
    consistencyScore * COMMIT_SCORE_WEIGHTS.CONSISTENCY +
    technicalImpactScore * COMMIT_SCORE_WEIGHTS.TECHNICAL_IMPACT +
    efficiencyScore * COMMIT_SCORE_WEIGHTS.EFFICIENCY +
    maturityBonus * COMMIT_SCORE_WEIGHTS.MATURITY_BONUS;

  return roundDimensionScore(totalScore);
}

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

export function calculateAccountMaturityBonus(
  createdAt: number,
  commits: number,
  nowMs = Date.now(),
): number {
  const accountAgeYears = scoringAgeYears(createdAt, nowMs);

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
