/**
 * 类型系统全局统一导出入口
 *
 * 本文件是类型管理优化后的统一导出入口，整合了所有核心、API、调试、平台和服务类型。
 * 提供简化的导入体验，支持按需导入和统一导入两种方式。
 *
 * 主要导出：
 * - 核心业务类型（用户、GitHub、评分）
 * - API 相关类型（契约、响应、路由）
 * - 调试相关类型（模块、日志）
 * - 平台特定类型（Cloudflare、Stripe、认证）
 * - 服务相关类型（图片、请求）
 * - AI 系统类型（生成、分析、流式）
 * - 常用组合类型
 *
 * 版本：V2.1 - 类型系统重构完成，AI 类型整合
 * 状态：统一导出入口，简化导入体验
 *
 * 使用示例：
 * ```typescript
 * // 统一导入（推荐）
 * import type { UserData, GitHubExtendedData, MultiDimensionScore } from "@/types";
 *
 * // 按领域导入
 * import type { UserData } from "@/types/core";
 * import type { APIContracts } from "@/types/api";
 * ```
 */

// ============================================================================
// Core Business Types
// ============================================================================
export * from "./core";

// ============================================================================
// API Related Types
// ============================================================================
export * from "./api";

// ============================================================================
// AI System Types (优先导出，避免冲突)
// ============================================================================
export * from "./ai";

// ============================================================================
// Debug and Development Types
// 注意：debug 模块中的 AnalysisItemName 和 AnalysisItemConfig 与 ai/portrait 重复
// AI 类型优先，debug 模块的重复类型重命名后导出
// ============================================================================
export {
  // 模块输出类型（从 ai 重新导出）
  type AnalyzerOutput,
  type WriterOutput,
  type CriticOutput,
  type AnalysisItem,
  type AnalyzerInput,
  // 调试平台特有类型
  type DebugDeepAnalysisOutput,
  type AnalyzerConfig,
  type AnalyzerMapConfig,
  // 分析项值类型
  type CommitDensityValue,
  type CommitConsistencyValue,
  type CommitLengthValue,
  type CommitSentimentValue,
  type RepoNamingStyleValue,
  type ActiveHoursValue,
  type WeekendDevValue,
  type LongPauseGapsValue,
  type LanguageDiversityValue,
  type FrameworkFocusValue,
  type ExperimentalRatioValue,
  type OpenSourceContributionValue,
  type StarToFollowerRatioValue,
  type ProjectTypeValue,
  type AnalysisItemValue,
  // 统一调试请求类型
  type UnifiedExecutionOptions,
  type UnifiedExecutionContext,
  type UnifiedDebugRequest,
  type UnifiedDebugResponse,
  // 常量
  LLM_REQUIRED_ITEMS,
  ALGORITHM_ITEMS,
  DEFAULT_ANALYZER_CONFIG,
  DEFAULT_ANALYZER_CONFIG_TEMPLATE,
  // 函数类型
  type AnalysisItemValidator,
  type AnalyzerFunction,
} from "./debug/modules";
export * from "./debug/logging";
export * from "./debug/requests";

// ============================================================================
// Platform Specific Types
// ============================================================================
export * from "./platform";

// ============================================================================
// Service Related Types
// ============================================================================
export * from "./services";

// Import types for combination definitions
import type {
  UserData,
  MultiDimensionScore,
  GitHubUserData,
  GitHubExtendedData,
} from "./core";

/**
 * User with complete scoring information
 */
export type UserWithScore = UserData & {
  multiDimensionScore: MultiDimensionScore;
};

/**
 * Complete GitHub data combining basic and extended information
 */
export type CompleteGitHubData = GitHubUserData & GitHubExtendedData;

/**
 * API success response wrapper
 */
export type APISuccessResponse<T = any> = {
  success: true;
  data: T;
  message?: string;
};

/**
 * API error response wrapper
 */
export type APIErrorResponse = {
  success: false;
  error: string;
  message?: string;
};

/**
 * Generic API response type
 */
export type APIResponse<T = any> = APISuccessResponse<T> | APIErrorResponse;

/**
 * Common API error codes
 */
export enum APIErrorCodes {
  BAD_REQUEST = "BAD_REQUEST",
  UNAUTHORIZED = "UNAUTHORIZED",
  FORBIDDEN = "FORBIDDEN",
  NOT_FOUND = "NOT_FOUND",
  INTERNAL_ERROR = "INTERNAL_ERROR",
  RATE_LIMITED = "RATE_LIMITED",
  VALIDATION_ERROR = "VALIDATION_ERROR",
}

/**
 * API request context
 */
export interface APIRequestContext {
  userId?: string;
  sessionId?: string;
  requestId: string;
  timestamp: number;
  userAgent?: string;
  ipAddress?: string;
}

/**
 * Pagination parameters
 */
export interface PaginationParams {
  page: number;
  limit: number;
  offset?: number;
}

/**
 * Pagination response
 */
export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

/**
 * Sort parameters
 */
export interface SortParams {
  field: string;
  direction: "asc" | "desc";
}

/**
 * Filter parameters
 */
export interface FilterParams {
  field: string;
  operator:
    | "eq"
    | "ne"
    | "gt"
    | "gte"
    | "lt"
    | "lte"
    | "in"
    | "nin"
    | "like"
    | "regex";
  value: any;
}

/**
 * Search parameters
 */
export interface SearchParams {
  query: string;
  fields?: string[];
  fuzzy?: boolean;
  highlight?: boolean;
}

/**
 * Common response metadata
 */
export interface ResponseMetadata {
  timestamp: number;
  requestId: string;
  processingTime: number;
  version: string;
  cache?: {
    hit: boolean;
    ttl: number;
  };
}
