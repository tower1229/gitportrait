/**
 * GitHub 扩展数据缓存配置
 * 统一管理所有与 GitHub 扩展数据缓存相关的配置
 *
 * 设计原则：
 * - 单一数据源：所有缓存时间配置都在这里定义
 * - 类型安全：提供完整的 TypeScript 类型定义
 * - 约定大于配置：提供合理的默认值
 * - 复用优先：避免重复定义相同的配置
 */

// ==================== 核心缓存配置 ====================

/**
 * GitHub 扩展数据缓存时间配置（30天）
 * 这是整个系统的唯一缓存时间配置源
 */
export const GITHUB_EXTENDED_CACHE_DURATION = {
  /** 缓存天数 */
  DAYS: 30,
  /** 缓存小时数 (30 * 24 = 720) */
  HOURS: 30 * 24,
  /** 缓存秒数 (30 * 24 * 60 * 60 = 2592000) */
  SECONDS: 30 * 24 * 60 * 60,
  /** 缓存毫秒数 (30 * 24 * 60 * 60 * 1000 = 2592000000) */
  MILLISECONDS: 30 * 24 * 60 * 60 * 1000,
} as const;

// ==================== 各层级配置 ====================

/**
 * 数据库层配置
 * 用于设置数据库记录的过期时间
 */
export const DATABASE_CONFIG = {
  /** 数据库记录过期时间（小时） */
  EXPIRY_HOURS: GITHUB_EXTENDED_CACHE_DURATION.HOURS,
  /** 最大更新尝试次数 */
  MAX_UPDATE_ATTEMPTS: 3,
  /** 更新超时时间（毫秒）28秒，留2秒余地避免超过 waitUntil 的30秒限制 */
  UPDATE_TIMEOUT_MS: 28000,
  /** Single-repo fetch step timeout (same as UPDATE_TIMEOUT_MS) */
  TIME_STATS_STEP_TIMEOUT_MS: 28000,
  /** Mark fetching job stale after waitUntil window + buffer */
  TIME_STATS_FETCH_STALE_MS: 120_000,
  /** KV lock TTL for time stats fetch (seconds) */
  TIME_STATS_LOCK_TTL_SECONDS: 60,
  /** 后台更新延迟（毫秒） */
  BACKGROUND_UPDATE_DELAY: 1000,
} as const;

/**
 * GitHub /stats/* polling — endpoints often return 202 while computing.
 * Production orchestrator uses punch_card + participation only (activity via REST commits).
 */
export const TIME_STATS_GITHUB_STATS_CONFIG = {
  MAX_ATTEMPTS: 5,
  RETRY_DELAY_MS: 4500,
  PUNCH_CARD_MAX_ATTEMPTS: 2,
} as const;

/**
 * Multi-step orchestrator: one waitUntil step runs one phase per repo.
 */
export const TIME_STATS_ORCHESTRATOR_CONFIG = {
  STEP_POLL_ATTEMPTS: 6,
  STEP_POLL_DELAY_MS: 4000,
  PUNCH_CARD_MAX_POLL_ATTEMPTS: 2,
  PUNCH_CARD_POLL_DELAY_MS: 500,
  MAX_STEPS_PER_PHASE: 4,
  /** Stop creating retry_partial jobs after this many phase_check cycles */
  MAX_RETRY_PARTIAL_ROUNDS: 2,
  /** One orchestrator step per POST so Settings progress advances by 1 per continue */
  STEPS_PER_REQUEST_BURST: 1,
  PHASE_ORDER: ["punch_card", "participation", "activity_commits"] as const,
  /** @deprecated Use PHASE_ORDER */
  ENDPOINT_ORDER: ["punch_card", "activity_commits"] as const,
} as const;

export const TIME_STATS_ACTIVITY_COMMITS_CONFIG = {
  SINCE_DAYS: 365,
  PER_PAGE: 100,
  MAX_PAGES_PER_STEP: 3,
  MAX_PAGES_PER_REPO: 10,
  REQUEST_DELAY_MS: 100,
} as const;

export function computeTimeStatsMaxTotalSteps(repoCount: number): number {
  return Math.max(repoCount * computeTimeStatsMaxStepsPerRepo(), 1);
}

/** Worst-case steps for one repository (shared global budget is repoCount × this). */
export function computeTimeStatsMaxStepsPerRepo(): number {
  const phaseRetries = TIME_STATS_ORCHESTRATOR_CONFIG.MAX_STEPS_PER_PHASE;
  const phases = TIME_STATS_ORCHESTRATOR_CONFIG.PHASE_ORDER.length;
  const activitySteps = Math.ceil(
    TIME_STATS_ACTIVITY_COMMITS_CONFIG.MAX_PAGES_PER_REPO /
      TIME_STATS_ACTIVITY_COMMITS_CONFIG.MAX_PAGES_PER_STEP
  );
  return phases * phaseRetries + activitySteps;
}

/**
 * KV缓存层配置
 * 用于 Cloudflare KV 缓存的 TTL 设置
 */
