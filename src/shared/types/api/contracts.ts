/**
 * API 契约统一定义
 *
 * 本文件定义了所有 API 端点的请求/响应类型契约，提供类型安全的 API 调用支持。
 * 使用命名空间组织不同类型的 API，确保类型的一致性和可维护性。
 *
 * 主要包含：
 * - GitHub 数据 API 契约
 * - GitHub 扩展数据 API 契约
 * - 排行榜 API 契约
 * - 订阅管理 API 契约
 * - AI 流式生成 API 契约
 *
 * 版本：V2.0 - 类型系统重构完成
 * 状态：统一 API 契约定义，提供完整的类型安全
 */

import type {
  GitHubExtendedData,
  TimeStatsFetchJobStatus,
  TimeStatsFetchProgress,
  TimeStatsSummary,
} from "../core/github";
import type { PrivateAccessStatus } from "../core/private-access";
import type { CompleteUserResponse, UserData } from "../core/user";

// ==================== API 契约命名空间 ====================

export namespace APIContracts {
  // ==================== GitHub 数据 API ====================

  /**
   * GitHub 数据 API 契约
   * 端点：GET/POST /api/github-data
   */
  export namespace GitHubData {
    /**
     * GET 请求参数
     */
    export interface GetRequest {
      /** 是否强制刷新缓存 */
      invalidateCache?: boolean;
      /** 是否强制刷新（兼容参数） */
      forceRefresh?: boolean;
    }

    /**
     * POST 请求体（缓存刷新）
     */
    export interface PostRequest {
      /** 强制刷新标志 */
      forceRefresh?: boolean;
    }

    /**
     * 成功响应
     */
    export interface SuccessResponse {
      success: true;
      data: CompleteUserResponse;
      message?: string;
    }

    /**
     * 错误响应
     */
    export interface ErrorResponse {
      success: false;
      error: string;
      message?: string;
    }

    /**
     * 缓存刷新响应
     */
    export interface RefreshResponse {
      success: true;
      message: string;
      data: CompleteUserResponse & {
        dataVersionLabel: string;
      };
      metadata: {
        processingTime: number;
        extendedDataUpdated?: "pending" | "completed" | "failed";
        extendedDataMessage?: string;
      };
    }

    /**
     * API 响应联合类型
     */
    export type Response = SuccessResponse | ErrorResponse;
  }

  // ==================== GitHub 扩展数据 API ====================

  /**
   * GitHub 扩展数据 API 契约
   * 端点：GET/POST /api/github-extended
   */
  export namespace GitHubExtended {
    /**
     * POST 请求体
     */
    export interface PostRequest {
      /** 是否强制更新 */
      forceUpdate?: boolean;
    }

    /**
     * API 响应（GET 和 POST 共用）
     */
    export interface Response {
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
  }

  // ==================== 数据完整性检测 API ====================

  /**
   * 数据完整性检测 API 契约
   * 端点：GET /api/github/data/validity
   */
  export namespace DataValidity {
    /**
     * 数据完整性响应
     */
    export interface Response {
      success: true;
      data: {
        basicData: {
          exists: boolean;
          valid: boolean;
          updateStatus?: string;
          issues?: string[];
        };
        extendedData: {
          exists: boolean;
          valid: boolean;
          updateStatus?: string;
          issues?: string[];
          // 新增字段：时间统计相关状态
          coreDataValid?: boolean; // 核心数据是否有效
          timeStatsValid?: boolean; // 时间统计数据是否有效
          timeStatsExists?: boolean; // 时间统计数据是否存在
          timeStatsFetchedAt?: number; // 时间统计数据最后一次获取时间（毫秒时间戳）
          timeStatsSummary?: TimeStatsSummary;
          timeStatsFetchStatus?: TimeStatsFetchJobStatus;
          timeStatsFetchProgress?: TimeStatsFetchProgress;
          timeStatsActionRequired?: "continue";
          errorMessage?: string; // 错误信息（如果更新失败）
        };
        isComplete: boolean;
        requiresRetry: boolean;
        privateAccessStatus: PrivateAccessStatus;
      };
    }
  }

  // ==================== Settings API ====================

  export namespace Settings {
    export interface Response {
      success: true;
      data: {
        leaderboardVisible: boolean;
        locale: "en" | "zh";
        includePrivateRepos: boolean;
        privateAccessStatus: PrivateAccessStatus;
        plan: "free" | "pro";
        dataVersionLabel: string | null;
        lastUpdated: number | null;
        updateStatus: string | null;
        canRefresh: boolean;
        nextRefreshAt: number | null;
      };
    }
  }

  /** 412 Precondition Failed when GitHub re-authorization is required */
  export interface NeedsReauthErrorResponse {
    success: false;
    code: "needs_reauth";
    privateAccessStatus: "needs_reauth";
    message: string;
  }

  // ==================== 数据重试 API ====================

