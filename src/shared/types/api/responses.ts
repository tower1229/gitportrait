/**
 * 统一的API响应类型定义
 * 迁移自 api-responses.ts 并补充遗漏的API响应类型
 */

import type { CompleteUserResponse } from "../core/user";
import type { GitHubExtendedData } from "../core/github";
// Note: AI module types will be imported when available
// For now, using any to avoid import errors during migration
type AnalyzerOutput = any;
type StrategistOutput = any;
type WriterOutput = any;
type CriticOutput = any;

// ==================== 通用API响应基础类型 ====================

/**
 * 标准成功响应基础接口
 */
export interface BaseSuccessResponse<T = unknown> {
  success: true;
  data: T;
  message?: string;
}

/**
 * 标准错误响应基础接口
 */
export interface BaseErrorResponse {
  success: false;
  error: string;
  message?: string;
}

/**
 * 通用API响应类型
 */
export type APIResponse<T = unknown> =
  | BaseSuccessResponse<T>
  | BaseErrorResponse;

// ==================== GitHub Data API 响应类型 ====================

/**
 * GitHub数据API的成功响应
 */
export interface GitHubDataSuccessResponse {
  success: true;
  data: CompleteUserResponse;
  message?: string;
}

/**
 * GitHub数据API的错误响应
 */
export interface GitHubDataErrorResponse {
  success: false;
  error: string;
  message?: string;
}

/**
 * GitHub数据API响应联合类型
 */
export type GitHubDataResponse =
  | GitHubDataSuccessResponse
  | GitHubDataErrorResponse;

// ==================== GitHub Extended Data API 响应类型 ====================

/**
 * GitHub扩展数据API响应
 */
export interface GitHubExtendedDataResponse {
  success: boolean;
  data?: GitHubExtendedData;
  error?: string;
  metadata: {
    processingTime: number;
    apiCalls: number;
    dataSize: {
      recentRepositories: number;
      popularRepositories: number;
      commits: number;
      readmes: number;
      techStackFiles: number;
      timeStats: number;
      hasProjectTypeAnalysis: boolean;
      hasTechStackAnalysis: boolean;
      hasAnalysisMetadata: boolean;
    };
  };
}

// ==================== Leaderboard API 响应类型 ====================

/**
 * 排行榜用户条目
 */
export interface LeaderboardUser {
  id: string;
  login: string;
  name: string;
  avatarUrl: string;
  contributionScore: number;
  rank: number;
  totalStars: number;
  commits: number;
  pullRequests: number;
}

/**
 * 当前用户排名信息
 */
export interface CurrentUserRank {
  rank: number;
  score: number;
}

/**
 * 分页信息
 */
export interface PaginationInfo {
  currentPage: number;
  totalPages: number;
  totalUsers: number;
  hasNext: boolean;
  hasPrev: boolean;
}

/**
 * 排行榜API响应
 */
export interface LeaderboardResponse {
  users: LeaderboardUser[];
  currentUser?: CurrentUserRank;
  pagination: PaginationInfo;
}

// ==================== Subscription API 响应类型 ====================

/**
 * 订阅计划信息
 */
export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  interval: string;
  features: string[];
}

/**
 * 用户订阅信息
 */
export interface UserSubscription {
  id: string;
  userId: string;
  planId: string;
  status: string;
  priceId: string;
  currentPeriodStart: number;
  currentPeriodEnd: number;
  cancelAt?: number;
  cancelAtPeriodEnd: boolean;
  plan: SubscriptionPlan;
}

/**
 * 订阅API响应类型（可能为null表示无订阅）
 */
export type SubscriptionResponse = UserSubscription | null;

// ==================== AI Stream API 响应类型 ====================

/**
 * AI流式事件类型
 */
export type AIStreamEventType =
  | "stage_start"
  | "stage_progress"
  | "stage_complete"
  | "content_chunk"
  | "complete"
  | "error";

/**
 * AI流式事件数据
 */
export interface AIStreamEventData {
  content?: string;
  progress?: number;
  metadata?: unknown;
  error?: string;
}

/**
 * AI流式事件
 */
export interface AIStreamEvent {
  type: AIStreamEventType;
  stage: string;
  data: AIStreamEventData;
  timestamp: number;
  sessionId: string;
  sequenceId?: number;
}

// ==================== Analytics API 响应类型 ====================

/**
 * 用户统计信息
 */
export interface UserStats {
  totalUsers: number;
  activeUsers: number;
  premiumUsers: number;
  totalGenerations: number;
}

/**
 * AI使用统计
 */
export interface AIUsageStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  averageProcessingTime: number;
}

/**
 * 分析面板响应
 */
