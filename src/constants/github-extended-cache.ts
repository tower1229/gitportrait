/**
 * GitHub Extended Data Cache Configuration
 * Single source of truth for all extended data caching settings
 *
 * Design principles:
 * - Single data source: All cache time configurations defined here
 * - Type safety: Complete TypeScript type definitions
 * - Convention over configuration: Reasonable defaults
 * - Reuse first: Avoid duplicate configurations
 */

// ==================== Core Cache Configuration ====================

/**
 * GitHub Extended Data Cache Duration (30 days)
 * This is the single source of cache time configuration for the entire system
 */
export const GITHUB_EXTENDED_CACHE_DURATION = {
  /** Cache days */
  DAYS: 30,
  /** Cache hours (30 * 24 = 720) */
  HOURS: 30 * 24,
  /** Cache seconds (30 * 24 * 60 * 60 = 2592000) */
  SECONDS: 30 * 24 * 60 * 60,
  /** Cache milliseconds (30 * 24 * 60 * 60 * 1000 = 2592000000) */
  MILLISECONDS: 30 * 24 * 60 * 60 * 1000,
} as const;

// ==================== Layer-specific Configurations ====================

/**
 * Database Layer Configuration
 * Settings for database record expiration
 */
export const DATABASE_CONFIG = {
  /** Database record expiry time (hours) */
  EXPIRY_HOURS: GITHUB_EXTENDED_CACHE_DURATION.HOURS,
  /** Maximum update attempts */
  MAX_UPDATE_ATTEMPTS: 3,
  /** Update timeout (milliseconds) */
  UPDATE_TIMEOUT_MS: 30000,
  /** Background update delay (milliseconds) */
  BACKGROUND_UPDATE_DELAY: 1000,
} as const;

/**
 * KV Cache Layer Configuration
 * Settings for Cloudflare KV cache TTL
 */
export const KV_EXTENDED_CACHE_CONFIG = {
  /** KV cache TTL (seconds) */
  TTL_SECONDS: GITHUB_EXTENDED_CACHE_DURATION.SECONDS,
  /** Cache key prefix */
  KEY_PREFIX: "github_extended:",
  /** Analysis result cache key prefix */
  ANALYSIS_KEY_PREFIX: "analysis:extended",
} as const;

/**
 * Legacy alias for backward compatibility
 * Use KV_EXTENDED_CACHE_CONFIG for new code
 */
export const KV_CACHE_CONFIG = {
  TTL_SECONDS: GITHUB_EXTENDED_CACHE_DURATION.SECONDS,
  KEY_PREFIX: "github_extended:",
} as const;

/**
 * API Cache Layer Configuration
 * Settings for API response caching
 */
export const API_CACHE_CONFIG = {
  /** API cache revalidation time (seconds) */
  REVALIDATE_SECONDS: GITHUB_EXTENDED_CACHE_DURATION.SECONDS,
  /** Cache validity hours */
  VALIDITY_HOURS: GITHUB_EXTENDED_CACHE_DURATION.HOURS,
} as const;

// ==================== Fetch Configuration ====================

/**
 * Extended Data Fetch Configuration
 * Based on unified cache time configuration
 */
export const EXTENDED_FETCH_CONFIG = {
  /** Maximum recent repositories */
  maxRecentRepositories: 10,
  /** Maximum popular repositories */
  maxPopularRepositories: 10,
  /** Maximum total commits */
  maxCommitsTotal: 500,
  /** Maximum repositories for time stats */
  maxTimeStatsRepos: 5,
  /** Include README content */
  includeReadme: true,
  /** Include tech stack files */
  includeTechStackFiles: true,
  /** Include time distribution stats */
  includeTimeStats: true,
  /** Request delay (milliseconds) */
  requestDelay: 100,
  /** Cache validity hours */
  cacheValidityHours: API_CACHE_CONFIG.VALIDITY_HOURS,
} as const;

// ==================== Utility Functions ====================

/**
 * Calculate expiration timestamp
 * @param baseTime Base timestamp (defaults to current time)
 * @returns Expiration timestamp
 */
export function calculateExpirationTimestamp(
  baseTime: number = Date.now()
): number {
  return baseTime + GITHUB_EXTENDED_CACHE_DURATION.MILLISECONDS;
}

/**
 * Check if expired
 * @param expiresAt Expiration timestamp
 * @param currentTime Current timestamp (defaults to current time)
 * @returns Whether expired
 */
export function isExpired(
  expiresAt: number,
  currentTime: number = Date.now()
): boolean {
  return currentTime > expiresAt;
}

/**
 * Get remaining cache time (milliseconds)
 * @param expiresAt Expiration timestamp
 * @param currentTime Current timestamp (defaults to current time)
 * @returns Remaining time in milliseconds, returns 0 if expired
 */
export function getRemainingCacheTime(
  expiresAt: number,
  currentTime: number = Date.now()
): number {
  const remaining = expiresAt - currentTime;
  return Math.max(0, remaining);
}

// ==================== Type Definitions ====================

export type CacheConfig = typeof GITHUB_EXTENDED_CACHE_DURATION;
export type DatabaseConfig = typeof DATABASE_CONFIG;
export type KVCacheConfig = typeof KV_EXTENDED_CACHE_CONFIG;
export type APICacheConfig = typeof API_CACHE_CONFIG;
export type FetchConfig = typeof EXTENDED_FETCH_CONFIG;