  /**
   * 数据重试 API 契约
   * 端点：POST /api/github/data/retry
   */
  export namespace DataRetry {
    /**
     * 请求体
     */
    export interface Request {
      /** 是否修复基础数据 */
      fixBasicData?: boolean;
      /** 是否修复 Extended 数据 */
      fixExtendedData?: boolean;
    }

    /**
     * 成功响应
     */
    export interface Response {
      success: true;
      message: string;
      data: {
        basicDataFixed: boolean;
        extendedDataFixed: boolean;
        beforeFix: {
          basicDataValid: boolean;
          extendedDataValid: boolean;
          basicDataIssues?: string[];
          extendedDataIssues?: string[];
        };
        afterFix: {
          basicDataValid: boolean;
          extendedDataValid: boolean;
        };
      };
      metadata: {
        processingTime: number;
      };
    }

    /**
     * 错误响应（数据已完整）
     */
    export interface ErrorResponse {
      success: false;
      error: string;
      data: {
        basicData: { valid: boolean };
        extendedData: { valid: boolean };
      };
    }
  }

  // ==================== 排行榜 API ====================

  /**
   * 排行榜 API 契约
   * 端点：GET /api/leaderboard
   */
  export namespace Leaderboard {
    /**
     * 请求参数
     */
    export interface Request {
      /** 每页数量限制 */
      limit?: number;
      /** 页码 */
      page?: number;
    }

    /**
     * 排行榜用户条目
     */
    export interface User {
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
    export interface Pagination {
      currentPage: number;
      totalPages: number;
      totalUsers: number;
      hasNext: boolean;
      hasPrev: boolean;
    }

    /**
     * API 响应
     */
    export interface Response {
      users: User[];
      currentUser?: CurrentUserRank;
      pagination: Pagination;
    }

    /**
     * 错误响应
     */
    export interface ErrorResponse {
      error: string;
      message: string;
    }
  }

  // ==================== 订阅管理 API ====================

  /**
   * 订阅管理 API 契约
   * 端点：GET /api/subscription
   */
  export namespace Subscription {
    /**
     * 订阅计划信息
     */
    export interface Plan {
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
      createdAt?: string;
      updatedAt?: string;
      plan: Plan;
    }

    /**
     * API 响应（可能为 null 表示无订阅）
     */
    export type Response = UserSubscription | null;

    /**
     * 错误响应
     */
    export interface ErrorResponse {
      error: string;
    }
  }

  // ==================== AI 流式生成 API ====================

  /**
   * AI 流式生成 API 契约
   * 端点：POST /api/ai/stream
   */
  export namespace AIStream {
    /**
     * 请求体
     */
    export interface Request {
      /** 会话 ID */
      sessionId: string;
      /** GitHub 基础数据 */
      githubData: UserData;
      /** GitHub 扩展数据 */
      githubExtendedData: GitHubExtendedData;
      /** 生成选项 */
      options?: {
        /** 是否强制刷新 */
        forceRefresh?: boolean;
        /** 快速模式 */
        quickMode?: boolean;
        /** 启用优化 */
        optimizationEnabled?: boolean;
        /** 启用质量评估 */
        enableQualityAssessment?: boolean;
      };
    }

    /**
     * 流式事件类型
     */
    export type EventType =
      | "stage_start"
      | "stage_progress"
      | "stage_complete"
      | "content_chunk"
      | "complete"
      | "error";

    /**
     * 流式事件数据
     */
    export interface EventData {
      content?: string;
      progress?: number;
      metadata?: unknown;
      error?: string;
    }

    /**
     * 流式事件
     */
    export interface StreamEvent {
      type: EventType;
      stage: string;
      data: EventData;
      timestamp: number;
      sessionId: string;
      sequenceId?: number;
    }

    /**
     * 健康检查响应
     */
    export interface HealthResponse {
      status: "healthy";
      timestamp: number;
      version: string;
    }
  }

  // ==================== AI 模块调试 API ====================

  /**
   * AI 模块调试 API 契约
   * 端点：GET/POST /api/debug/ai-modules
   */
  export namespace DebugAIModules {
    /**
     * 支持的模块类型
     */
    export type ModuleType = "analyzer" | "deep-analysis" | "writer" | "critic";

    /**
     * 调试配置
     */
    export interface DebugConfig {
      enableStreaming?: boolean;
      logLevel?: "debug" | "info" | "warn" | "error";
      timeout?: number;
    }

    /**
     * POST 请求体
     */
    export interface PostRequest {
      moduleType: ModuleType;
      sessionId: string;
      context: {
        githubData: UserData;
        extendedData: GitHubExtendedData;
      };
      config?: DebugConfig;
      input?: unknown; // 模块特定的输入数据
    }

    /**
     * GET 请求参数（流水线调试）
     */
    export interface GetRequest {
      action: "pipeline";
      sessionId: string;
      userId: string;
    }

