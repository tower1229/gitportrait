/**
 * Type-safe API Client
 *
 * Provides typed wrappers for fetch requests, eliminating manual type assertions.
 * Uses shared APIResponse types for consistency with backend.
 */

import type { APIResponse, BaseErrorResponse, PrivateAccessStatus } from "@/shared/types/api";

/**
 * API error with structured information
 */
export class ApiError extends Error {
  public privateAccessStatus?: PrivateAccessStatus;

  constructor(
    message: string,
    public status: number,
    public code?: string,
    privateAccessStatus?: PrivateAccessStatus
  ) {
    super(message);
    this.name = "ApiError";
    this.privateAccessStatus = privateAccessStatus;
  }
}

export function isNeedsReauthApiError(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    (error.code === "needs_reauth" || error.privateAccessStatus === "needs_reauth")
  );
}

/**
 * Parse JSON response with proper typing
 */
async function parseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

/**
 * Extract error message from API response
 */
function extractErrorMessage(
  data: BaseErrorResponse | { error?: string; message?: string }
): string {
  if ("error" in data && data.error) return data.error;
  if ("message" in data && data.message) return data.message;
  return "发生未知错误";
}

interface ApiErrorPayload {
  success?: boolean;
  code?: string;
  message?: string;
  error?: string;
  privateAccessStatus?: PrivateAccessStatus;
}

function createApiError(response: Response, data: ApiErrorPayload): ApiError {
  const message = extractErrorMessage(data);
  const privateAccessStatus =
    data.privateAccessStatus ??
    (data.code === "needs_reauth" ? "needs_reauth" : undefined);

  return new ApiError(message, response.status, data.code, privateAccessStatus);
}

async function handleErrorResponse(response: Response): Promise<never> {
  try {
    const errorData = await parseJson<ApiErrorPayload>(response);
    throw createApiError(response, errorData);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(
      `请求失败（状态码 ${response.status}）`,
      response.status
    );
  }
}

function assertSuccessResponse<T>(
  response: Response,
  data: APIResponse<T>
): T {
  if (typeof data === "object" && data !== null) {
    if ("success" in data && data.success === false) {
      throw createApiError(response, data as ApiErrorPayload);
    }
    if ("data" in data && data.data !== undefined) {
      return data.data as T;
    }
  }
  return data as T;
}

/**
 * Type-safe GET request
 *
 * @example
 * const settings = await apiGet<UserSettings>("/api/settings");
 */
export async function apiGet<T>(url: string): Promise<T> {
  const response = await fetch(url);

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}

/**
 * Type-safe POST request
 *
 * @example
 * const result = await apiPost<ShareLink>("/api/share", { cardId: "123" });
 */
export async function apiPost<T, B = unknown>(
  url: string,
  body?: B
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}

/**
 * Type-safe PUT request
 *
 * @example
 * const updated = await apiPut<UserSettings>("/api/settings", { includePrivateRepos: true });
 */
export async function apiPut<T, B = unknown>(
  url: string,
  body?: B
): Promise<T> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}

/**
 * Type-safe DELETE request
 *
 * @example
 * await apiDelete("/api/share/123");
 * await apiDelete("/api/share-links", { linkId: "123" });
 */
export async function apiDelete<T = void, B = unknown>(
  url: string,
  body?: B
): Promise<T> {
  const response = await fetch(url, {
    method: "DELETE",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}
