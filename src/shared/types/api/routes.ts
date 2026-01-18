/**
 * API 路由类型映射
 *
 * 提供类型安全的 API 调用接口，将 HTTP 方法、路径与请求/响应类型关联
 * 支持编译时类型检查，确保 API 调用的类型安全性
 *
 * 功能特性：
 * 1. 路由到类型的映射
 * 2. 类型安全的 API 调用辅助函数
 * 3. 请求/响应类型提取
 * 4. API 客户端类型定义
 */

import type { APIContracts } from "./contracts";

// ==================== 路由类型映射 ====================

/**
 * API 路由映射接口
 * 将 HTTP 方法 + 路径映射到对应的请求和响应类型
 */
export interface APIRouteMap {
  // GitHub 数据 API
  "GET /api/github-data": {
    request: APIContracts.GitHubData.GetRequest;
    response: APIContracts.GitHubData.Response;
  };

  "POST /api/github-data": {
    request: APIContracts.GitHubData.PostRequest;
    response: APIContracts.GitHubData.RefreshResponse;
  };

  // 数据完整性检测 API
  "GET /api/github/data/validity": {
    request: never;
    response: APIContracts.DataValidity.Response;
  };

  // 数据重试 API
  "POST /api/github/data/retry": {
    request: APIContracts.DataRetry.Request;
    response: APIContracts.DataRetry.Response | APIContracts.DataRetry.ErrorResponse;
  };

  // GitHub 扩展数据 API
  "GET /api/github-extended": {
    request: never;
    response: APIContracts.GitHubExtended.Response;
  };

  "POST /api/github-extended": {
    request: APIContracts.GitHubExtended.PostRequest;
    response: APIContracts.GitHubExtended.Response;
  };

  // 排行榜 API
  "GET /api/leaderboard": {
    request: APIContracts.Leaderboard.Request;
    response: APIContracts.Leaderboard.Response;
  };

  // 订阅管理 API
  "GET /api/subscription": {
    request: never;
    response: APIContracts.Subscription.Response;
  };

  // AI 流式生成 API
  "POST /api/ai/stream": {
    request: APIContracts.AIStream.Request;
    response: ReadableStream<APIContracts.AIStream.StreamEvent>;
  };

  "GET /api/ai/stream": {
    request: never;
    response: APIContracts.AIStream.HealthResponse;
  };

  // 分析统计 API
  "GET /api/dashboard/analytics": {
    request: never;
    response: APIContracts.Analytics.DashboardResponse;
  };

  "GET /api/profile/stats": {
    request: never;
    response: APIContracts.Analytics.ProfileStatsResponse;
  };

  // AI 模块调试 API
  "POST /api/debug/ai-modules": {
    request: APIContracts.DebugAIModules.PostRequest;
    response: APIContracts.DebugAIModules.Response;
  };

  "GET /api/debug/ai-modules": {
    request: APIContracts.DebugAIModules.GetRequest;
    response: ReadableStream<APIContracts.DebugAIModules.Response>;
  };

  // Stripe 支付 API
  "POST /api/stripe/create-checkout": {
    request: APIContracts.StripePayment.CreateCheckoutRequest;
    response: APIContracts.StripePayment.CreateCheckoutResponse;
  };

  "POST /api/stripe/webhook": {
    request: unknown; // Stripe webhook 原始数据
    response: APIContracts.StripePayment.WebhookResponse;
  };

  // 定时任务 API
  "GET /api/cron/clean-expired-data": {
    request: never;
    response: APIContracts.CronJobs.CleanExpiredDataResponse;
  };

  "GET /api/cron/check-subscriptions": {
    request: never;
    response: APIContracts.CronJobs.CheckSubscriptionsResponse;
  };
}

// ==================== 类型提取辅助 ====================

/**
 * 从路由映射中提取请求类型
 */
export type APIRequest<T extends keyof APIRouteMap> = APIRouteMap[T]["request"];

/**
 * 从路由映射中提取响应类型
 */
export type APIRouteResponse<T extends keyof APIRouteMap> =
  APIRouteMap[T]["response"];

