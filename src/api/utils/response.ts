import type { Context } from "hono";
import { logError } from "./logger";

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

export function errorResponse(
  c: Context,
  status: number,
  message: string
) {
  return c.json({ error: message }, status as 400);
}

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

export function handleError(
  c: Context,
  error: unknown,
  fallback = "An unexpected error occurred"
) {
  const requestId =
    typeof c.get === "function" ? c.get("requestId") : undefined;
  logError("api.error", {
    ...(requestId ? { requestId } : {}),
    error,
  });
  return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, fallback);
}