export const KV_EXTENDED_CACHE_CONFIG = {
  /** KV缓存TTL（秒） */
  TTL_SECONDS: GITHUB_EXTENDED_CACHE_DURATION.SECONDS,
  /** 缓存键前缀 */
  KEY_PREFIX: "github_extended:",
  /** 分析结果缓存键前缀 */
  ANALYSIS_KEY_PREFIX: "analysis:extended",
} as const;

/**
 * 向后兼容的别名
 * 新代码应使用 KV_EXTENDED_CACHE_CONFIG
 */
export const KV_CACHE_CONFIG = {
  /** KV缓存TTL（秒） */
  TTL_SECONDS: GITHUB_EXTENDED_CACHE_DURATION.SECONDS,
  /** 缓存键前缀 */
  KEY_PREFIX: "unified:extended",
} as const;

/**
 * API缓存层配置
 * 用于 Next.js fetch 缓存的 revalidate 设置
 */
export const API_CACHE_CONFIG = {
  /** API缓存重新验证时间（秒） */
  REVALIDATE_SECONDS: GITHUB_EXTENDED_CACHE_DURATION.SECONDS,
  /** 获取配置中的缓存有效期（小时） */
  VALIDITY_HOURS: GITHUB_EXTENDED_CACHE_DURATION.HOURS,
} as const;

// ==================== 智能仓库筛选配置 ====================

/**
 * 智能仓库筛选配置
 * 用于 extended-fetch 中的多维度仓库评分与筛选
 */
export const SMART_FILTER_CONFIG = {
  /** 是否启用智能筛选；false 时回退到 pushed_at / stars 排序 */
  enabled: true,
  /** 评分权重（与 calculateRepoSmartScore 维度对应） */
  weights: {
    popularity: 0.25,
    activity: 0.25,
    completeness: 0.25,
    codeQuality: 0.15,
    relevance: 0.1,
  },
  /** 活跃度衰减系数（每天） */
  activityDecayPerDay: 0.1,
  /** 描述最小有效长度 */
  minDescriptionLength: 10,
} as const;

// ==================== 获取配置 ====================

/**
 * 扩展数据获取配置
 * 基于统一的缓存时间配置
 */
export const EXTENDED_FETCH_CONFIG = {
  /** 最大最近更新仓库数（优化：减少以提升性能，从 10 降至 5） */
  maxRecentRepositories: 5,
  /** 最大受欢迎仓库数（优化：减少以提升性能，从 10 降至 5） */
  maxPopularRepositories: 5,
  /** 最大commit总数（优化：减少以提升性能，从 500 降至 200） */
  maxCommitsTotal: 200,
  /** 最大时间统计仓库数（优化：减少以提升性能） */
  maxTimeStatsRepos: 5,
  /** 是否获取README内容 */
  includeReadme: true,
  /** 是否获取技术栈文件 */
  includeTechStackFiles: true,
  /** 是否获取时间分布统计 */
  includeTimeStats: true,
  /** 请求间隔（毫秒） */
  requestDelay: 100,
  /** 缓存有效期（小时） */
  cacheValidityHours: API_CACHE_CONFIG.VALIDITY_HOURS,
} as const;

// ==================== 工具函数 ====================

/**
 * 计算过期时间戳
 * @param baseTime 基准时间戳（默认为当前时间）
 * @returns 过期时间戳
 */
export function calculateExpirationTimestamp(
  baseTime: number = Date.now()
): number {
  return baseTime + GITHUB_EXTENDED_CACHE_DURATION.MILLISECONDS;
}

/**
 * 检查是否过期
 * @param expiresAt 过期时间戳
 * @param currentTime 当前时间戳（默认为当前时间）
 * @returns 是否已过期
 */
export function isExpired(
  expiresAt: number,
  currentTime: number = Date.now()
): boolean {
  return currentTime > expiresAt;
}

/**
 * 获取剩余缓存时间（毫秒）
 * @param expiresAt 过期时间戳
 * @param currentTime 当前时间戳（默认为当前时间）
 * @returns 剩余时间（毫秒），如果已过期则返回0
 */
export function getRemainingCacheTime(
  expiresAt: number,
  currentTime: number = Date.now()
): number {
  const remaining = expiresAt - currentTime;
  return Math.max(0, remaining);
}

// ==================== 类型定义 ====================

/**
 * 缓存配置类型
 */
export type CacheConfig = typeof GITHUB_EXTENDED_CACHE_DURATION;

/**
 * 数据库配置类型
 */
export type DatabaseConfig = typeof DATABASE_CONFIG;

/**
 * KV缓存配置类型
 */
export type KVCacheConfig = typeof KV_CACHE_CONFIG;
export type KVExtendedCacheConfig = typeof KV_EXTENDED_CACHE_CONFIG;

/**
 * API缓存配置类型
 */
export type APICacheConfig = typeof API_CACHE_CONFIG;

/**
 * 智能筛选配置类型
 */
export type SmartFilterConfig = typeof SMART_FILTER_CONFIG;