/**
 * 提取所有支持的路由键
 */
export type APIRoute = keyof APIRouteMap;

/**
 * 提取 HTTP 方法
 */
export type ExtractMethod<T extends APIRoute> = T extends `${infer M} ${string}`
  ? M
  : never;

/**
 * 提取路径
 */
export type ExtractPath<T extends APIRoute> = T extends `${string} ${infer P}`
  ? P
  : never;

/**
 * 按 HTTP 方法分组的路由
 */
export type RoutesByMethod<M extends string> = {
  [K in APIRoute]: K extends `${M} ${string}` ? K : never;
}[APIRoute];

// ==================== API 客户端类型 ====================

/**
 * API 调用选项
 */
export interface APICallOptions {
  /** 请求超时时间（毫秒） */
  timeout?: number;
  /** 自定义请求头 */
  headers?: Record<string, string>;
  /** 是否包含认证信息 */
  credentials?: RequestCredentials;
  /** 信号对象，用于取消请求 */
  signal?: AbortSignal;
}

/**
 * API 调用结果
 */
export interface APICallResult<T> {
  /** 响应数据 */
  data: T;
  /** HTTP 状态码 */
  status: number;
  /** 响应头 */
  headers: Headers;
  /** 请求是否成功 */
  ok: boolean;
}

/**
 * API 错误信息
 */
export interface APIError {
  /** 错误消息 */
  message: string;
  /** HTTP 状态码 */
  status?: number;
  /** 错误代码 */
  code?: string;
  /** 详细错误信息 */
  details?: unknown;
}

/**
 * 类型安全的 API 客户端接口
 */
export interface TypedAPIClient {
  /**
   * 发起 GET 请求
   */
  get<T extends RoutesByMethod<"GET">>(
    route: T,
    params?: APIRequest<T>,
    options?: APICallOptions
  ): Promise<APICallResult<APIRouteResponse<T>>>;

  /**
   * 发起 POST 请求
   */
  post<T extends RoutesByMethod<"POST">>(
    route: T,
    data?: APIRequest<T>,
    options?: APICallOptions
  ): Promise<APICallResult<APIRouteResponse<T>>>;

  /**
   * 发起 PUT 请求
   */
  put<T extends RoutesByMethod<"PUT">>(
    route: T,
    data?: APIRequest<T>,
    options?: APICallOptions
  ): Promise<APICallResult<APIRouteResponse<T>>>;

  /**
   * 发起 DELETE 请求
   */
  delete<T extends RoutesByMethod<"DELETE">>(
    route: T,
    params?: APIRequest<T>,
    options?: APICallOptions
  ): Promise<APICallResult<APIRouteResponse<T>>>;
}

// ==================== 流式 API 类型 ====================

/**
 * 流式 API 响应处理器
 */
export interface StreamHandler<T> {
  /** 处理流式数据块 */
  onChunk: (chunk: T) => void;
  /** 处理错误 */
  onError: (error: APIError) => void;
  /** 流结束时调用 */
  onComplete: () => void;
}

/**
 * 流式 API 客户端接口
 */
export interface StreamAPIClient {
  /**
   * 处理流式响应
   */
  stream<T extends APIRoute>(
    route: T,
    data: APIRequest<T>,
    handler: StreamHandler<
      APIRouteResponse<T> extends ReadableStream<infer U> ? U : never
    >,
    options?: APICallOptions
  ): Promise<void>;
}

// ==================== 路由验证和类型守卫 ====================

/**
 * 验证路由格式是否正确
 */
export function isValidRoute(route: string): route is APIRoute {
  const validRoutes: APIRoute[] = [
    "GET /api/github-data",
    "POST /api/github-data",
    "GET /api/github-extended",
    "POST /api/github-extended",
    "GET /api/leaderboard",
    "GET /api/subscription",
    "POST /api/ai/stream",
    "GET /api/ai/stream",
    "GET /api/dashboard/analytics",
    "GET /api/profile/stats",
    "POST /api/debug/ai-modules",
    "GET /api/debug/ai-modules",
    "POST /api/stripe/create-checkout",
    "POST /api/stripe/webhook",
    "GET /api/cron/clean-expired-data",
    "GET /api/cron/check-subscriptions",
  ];

  return validRoutes.includes(route as APIRoute);
}

