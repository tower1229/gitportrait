/**
 * API Response Utilities
 *
 * Provides consistent error and success response formatting
 * following PRD-00 standards.
 *
 * Error Response Format:
 * - { error: string } for simple error responses
 * - { success: false, error: string } when endpoint uses success wrapper
 *
 * HTTP Status Codes:
 * - 400: Bad Request (invalid input)
 * - 401: Unauthorized (not authenticated)
 * - 403: Forbidden (not authorized)
 * - 404: Not Found
 * - 409: Conflict
 * - 410: Gone (expired resources)
 * - 429: Too Many Requests (rate limited)
 * - 500: Internal Server Error
 */

import type { Context } from "hono";
import {
  NEEDS_REAUTH_ERROR_CODE,
  type PrivateAccessStatus,
} from "@/shared/types/core/private-access";

/**
 * Standard HTTP status codes for API responses
 */
export const HttpStatus = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  GONE: 410,
  PRECONDITION_FAILED: 412,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type HttpStatusCode = (typeof HttpStatus)[keyof typeof HttpStatus];

/**
 * Create an error response with standard format
 *
 * @param c - Hono context
 * @param status - HTTP status code
 * @param message - Error message
 * @returns Response with { error: string }
 *
 * @example
 * return errorResponse(c, HttpStatus.NOT_FOUND, "User not found");
 */
export function errorResponse(
  c: Context,
  status: number,
  message: string
) {
  return c.json({ error: message }, status as 400);
}

/**
 * Create an error response with success wrapper format
 *
 * @param c - Hono context
 * @param status - HTTP status code
 * @param message - Error message
 * @returns Response with { success: false, error: string }
 *
 * @example
 * return errorWithSuccess(c, HttpStatus.BAD_REQUEST, "Invalid input");
 */
export function errorWithSuccess(
  c: Context,
  status: number,
  message: string
) {
  return c.json({ success: false, error: message }, status as 400);
}

/**
 * Create a success response with data
 *
 * @param c - Hono context
 * @param data - Response data
 * @param status - HTTP status code (default: 200)
 * @returns Response with data
 *
 * @example
 * return successResponse(c, { user: userData });
 */
export function successResponse<T>(
  c: Context,
  data: T,
  status: number = HttpStatus.OK
) {
  return c.json(data, status as 200);
}

/**
 * Create a success response with success wrapper
 *
 * @param c - Hono context
 * @param data - Response data (spread into response)
 * @param status - HTTP status code (default: 200)
 * @returns Response with { success: true, ...data }
 *
 * @example
 * return successWithWrapper(c, { user: userData, token: "..." });
 */
export function successWithWrapper<T extends object>(
  c: Context,
  data: T,
  status: number = HttpStatus.OK
) {
  return c.json({ success: true, ...data }, status as 200);
}

/**
 * Extract error message from unknown error
 *
 * @param error - Unknown error object
 * @param fallback - Fallback message if error is not an Error instance
 * @returns Error message string
 */
export function getErrorMessage(
  error: unknown,
  fallback = "An unexpected error occurred"
): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return fallback;
}

/**
 * Handle error and return appropriate response
 *
 * @param c - Hono context
 * @param error - Unknown error object
 * @param fallback - Fallback error message
 * @returns Error response with 500 status
 *
 * @example
 * catch (error) {
 *   console.error("Failed to process:", error);
 *   return handleError(c, error, "Failed to process request");
 * }
 */
export function handleError(
  c: Context,
  error: unknown,
  fallback = "An unexpected error occurred"
) {
  console.error("API Error:", error);
  const message = getErrorMessage(error, fallback);
  return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, message);
}

/**
 * 412 response when private repo access requires GitHub re-authorization.
 */
export function needsReauthResponse(
  c: Context,
  message = "GitHub re-authorization required for private repository access"
) {
  return c.json(
    {
      success: false,
      code: NEEDS_REAUTH_ERROR_CODE,
      privateAccessStatus: "needs_reauth" satisfies PrivateAccessStatus,
      message,
    },
    HttpStatus.PRECONDITION_FAILED
  );
}