    /**
     * 调试响应元数据
     */
    export interface ResponseMetadata {
      module: ModuleType;
      sessionId: string;
      timestamp: number;
      userId: string;
      [key: string]: unknown;
    }

    /**
     * 成功响应
     */
    export interface SuccessResponse {
      success: true;
      result: unknown; // 模块特定的输出
      processingTime: number;
      metadata: ResponseMetadata;
    }

    /**
     * 错误响应
     */
    export interface ErrorResponse {
      success: false;
      processingTime: number;
      error: string;
      metadata?: Partial<ResponseMetadata> & {
        validationErrors?: unknown[];
        code?: string;
        details?: unknown;
      };
    }

    /**
     * API 响应联合类型
     */
    export type Response = SuccessResponse | ErrorResponse;
  }

  // ==================== Stripe 支付 API ====================

  /**
   * Stripe 支付 API 契约
   * 端点：POST /api/stripe/create-checkout
   */
  export namespace StripePayment {
    /**
     * 创建结账会话请求
     */
    export interface CreateCheckoutRequest {
      priceId: string;
      successUrl?: string;
      cancelUrl?: string;
    }

    /**
     * 创建结账会话响应
     */
    export interface CreateCheckoutResponse {
      sessionId: string;
      url: string;
    }

    /**
     * Webhook 事件类型
     */
    export type WebhookEventType =
      | "customer.subscription.created"
      | "customer.subscription.updated"
      | "customer.subscription.deleted"
      | "invoice.payment_succeeded"
      | "invoice.payment_failed";

    /**
     * Webhook 响应
     */
    export interface WebhookResponse {
      received: true;
      processed: boolean;
      eventType: WebhookEventType;
    }
  }

  // ==================== 定时任务 API ====================

  /**
   * 定时任务 API 契约
   * 端点：GET /api/cron/clean-expired-data, GET /api/cron/check-subscriptions
   */
  export namespace CronJobs {
    /**
     * 清理过期数据响应
     */
    export interface CleanExpiredDataResponse {
      success: true;
      message: string;
      stats: {
        deletedLinks: number;
        deletedSessions: number;
        processingTime: number;
      };
    }

    /**
     * 检查订阅状态响应
     */
    export interface CheckSubscriptionsResponse {
      success: true;
      message: string;
      stats: {
        checkedSubscriptions: number;
        updatedSubscriptions: number;
        processingTime: number;
      };
    }

    /**
     * 错误响应
     */
    export interface ErrorResponse {
      success: false;
      error: string;
      message: string;
    }
  }
}

// ==================== 类型守卫函数 ====================

/**
 * 检查是否为 GitHub 数据成功响应
 */
export function isGitHubDataSuccess(
  response: APIContracts.GitHubData.Response
): response is APIContracts.GitHubData.SuccessResponse {
  return response.success === true;
}

/**
 * 检查是否为 GitHub 数据错误响应
 */
export function isGitHubDataError(
  response: APIContracts.GitHubData.Response
): response is APIContracts.GitHubData.ErrorResponse {
  return response.success === false;
}

/**
 * 检查是否为 GitHub 扩展数据成功响应
 */
export function isGitHubExtendedSuccess(
  response: APIContracts.GitHubExtended.Response
): response is APIContracts.GitHubExtended.Response & { success: true } {
  return response.success === true;
}

/**
 * 检查是否为调试模块成功响应
 */
export function isDebugModuleSuccess(
  response: APIContracts.DebugAIModules.Response
): response is APIContracts.DebugAIModules.SuccessResponse {
  return response.success === true;
}

/**
 * 检查是否为调试模块错误响应
 */
export function isDebugModuleError(
  response: APIContracts.DebugAIModules.Response
): response is APIContracts.DebugAIModules.ErrorResponse {
  return response.success === false;
}

// ==================== 辅助类型 ====================

/**
 * 提取请求类型的辅助类型
 */
export type ExtractRequest<T> = T extends { Request: infer R } ? R : never;

/**
 * 提取响应类型的辅助类型
 */
export type ExtractResponse<T> = T extends { Response: infer R } ? R : never;

/**
 * API 端点路径类型
 */
export type APIEndpoint =
  | "/api/github-data"
  | "/api/github-extended"
  | "/api/leaderboard"
  | "/api/subscription"
  | "/api/ai/stream"
  | "/api/debug/ai-modules"
  | "/api/stripe/create-checkout"
  | "/api/stripe/webhook"
  | "/api/cron/clean-expired-data"
  | "/api/cron/check-subscriptions";

/**
 * HTTP 方法类型
 */
export type HTTPMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

/**
 * API 调用配置
 */
export interface APICallConfig {
  method: HTTPMethod;
  endpoint: APIEndpoint;
  headers?: Record<string, string>;
  timeout?: number;
}
