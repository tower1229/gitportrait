import { describe, it, expect, vi } from "vitest";
import type { Context } from "hono";
import {
  errorResponse,
  getErrorMessage,
  handleError,
  HttpStatus,
} from "@/api/utils/response";

const createMockContext = (requestId?: string) => {
  const response = { status: 200, body: null as unknown };
  return {
    get: vi.fn((key: string) => (key === "requestId" ? requestId : undefined)),
    json: vi.fn((data: unknown, status: number = 200) => {
      response.status = status;
      response.body = data;
      return response;
    }),
    _response: response,
  } as unknown as Context;
};

describe("HttpStatus constants", () => {
  it("contains standard HTTP status codes", () => {
    expect(HttpStatus.OK).toBe(200);
    expect(HttpStatus.CREATED).toBe(201);
    expect(HttpStatus.BAD_REQUEST).toBe(400);
    expect(HttpStatus.UNAUTHORIZED).toBe(401);
    expect(HttpStatus.FORBIDDEN).toBe(403);
    expect(HttpStatus.NOT_FOUND).toBe(404);
    expect(HttpStatus.TOO_MANY_REQUESTS).toBe(429);
    expect(HttpStatus.INTERNAL_SERVER_ERROR).toBe(500);
  });
});

describe("errorResponse", () => {
  it("returns error with correct status and message", () => {
    const ctx = createMockContext();
    errorResponse(ctx, HttpStatus.NOT_FOUND, "Resource not found");

    expect(ctx.json).toHaveBeenCalledWith(
      { error: "Resource not found" },
      404
    );
  });

  it("handles various status codes", () => {
    const ctx = createMockContext();

    errorResponse(ctx, HttpStatus.BAD_REQUEST, "Bad input");
    expect(ctx.json).toHaveBeenCalledWith({ error: "Bad input" }, 400);

    errorResponse(ctx, HttpStatus.UNAUTHORIZED, "Not authenticated");
    expect(ctx.json).toHaveBeenCalledWith({ error: "Not authenticated" }, 401);

    errorResponse(ctx, HttpStatus.FORBIDDEN, "No permission");
    expect(ctx.json).toHaveBeenCalledWith({ error: "No permission" }, 403);
  });
});

describe("getErrorMessage", () => {
  it("extracts message from Error instance", () => {
    const error = new Error("Something went wrong");
    expect(getErrorMessage(error)).toBe("Something went wrong");
  });

  it("returns string errors as-is", () => {
    expect(getErrorMessage("Direct error")).toBe("Direct error");
  });

  it("returns fallback for unknown error types", () => {
    expect(getErrorMessage(null)).toBe("An unexpected error occurred");
    expect(getErrorMessage(undefined)).toBe("An unexpected error occurred");
    expect(getErrorMessage(123)).toBe("An unexpected error occurred");
    expect(getErrorMessage({ custom: "object" })).toBe(
      "An unexpected error occurred"
    );
  });

  it("uses custom fallback message", () => {
    expect(getErrorMessage(null, "Custom fallback")).toBe("Custom fallback");
  });
});

describe("handleError", () => {
  it("logs detailed error server-side and returns sanitized fallback message", () => {
    const ctx = createMockContext("req-123");
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const error = new Error("D1_ERROR: secret sqlite internals");
    handleError(ctx, error, "Failed to process");

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(consoleSpy.mock.calls[0][0])) as {
      level: string;
      event: string;
      requestId: string;
      error: { message: string };
    };
    expect(logged.level).toBe("error");
    expect(logged.event).toBe("api.error");
    expect(logged.requestId).toBe("req-123");
    expect(logged.error.message).toBe("D1_ERROR: secret sqlite internals");

    expect(ctx.json).toHaveBeenCalledWith({ error: "Failed to process" }, 500);

    consoleSpy.mockRestore();
  });

  it("uses fallback message for non-Error objects", () => {
    const ctx = createMockContext();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    handleError(ctx, { weird: "object" }, "Operation failed");

    expect(ctx.json).toHaveBeenCalledWith({ error: "Operation failed" }, 500);
    consoleSpy.mockRestore();
  });
});