export interface AnalyticsResponse {
  userStats: UserStats;
  aiStats: AIUsageStats;
  generatedAt: string;
}

// ==================== Cache API 响应类型 ====================

/**
 * 缓存刷新响应
 */
export interface CacheRefreshResponse {
  success: true;
  message: string;
  metadata: {
    invalidationTime: number;
  };
}

// ==================== AI模块调试API响应类型 ====================

/**
 * Analyzer模块调试响应
 */
export interface AnalyzerDebugResponse {
  success: true;
  result: AnalyzerOutput;
  processingTime: number;
  confidence: number;
  metadata: {
    module: "analyzer";
    sessionId: string;
    timestamp: number;
    userId: string;
    [key: string]: unknown;
  };
}

/**
 * Strategist模块调试响应
 */
export interface StrategistDebugResponse {
  success: true;
  result: StrategistOutput;
  processingTime: number;
  confidence: number;
  metadata: {
    module: "strategist";
    sessionId: string;
    timestamp: number;
    userId: string;
    [key: string]: unknown;
  };
}

/**
 * Writer模块调试响应
 */
export interface WriterDebugResponse {
  success: true;
  result: WriterOutput;
  processingTime: number;
  confidence: number;
  metadata: {
    module: "writer";
    sessionId: string;
    timestamp: number;
    userId: string;
    [key: string]: unknown;
  };
}

/**
 * Critic模块调试响应
 */
export interface CriticDebugResponse {
  success: true;
  result: CriticOutput;
  processingTime: number;
  confidence: number;
  metadata: {
    module: "critic";
    sessionId: string;
    timestamp: number;
    userId: string;
    [key: string]: unknown;
  };
}

/**
 * AI模块调试错误响应
 */
export interface ModuleDebugErrorResponse {
  success: false;
  processingTime: number;
  error: string;
  metadata?: {
    module?: string;
    sessionId?: string;
    timestamp?: number;
    userId?: string;
    validationErrors?: unknown[];
    code?: string;
    details?: unknown;
    [key: string]: unknown;
  };
}

// ==================== 响应类型联合 ====================

/**
 * 所有AI模块调试成功响应的联合类型
 */
export type ModuleDebugSuccessResponse =
  | AnalyzerDebugResponse
  | StrategistDebugResponse
  | WriterDebugResponse
  | CriticDebugResponse;

/**
 * AI模块调试响应联合类型
 */
export type ModuleDebugResponse =
  | ModuleDebugSuccessResponse
  | ModuleDebugErrorResponse;

// ==================== 类型守卫函数 ====================

/**
 * 检查是否为成功响应
 */
export function isSuccessResponse<T>(
  response: APIResponse<T>
): response is BaseSuccessResponse<T> {
  return response.success === true;
}

/**
 * 检查是否为错误响应
 */
export function isErrorResponse<T>(
  response: APIResponse<T>
): response is BaseErrorResponse {
  return response.success === false;
}

/**
 * 检查是否为GitHub数据成功响应
 */
export function isGitHubDataSuccessResponse(
  response: GitHubDataResponse
): response is GitHubDataSuccessResponse {
  return response.success === true;
}

/**
 * 检查是否为GitHub数据错误响应
 */
export function isGitHubDataErrorResponse(
  response: GitHubDataResponse
): response is GitHubDataErrorResponse {
  return response.success === false;
}

/**
 * 检查是否为模块调试成功响应
 */
export function isModuleDebugSuccessResponse(
  response: ModuleDebugResponse
): response is ModuleDebugSuccessResponse {
  return response.success === true;
}

/**
 * 检查是否为模块调试错误响应
 */
export function isModuleDebugErrorResponse(
  response: ModuleDebugResponse
): response is ModuleDebugErrorResponse {
  return response.success === false;
}

/**
 * 检查是否为Analyzer响应
 */
export function isAnalyzerResponse(
  response: ModuleDebugSuccessResponse
): response is AnalyzerDebugResponse {
  return response.metadata.module === "analyzer";
}

/**
 * 检查是否为Strategist响应
 */
export function isStrategistResponse(
  response: ModuleDebugSuccessResponse
): response is StrategistDebugResponse {
  return response.metadata.module === "strategist";
}

/**
 * 检查是否为Writer响应
 */
export function isWriterResponse(
  response: ModuleDebugSuccessResponse
): response is WriterDebugResponse {
  return response.metadata.module === "writer";
}

/**
 * 检查是否为Critic响应
 */
export function isCriticResponse(
  response: ModuleDebugSuccessResponse
): response is CriticDebugResponse {
  return response.metadata.module === "critic";
}
