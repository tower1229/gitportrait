/**
 * API Response Utilities Tests
 *
 * Tests for the standardized API response functions (PRD-00).
 */

import { describe, it, expect, vi } from "vitest";
import {
  errorResponse,
  errorWithSuccess,
  successResponse,
  successWithWrapper,
  getErrorMessage,
  handleError,
  HttpStatus,
} from "@/api/utils/response";

// Mock Hono context
const createMockContext = () => {
  const response = { status: 200, body: null as unknown };
  return {
    json: vi.fn((data: unknown, status: number = 200) => {
      response.status = status;
      response.body = data;
      return response;
    }),
    _response: response,
  };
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
    errorResponse(ctx as any, HttpStatus.NOT_FOUND, "Resource not found");

    expect(ctx.json).toHaveBeenCalledWith(
      { error: "Resource not found" },
      404
    );
  });

  it("handles various status codes", () => {
    const ctx = createMockContext();

    errorResponse(ctx as any, HttpStatus.BAD_REQUEST, "Bad input");
    expect(ctx.json).toHaveBeenCalledWith({ error: "Bad input" }, 400);

    errorResponse(ctx as any, HttpStatus.UNAUTHORIZED, "Not authenticated");
    expect(ctx.json).toHaveBeenCalledWith({ error: "Not authenticated" }, 401);

    errorResponse(ctx as any, HttpStatus.FORBIDDEN, "No permission");
    expect(ctx.json).toHaveBeenCalledWith({ error: "No permission" }, 403);
  });
});

describe("errorWithSuccess", () => {
  it("returns error with success: false wrapper", () => {
    const ctx = createMockContext();
    errorWithSuccess(ctx as any, HttpStatus.BAD_REQUEST, "Invalid data");

    expect(ctx.json).toHaveBeenCalledWith(
      { success: false, error: "Invalid data" },
      400
    );
  });
});

describe("successResponse", () => {
  it("returns data with default 200 status", () => {
    const ctx = createMockContext();
    const data = { user: { id: "123", name: "Test" } };

    successResponse(ctx as any, data);

    expect(ctx.json).toHaveBeenCalledWith(data, 200);
  });

  it("allows custom status code", () => {
    const ctx = createMockContext();
    const data = { id: "new-resource" };

    successResponse(ctx as any, data, HttpStatus.CREATED);

    expect(ctx.json).toHaveBeenCalledWith(data, 201);
  });
});

describe("successWithWrapper", () => {
  it("returns data with success: true wrapper", () => {
    const ctx = createMockContext();
    const data = { user: { id: "123" }, token: "abc" };

    successWithWrapper(ctx as any, data);

    expect(ctx.json).toHaveBeenCalledWith(
      { success: true, user: { id: "123" }, token: "abc" },
      200
    );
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
  it("logs error and returns 500 response", () => {
    const ctx = createMockContext();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const error = new Error("Database connection failed");
    handleError(ctx as any, error, "Failed to process");

    expect(consoleSpy).toHaveBeenCalledWith("API Error:", error);
    expect(ctx.json).toHaveBeenCalledWith(
      { error: "Database connection failed" },
      500
    );

    consoleSpy.mockRestore();
  });

  it("uses fallback message for non-Error objects", () => {
    const ctx = createMockContext();
    vi.spyOn(console, "error").mockImplementation(() => {});

    handleError(ctx as any, { weird: "object" }, "Operation failed");

    expect(ctx.json).toHaveBeenCalledWith({ error: "Operation failed" }, 500);
  });
});

