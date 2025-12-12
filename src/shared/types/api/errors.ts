/**
 * API 错误处理类型定义
 *
 * 本文件定义了统一的 API 错误类型，用于替代 API 路由中的 any 类型，
 * 提供类型安全的错误处理机制。
 *
 * 版本：V1.0 - 错误类型统一化
 * 状态：新增文件，用于替代 any 类型
 */

// ==================== 基础错误类型 ====================

/**
 * 基础 API 错误接口
 */
export interface APIErrorResponse {
  /** 错误代码 */
  code: string;
  /** 错误消息 */
  message: string;
  /** 错误详情 */
  details?: string;
  /** 错误时间戳 */
  timestamp: string;
  /** 请求路径 */
  path?: string;
  /** 请求方法 */
  method?: string;
}

/**
 * 标准 HTTP 错误响应
 */
export interface HTTPErrorResponse {
  success: false;
  error: APIErrorResponse;
  data?: null;
}

// ==================== 具体错误类型 ====================

/**
 * GitHub API 相关错误
 */
export interface GitHubAPIError extends APIErrorResponse {
  code:
    | "GITHUB_API_ERROR"
    | "GITHUB_RATE_LIMIT"
    | "GITHUB_NOT_FOUND"
    | "GITHUB_UNAUTHORIZED";
  /** GitHub API 状态码 */
  githubStatusCode?: number;
  /** GitHub API 错误详情 */
  githubErrorDetails?: string;
}

/**
 * 认证相关错误
 */
export interface AuthError extends APIErrorResponse {
  code:
    | "AUTH_REQUIRED"
    | "AUTH_INVALID"
    | "AUTH_EXPIRED"
    | "AUTH_INSUFFICIENT_PERMISSIONS";
  /** 认证失败原因 */
  authReason?: string;
}

/**
 * 数据验证错误
 */
export interface ValidationError extends APIErrorResponse {
  code: "VALIDATION_ERROR" | "INVALID_INPUT" | "MISSING_REQUIRED_FIELD";
  /** 验证失败的字段 */
  field?: string;
  /** 字段值 */
  value?: unknown;
  /** 验证规则 */
  rule?: string;
}

/**
 * 数据库操作错误
 */
export interface DatabaseError extends APIErrorResponse {
  code: "DB_CONNECTION_ERROR" | "DB_QUERY_ERROR" | "DB_TRANSACTION_ERROR";
  /** 数据库操作类型 */
  operation?: string;
  /** 数据库错误详情 */
  dbErrorDetails?: string;
}

/**
 * 外部服务错误
 */
export interface ExternalServiceError extends APIErrorResponse {
  code: "EXTERNAL_SERVICE_ERROR" | "SERVICE_UNAVAILABLE" | "TIMEOUT_ERROR";
  /** 服务名称 */
  serviceName?: string;
  /** 服务响应状态 */
  serviceStatus?: number;
}

// ==================== 错误类型联合 ====================

/**
 * 所有 API 错误的联合类型
 */
export type APIErrorType =
  | GitHubAPIError
  | AuthError
  | ValidationError
  | DatabaseError
  | ExternalServiceError
  | APIErrorResponse;

// ==================== 错误工厂函数 ====================

/**
 * 创建标准 API 错误
 */
export function createAPIError(
  code: string,
  message: string,
  details?: string,
  path?: string,
  method?: string
): APIErrorResponse {
  return {
    code,
    message,
    details,
    timestamp: new Date().toISOString(),
    path,
    method,
  };
}

/**
 * 创建 GitHub API 错误
 */
export function createGitHubError(
  code: GitHubAPIError["code"],
  message: string,
  githubStatusCode?: number,
  githubErrorDetails?: string
): GitHubAPIError {
  return {
    ...createAPIError(code, message),
    code,
    githubStatusCode,
    githubErrorDetails,
  };
}

/**
 * 创建认证错误
 */
export function createAuthError(
  code: AuthError["code"],
  message: string,
  authReason?: string
): AuthError {
  return {
    ...createAPIError(code, message),
    code,
    authReason,
  };
}

/**
 * 创建验证错误
 */
export function createValidationError(
  code: ValidationError["code"],
  message: string,
  field?: string,
  value?: unknown,
  rule?: string
): ValidationError {
  return {
    ...createAPIError(code, message),
    code,
    field,
    value,
    rule,
  };
}

// ==================== 错误类型守卫 ====================

/**
 * 检查是否为 GitHub API 错误
 */
export function isGitHubError(error: unknown): error is GitHubAPIError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as any).code === "string" &&
    (error as any).code.startsWith("GITHUB_")
  );
}

/**
 * 检查是否为认证错误
 */
export function isAuthError(error: unknown): error is AuthError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as any).code === "string" &&
    (error as any).code.startsWith("AUTH_")
  );
}

/**
 * 检查是否为验证错误
 */
export function isValidationError(error: unknown): error is ValidationError {
  return (
    (typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof (error as any).code === "string" &&
      (error as any).code.startsWith("VALIDATION_")) ||
    (error as any).code === "INVALID_INPUT" ||
    (error as any).code === "MISSING_REQUIRED_FIELD"
  );
}

/**
 * 检查是否为数据库错误
 */
export function isDatabaseError(error: unknown): error is DatabaseError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as any).code === "string" &&
    (error as any).code.startsWith("DB_")
  );
}

/**
 * 检查是否为外部服务错误
 */
export function isExternalServiceError(
  error: unknown
): error is ExternalServiceError {
  return (
    (typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof (error as any).code === "string" &&
      (error as any).code.startsWith("EXTERNAL_")) ||
    (error as any).code === "SERVICE_UNAVAILABLE" ||
    (error as any).code === "TIMEOUT_ERROR"
  );
}

// ==================== 错误响应工具 ====================

/**
 * 创建标准错误响应
 */
export function createErrorResponse(
  error: APIErrorType,
  statusCode: number = 500
): Response {
  const errorResponse: HTTPErrorResponse = {
    success: false,
    error,
    data: null,
  };

  return new Response(JSON.stringify(errorResponse), {
    status: statusCode,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

/**
 * 从异常创建错误响应
 */
export function createErrorResponseFromException(
  exception: unknown,
  path?: string,
  method?: string
): Response {
  let error: APIErrorResponse;

  if (exception instanceof Error) {
    error = createAPIError(
      "INTERNAL_ERROR",
      exception.message,
      exception.stack,
      path,
      method
    );
  } else if (typeof exception === "string") {
    error = createAPIError(
      "INTERNAL_ERROR",
      exception,
      undefined,
      path,
      method
    );
  } else {
    error = createAPIError(
      "INTERNAL_ERROR",
      "An unexpected error occurred",
      JSON.stringify(exception),
      path,
      method
    );
  }

  return createErrorResponse(error, 500);
}
