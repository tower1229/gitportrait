/**
 * Analysis Cache Constants
 *
 * 分析结果缓存相关常量
 */

/**
 * 分析结果缓存配置
 */
export const ANALYSIS_CACHE_CONFIG = {
  /** 缓存键前缀 */
  KEY_PREFIX: "analysis_result:",
  /** TTL（秒）- 7 天 */
  TTL_SECONDS: 604800,
} as const;

