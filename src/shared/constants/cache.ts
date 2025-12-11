// background
export const CACHE_IMAGE_PREFIX = "background_image:";

// cache
export const CACHE_MANAGER_PREFIX = "vk-cache:";

// 队列管理常量
export const QUEUE_CONSTANTS = {
  // KV键名
  QUEUE_KEY: "r2_image_queue",
  STATS_KEY: "r2_queue_stats",

  // 队列配置
  MAX_QUEUE_SIZE: 20,
  QUEUE_TTL: 12 * 60 * 60 * 1000, // 12小时

  // 清理配置
  CLEANUP_BATCH_SIZE: 50,
  MIN_ACCESS_COUNT: 1, // 最小访问次数才保留

  // 版本信息
  CURRENT_VERSION: "1.0",
} as const;
