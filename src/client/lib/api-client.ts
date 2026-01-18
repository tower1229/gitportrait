/**
 * Type-safe API Client
 *
 * Provides typed wrappers for fetch requests, eliminating manual type assertions.
 * Uses shared APIResponse types for consistency with backend.
 */

import type { APIResponse, BaseErrorResponse } from "@/types";

/**
 * API error with structured information
 */
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
    this.name = "ApiError";
  }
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
  return "Unknown error";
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
    let errorMessage = `HTTP error! status: ${response.status}`;
    try {
      const errorData = await parseJson<{ error?: string; message?: string }>(
        response
      );
      errorMessage = extractErrorMessage(errorData);
    } catch {
      // Use default error message
    }
    throw new ApiError(errorMessage, response.status);
  }

  const data = await parseJson<APIResponse<T>>(response);

  if (data.success === false) {
    throw new ApiError(extractErrorMessage(data), response.status);
  }

  // Return data field if present, otherwise return full response
  return "data" in data && data.data !== undefined
    ? data.data
    : (data as unknown as T);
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
    let errorMessage = `HTTP error! status: ${response.status}`;
    try {
      const errorData = await parseJson<{ error?: string; message?: string }>(
        response
      );
      errorMessage = extractErrorMessage(errorData);
    } catch {
      // Use default error message
    }
    throw new ApiError(errorMessage, response.status);
  }

  const data = await parseJson<APIResponse<T>>(response);

  if (data.success === false) {
    throw new ApiError(extractErrorMessage(data), response.status);
  }

  return "data" in data && data.data !== undefined
    ? data.data
    : (data as unknown as T);
}

/**
 * Type-safe PUT request
 *
 * @example
 * const updated = await apiPut<UserSettings>("/api/settings", { locale: "zh" });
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
    let errorMessage = `HTTP error! status: ${response.status}`;
    try {
      const errorData = await parseJson<{ error?: string; message?: string }>(
        response
      );
      errorMessage = extractErrorMessage(errorData);
    } catch {
      // Use default error message
    }
    throw new ApiError(errorMessage, response.status);
  }

  const data = await parseJson<APIResponse<T>>(response);

  if (data.success === false) {
    throw new ApiError(extractErrorMessage(data), response.status);
  }

  return "data" in data && data.data !== undefined
    ? data.data
    : (data as unknown as T);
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
    let errorMessage = `HTTP error! status: ${response.status}`;
    try {
      const errorData = await parseJson<{ error?: string; message?: string }>(
        response
      );
      errorMessage = extractErrorMessage(errorData);
    } catch {
      // Use default error message
    }
    throw new ApiError(errorMessage, response.status);
  }

  const data = await parseJson<APIResponse<T>>(response);

  if (data.success === false) {
    throw new ApiError(extractErrorMessage(data), response.status);
  }

  return "data" in data && data.data !== undefined
    ? data.data
    : (data as unknown as T);
}
