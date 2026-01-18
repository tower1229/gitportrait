/**
 * 图片服务类型定义
 *
 * 本文件整合了原有的 image-queue.ts、image-source.ts 和 r2-image-mapping.ts 中的所有类型定义，
 * 提供完整的图片服务和管理类型支持。
 *
 * 主要包含：
 * - 图片队列管理类型
 * - 图片源获取类型
 * - R2 存储映射类型
 * - 图片缓存和优化类型
 * - 服务配置和状态类型
 *
 * 版本：V2.0 - 类型系统重构完成
 * 状态：已合并所有图片服务类型，统一图片管理系统接口
 */

// ============================================================================
// 图片来源和获取相关类型 (来自 image-source.ts)
// ============================================================================

export interface ImageSource {
  id: string;
  name: string;
  type: "direct" | "pexels" | "pixabay" | "unsplash";
  url: string;
  weight: number; // 选择权重 1-10
  config?: {
    apiKey?: string;
    orientation?: "landscape" | "portrait" | "square";
    size?: "large" | "medium" | "small";
    per_page?: number;
    keywords?: string[];
    // Pixabay 专用配置
    image_type?: "photo" | "illustration" | "vector";
    category?: string;
    min_width?: number;
    min_height?: number;
    safesearch?: boolean;
    order?: "popular" | "latest" | "oldest" | "relevant";
    // 内容过滤配置
    exclude_keywords?: string[];
    exclude_categories?: string[];
  };
  enabled: boolean;
}

export interface FetchedImage {
  imageUrl: string;
  imageData: string;
  contentType: string;
  sourceId?: string;
  metadata?: {
    photographer?: string;
    photographerUrl?: string;
    pexelsId?: number;
    unsplashId?: string;
    sourceType: "direct" | "pexels" | "pixabay" | "unsplash";
  };
}

// ============================================================================
// 图片队列管理类型 (来自 image-queue.ts)
// ============================================================================

export interface QueuedImage {
  id: string;
  r2Url: string;
  contentType: string;
  addedAt: number;
  expiry: number;
  sourceUrl: string;
  accessCount: number;
}

export interface ImageCacheQueue {
  images: QueuedImage[];
  lastUpdated: number;
  version: string;
  totalServed: number;
}

export interface QueueStats {
  totalImages: number;
  activeImages: number;
  expiredImages: number;
  avgAccessCount: number;
  lastCleanup: number;
  r2StorageUsed: number;
}

// 垃圾清理结果
export interface CleanupResult {
  removedFromQueue: number;
  removedFromR2: number;
  freedSpace: number; // 字节
  errors: string[];
}

// 队列操作结果
export interface QueueOperationResult {
  success: boolean;
  imageId?: string;
  r2Url?: string;
  error?: string;
  queueSize?: number;
}

// ============================================================================
// R2存储映射类型 (来自 r2-image-mapping.ts)
// ============================================================================

export interface R2ImageMapping {
  id: string;
  r2Key: string;
  r2Url: string;
  originalUrl: string;
  contentType: string;
  fileSize: number;
  uploadedAt: number;
  lastAccessed: number;
  accessCount: number;
  source: ImageSourceType;
}

// 统一图片来源类型定义 (解决重复定义问题)
export type ImageSourceType =
  | "pexels"
  | "unsplash"
  | "pixabay"
  | "direct"
  | "backup"
  | "smart_cache"
  | "traditional_cache";

export interface R2ImageMetadata {
  images: R2ImageMapping[];
  totalCount: number;
  totalSize: string; // 格式化的总大小 (如 "1.2 MB")
  lastUpdated: number;
  version: string; // 数据结构版本，用于兼容性处理
}

// 兼容性类型 - 用于从旧的base64缓存迁移
export interface LegacyImageCache {
  id: string;
  imageUrl: string;
  imageData: string; // base64数据
  contentType: string;
  timestamp: number;
  expiry: number;
}

export interface MigrationStatus {
  totalLegacyImages: number;
  migratedImages: number;
  failedMigrations: string[]; // 失败的图片ID列表
  migrationStarted: number;
  migrationCompleted?: number;
  inProgress: boolean;
}

// R2存储配置
export interface R2StorageConfig {
  enabled: boolean; // R2失败时是否回退到KV
  maxImageSize: number; // 允许的内容类型
  cacheTTL: number; // 迁移批次大小
}

// 存储操作结果
export interface StorageOperationResult {
  success: boolean;
  imageId: string;
  r2Url?: string;
  error?: string;
  fallbackUsed?: boolean; // 是否使用了降级方案
  operationTime?: number;
  mapping?: R2ImageMapping;
  source?: "r2" | "kv" | "not_found";
  cached?: boolean; // 是否来自缓存
}

// 图片查询结果
export interface ImageQueryResult {
  found: boolean;
  imageId: string;
  r2Url?: string;
  mapping?: R2ImageMapping;
  source: "r2" | "kv" | "not_found";
  cached: boolean;
}

// 统计信息
export interface R2StorageStats {
  totalImages: number;
  totalSize: number; // 字节
  avgImageSize: number;
  topAccessedImages: Array<{
    url: string;
    accessCount: number;
  }>;
  storageUsagePercent: number; // R2免费额度使用百分比
  monthlyOperations: {
    uploads: number;
    downloads: number;
  };
}

// ============================================================================
// 背景图服务配置类型
// ============================================================================

/**
 * 图片 API Keys 配置
 * 用于依赖注入模式，从 Hono context 传入
 */
export interface ImageApiKeys {
  pexels?: string;
  pixabay?: string;
  unsplash?: string;
}

/**
 * 背景图队列配置
 */
export interface QueueConfig {
  maxSize: number; // 队列最大容量
  ttl: number; // 图片过期时间（毫秒）
  kvKey: string; // KV 存储键名
}

/**
 * 队列常量默认值
 * MAX_QUEUE_SIZE reduced to 20 for more frequent image updates
 */
export const QUEUE_CONSTANTS = {
  QUEUE_KEY: "background_image_queue",
  MAX_QUEUE_SIZE: 20,
  QUEUE_TTL: 7 * 24 * 60 * 60 * 1000, // 7 天
  CURRENT_VERSION: "2.0",
  /** Preload threshold: trigger preload when queue is below this ratio */
  PRELOAD_THRESHOLD: 0.8,
} as const;

/**
 * 背景图获取结果
 */
export interface BackgroundResult {
  success: boolean;
  imageId: string;
  r2Url?: string;
  contentType?: string;
  error?: string;
  source?: "queue" | "new" | "r2_direct";
}

// ============================================================================
// 常量定义
// ============================================================================

export const R2_CONSTANTS = {
  // KV键名
  IMAGE_MAPPING_PREFIX: "r2_img_",
  METADATA_KEY: "r2_image_metadata",
  MIGRATION_STATUS_KEY: "r2_migration_status",
  STORAGE_CONFIG_KEY: "r2_storage_config",

  // R2路径
  IMAGE_PATH_PREFIX: "images/",

  // 默认配置
  DEFAULT_CONFIG: {
    enabled: true,
    fallbackToKV: true,
    maxImageSize: 10 * 1024 * 1024, // 10MB
    allowedContentTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/svg+xml",
    ],
    cacheTTL: 86400, // 24小时
    migrationBatchSize: 10,
  } as R2StorageConfig,

  // R2免费额度限制
  FREE_TIER_LIMITS: {
    storage: 10 * 1024 * 1024 * 1024, // 10GB
    classAOperations: 1000000, // 1M operations
    classBOperations: 10000000, // 10M operations
  },
} as const;
