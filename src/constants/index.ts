// Constants index
export * from "./score";
export * from "./dimensions";

// Share link constants
export const SHARE_LINK_EXPIRATION_DAYS = 30;

// Cache constants
export const CACHE_MANAGER_PREFIX = "vk-cache:";
export const CACHE_IMAGE_PREFIX = "background_image:";

// Queue management constants
export const QUEUE_CONSTANTS = {
  QUEUE_KEY: "r2_image_queue",
  STATS_KEY: "r2_queue_stats",
  MAX_QUEUE_SIZE: 20,
  QUEUE_TTL: 12 * 60 * 60 * 1000, // 12 hours
  CLEANUP_BATCH_SIZE: 50,
  MIN_ACCESS_COUNT: 1,
  CURRENT_VERSION: "1.0",
} as const;

// GitHub Extended Cache Config
export const KV_CACHE_CONFIG = {
  TTL_SECONDS: 30 * 24 * 60 * 60, // 30 days
  KEY_PREFIX: "github_extended:",
} as const;