/**
 * 检查路由是否需要认证
 */
export function requiresAuth(route: APIRoute): boolean {
  const publicRoutes: APIRoute[] = [
    "GET /api/leaderboard",
    "POST /api/stripe/webhook",
    "GET /api/cron/clean-expired-data",
    "GET /api/cron/check-subscriptions",
  ];

  return !publicRoutes.includes(route);
}

/**
 * 检查路由是否为流式 API
 */
export function isStreamingRoute(route: APIRoute): boolean {
  const streamingRoutes: APIRoute[] = [
    "POST /api/ai/stream",
    "GET /api/debug/ai-modules",
  ];

  return streamingRoutes.includes(route);
}

/**
 * 获取路由的 HTTP 方法
 */
export function getRouteMethod(route: APIRoute): string {
  return route.split(" ")[0];
}

/**
 * 获取路由的路径
 */
export function getRoutePath(route: APIRoute): string {
  return route.split(" ")[1];
}

// ==================== 请求构建辅助函数 ====================

/**
 * 构建查询字符串
 */
export function buildQueryString(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  });

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : "";
}

/**
 * 构建完整的 API URL
 */
export function buildAPIURL(
  route: APIRoute,
  params?: Record<string, unknown>
): string {
  const path = getRoutePath(route);
  const method = getRouteMethod(route);

  if (method === "GET" && params) {
    return `${path}${buildQueryString(params)}`;
  }

  return path;
}

/**
 * 构建请求配置
 */
export function buildRequestConfig<T extends APIRoute>(
  route: T,
  data?: APIRequest<T>,
  options?: APICallOptions
): RequestInit {
  const method = getRouteMethod(route);
  const config: RequestInit = {
    method,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    credentials: options?.credentials || "same-origin",
    signal: options?.signal,
  };

  // 对于 POST/PUT 请求，添加请求体
  if ((method === "POST" || method === "PUT") && data !== undefined) {
    config.body = JSON.stringify(data);
  }

  return config;
}

// ==================== 类型安全的 fetch 包装器 ====================

/**
 * 类型安全的 fetch 函数
 */
export async function typedFetch<T extends APIRoute>(
  route: T,
  data?: APIRequest<T>,
  options?: APICallOptions
): Promise<APICallResult<APIRouteResponse<T>>> {
  const url = buildAPIURL(
    route,
    getRouteMethod(route) === "GET"
      ? (data as Record<string, unknown>)
      : undefined
  );
  const config = buildRequestConfig(
    route,
    getRouteMethod(route) !== "GET" ? data : undefined,
    options
  );

  try {
    const response = await fetch(url, config);
    const responseData = await response.json();

    return {
      data: responseData as APIRouteResponse<T>,
      status: response.status,
      headers: response.headers,
      ok: response.ok,
    };
  } catch (error) {
    throw new Error(
      `API call failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

// ==================== 导出类型别名 ====================

/**
 * 常用路由类型别名
 */
export type GitHubDataRoutes = RoutesByMethod<"GET"> &
  RoutesByMethod<"POST"> &
  ("GET /api/github-data" | "POST /api/github-data");

export type GitHubExtendedRoutes =
  | "GET /api/github-extended"
  | "POST /api/github-extended";

export type LeaderboardRoutes = "GET /api/leaderboard";

export type SubscriptionRoutes = "GET /api/subscription";

export type AIStreamRoutes = "POST /api/ai/stream" | "GET /api/ai/stream";

export type AnalyticsRoutes =
  | "GET /api/dashboard/analytics"
  | "GET /api/profile/stats";

export type DebugRoutes =
  | "POST /api/debug/ai-modules"
  | "GET /api/debug/ai-modules";

export type StripeRoutes =
  | "POST /api/stripe/create-checkout"
  | "POST /api/stripe/webhook";

export type CronRoutes =
  | "GET /api/cron/clean-expired-data"
  | "GET /api/cron/check-subscriptions";
