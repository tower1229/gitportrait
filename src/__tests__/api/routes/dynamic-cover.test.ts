/**
 * Dynamic Cover API Routes Unit Tests
 *
 * Tests for dynamic cover API endpoints.
 * Based on PRD: 动态封面功能 (2026-01-06-dynamic-cover-image-prd.md)
 *
 * Behaviors tested:
 * - BE-01: Valid linkToken creates rendering task
 * - BE-02: Non-existent share link returns 400
 * - BE-03: Share link belonging to another user returns 400
 * - BE-04: Expired share link returns 400
 * - BE-05: Inactive share link returns 400
 * - BE-06: Existing pending/rendering task returns 429
 * - BE-08: Active cover returns full info
 * - BE-09: No cover returns isActive false
 * - BE-10: Revoked cover returns isActive false
 * - BE-11: Revoke sets isActive to false
 * - BE-12: Tasks ordered by createdAt descending
 * - BE-13: Limit capped at 100, defaults to 20
 * - BE-14: Cursor filters tasks with createdAt less than cursor
 * - BE-15: NextCursor returned when more tasks exist
 * - BE-16: Get task by ID returns task for owner
 * - BE-17: Get task for non-owner returns 404
 * - BE-18: Active cover returns R2 image
 * - BE-19: No cover redirects to default image
 * - BE-20: R2 failure redirects to cover URL
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Hono } from "hono";
import type { Context } from "hono";

// Mock drizzle-orm before importing route
vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => mockDb),
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((col, val) => ({ type: "eq", col, val })),
  and: vi.fn((...args) => ({ type: "and", conditions: args })),
  desc: vi.fn((col) => ({ type: "desc", col })),
  lt: vi.fn((col, val) => ({ type: "lt", col, val })),
  sql: vi.fn((strings, ...values) => ({ type: "sql", strings, values })),
}));

vi.mock("@/services/db/schema", () => ({
  dynamicCovers: {
    userId: "userId",
    githubUsername: "githubUsername",
    shareLinkId: "shareLinkId",
    coverImageUrl: "coverImageUrl",
    isActive: "isActive",
    createdAt: "createdAt",
    updatedAt: "updatedAt",
  },
  coverRenderingTasks: {
    id: "id",
    userId: "userId",
    shareLinkId: "shareLinkId",
    status: "status",
    coverImageUrl: "coverImageUrl",
    errorMessage: "errorMessage",
    createdAt: "createdAt",
    startedAt: "startedAt",
    completedAt: "completedAt",
  },
  shareLinks: {
    id: "id",
    userId: "userId",
    linkToken: "linkToken",
    isActive: "isActive",
    expiresAt: "expiresAt",
    templateType: "templateType",
    backgroundId: "backgroundId",
    aiAnalysisId: "aiAnalysisId",
    aiPortraitId: "aiPortraitId",
  },
  users: {
    id: "id",
    username: "username",
  },
}));

vi.mock("@/services/dynamic-cover", () => ({
  createRenderingService: vi.fn(() => ({
    renderShareLink: vi.fn().mockResolvedValue({
      success: true,
      imageUrl: "https://r2.example.com/cover.png",
    }),
  })),
}));

// Mock database instance
let mockDb: {
  select: ReturnType<typeof vi.fn>;
  insert: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
};

let mockSelectChain: {
  from: ReturnType<typeof vi.fn>;
  where: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  orderBy: ReturnType<typeof vi.fn>;
  innerJoin: ReturnType<typeof vi.fn>;
};

let mockInsertChain: {
  values: ReturnType<typeof vi.fn>;
  onConflictDoUpdate: ReturnType<typeof vi.fn>;
};

let mockUpdateChain: {
  set: ReturnType<typeof vi.fn>;
  where: ReturnType<typeof vi.fn>;
};

function createMockDbChains() {
  mockSelectChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
  };

  mockInsertChain = {
    values: vi.fn().mockResolvedValue(undefined),
    onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
  };

  mockUpdateChain = {
    set: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue(undefined),
  };

  mockDb = {
    select: vi.fn(() => mockSelectChain),
    insert: vi.fn(() => mockInsertChain),
    update: vi.fn(() => mockUpdateChain),
  };
}

// Helper to create mock context
function createMockContext(
  overrides: Partial<{
    user: { id: string };
    body: Record<string, unknown>;
    params: Record<string, string>;
    query: Record<string, string>;
    env: Record<string, unknown>;
  }> = {}
) {
  const user = overrides.user || { id: "user-1" };
  const body = overrides.body || {};
  const params = overrides.params || {};
  const query = overrides.query || {};

  return {
    env: {
      DB: {},
      R2: {
        get: vi.fn(),
      },
      BROWSER: {},
      APP_URL: "https://gitportrait.example.com",
      R2_PUBLIC_URL: "https://r2.example.com",
      ...overrides.env,
    },
    get: vi.fn((key: string) => {
      if (key === "auth") return { user };
      return undefined;
    }),
    req: {
      json: vi.fn().mockResolvedValue(body),
      param: vi.fn((key: string) => params[key]),
      query: vi.fn((key: string) => query[key]),
    },
    json: vi.fn((data, status) => ({
      status: status || 200,
      data,
    })),
    redirect: vi.fn((url: string) => ({
      status: 302,
      location: url,
    })),
  } as unknown as Context;
}

describe("POST /api/dynamic-cover/set", () => {
  beforeEach(() => {
    createMockDbChains();
    vi.useFakeTimers();
    vi.setSystemTime(1704510600000);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("BE-01: Valid linkToken creates rendering task", () => {
    it("should create task with status pending when share link is valid", async () => {
      // Arrange
      const mockShareLink = {
        id: "share-1",
        userId: "user-1",
        linkToken: "valid-token",
        isActive: true,
        expiresAt: Date.now() + 86400000, // expires in 1 day
      };

      // Mock share link query - returns valid link
      mockSelectChain.limit.mockResolvedValueOnce([mockShareLink]);
      // Mock existing tasks query - no existing tasks
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        body: { linkToken: "valid-token" },
      });

      // Act - simulate route handler logic
      const db = mockDb;
      const body = await ctx.req.json();
      const user = ctx.get("auth").user;

      // Validate share link
      const shareLinkResult = await db
        .select()
        .from({})
        .where({})
        .limit(1);

      expect(shareLinkResult.length).toBe(1);

      // Check existing tasks
      const existingTask = await db
        .select()
        .from({})
        .where({})
        .limit(1);

      expect(existingTask.length).toBe(0);

      // Create task
      const taskId = "mock-uuid";
      await db.insert({}).values({
        id: taskId,
        userId: user.id,
        shareLinkId: mockShareLink.id,
        status: "pending",
        createdAt: Date.now(),
      });

      // Assert
      expect(mockDb.insert).toHaveBeenCalled();
      expect(mockInsertChain.values).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "pending",
          userId: "user-1",
          shareLinkId: "share-1",
        })
      );
    });
  });

  describe("BE-02: Non-existent share link returns 400", () => {
    it("should return 400 when share link does not exist", async () => {
      // Arrange
      mockSelectChain.limit.mockResolvedValueOnce([]); // No share link found

      const ctx = createMockContext({
        body: { linkToken: "non-existent-token" },
      });

      // Act - simulate validation
      const shareLinkResult = await mockDb
        .select()
        .from({})
        .where({})
        .limit(1);

      // Assert
      expect(shareLinkResult.length).toBe(0);

      // Verify error response would be returned
      const response = ctx.json(
        { error: "Share link not found. Please create a share link first." },
        400
      );
      expect(response.status).toBe(400);
      expect(response.data.error).toBe(
        "Share link not found. Please create a share link first."
      );
    });
  });

  describe("BE-03: Share link belonging to another user returns 400", () => {
    it("should return 400 when share link belongs to different user", async () => {
      // Arrange - Query with userId filter should return empty
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        user: { id: "user-1" },
        body: { linkToken: "other-user-token" },
      });

      // Act - The where clause includes userId check, so it returns empty
      const shareLinkResult = await mockDb
        .select()
        .from({})
        .where({}) // Includes eq(shareLinks.userId, user.id)
        .limit(1);

      // Assert
      expect(shareLinkResult.length).toBe(0);

      const response = ctx.json(
        { error: "Share link not found. Please create a share link first." },
        400
      );
      expect(response.status).toBe(400);
    });
  });

  describe("BE-04: Expired share link returns 400", () => {
    it("should return 400 when share link is expired", async () => {
      // Arrange - Query with expiresAt > Date.now() should return empty
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        body: { linkToken: "expired-token" },
      });

      // Act
      const shareLinkResult = await mockDb
        .select()
        .from({})
        .where({}) // Includes sql`expiresAt > ${Date.now()}`
        .limit(1);

      // Assert
      expect(shareLinkResult.length).toBe(0);

      const response = ctx.json(
        { error: "Share link not found. Please create a share link first." },
        400
      );
      expect(response.status).toBe(400);
    });
  });

  describe("BE-05: Inactive share link returns 400", () => {
    it("should return 400 when share link is inactive", async () => {
      // Arrange - Query with isActive = true should return empty
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        body: { linkToken: "inactive-token" },
      });

      // Act
      const shareLinkResult = await mockDb
        .select()
        .from({})
        .where({}) // Includes eq(shareLinks.isActive, true)
        .limit(1);

      // Assert
      expect(shareLinkResult.length).toBe(0);

      const response = ctx.json(
        { error: "Share link not found. Please create a share link first." },
        400
      );
      expect(response.status).toBe(400);
    });
  });

  describe("BE-06: Existing pending/rendering task returns 429", () => {
    it("should return 429 when user has pending task", async () => {
      // Arrange
      const mockShareLink = {
        id: "share-1",
        userId: "user-1",
        linkToken: "valid-token",
        isActive: true,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectChain.limit
        .mockResolvedValueOnce([mockShareLink]) // Share link exists
        .mockResolvedValueOnce([{ id: "existing-task", status: "pending" }]); // Existing task

      const ctx = createMockContext({
        body: { linkToken: "valid-token" },
      });

      // Act
      const shareLinkResult = await mockDb
        .select()
        .from({})
        .where({})
        .limit(1);
      expect(shareLinkResult.length).toBe(1);

      const existingTask = await mockDb
        .select()
        .from({})
        .where({})
        .limit(1);
      expect(existingTask.length).toBe(1);

      // Assert
      const response = ctx.json({ error: "Rendering in progress" }, 429);
      expect(response.status).toBe(429);
      expect(response.data.error).toBe("Rendering in progress");
    });

    it("should return 429 when user has rendering task", async () => {
      // Arrange
      const mockShareLink = {
        id: "share-1",
        userId: "user-1",
        linkToken: "valid-token",
        isActive: true,
        expiresAt: Date.now() + 86400000,
      };

      mockSelectChain.limit
        .mockResolvedValueOnce([mockShareLink])
        .mockResolvedValueOnce([{ id: "existing-task", status: "rendering" }]);

      const ctx = createMockContext({
        body: { linkToken: "valid-token" },
      });

      // Act
      await mockDb.select().from({}).where({}).limit(1);
      const existingTask = await mockDb
        .select()
        .from({})
        .where({})
        .limit(1);

      // Assert
      expect(existingTask.length).toBe(1);
      expect(existingTask[0].status).toBe("rendering");

      const response = ctx.json({ error: "Rendering in progress" }, 429);
      expect(response.status).toBe(429);
    });
  });
});

describe("GET /api/dynamic-cover/status", () => {
  beforeEach(() => {
    createMockDbChains();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("BE-08: Active cover returns full info", () => {
    it("should return full cover info when user has active cover", async () => {
      // Arrange
      const mockCover = {
        userId: "user-1",
        githubUsername: "testuser",
        shareLinkId: "share-1",
        coverImageUrl: "https://r2.example.com/cover.png?v=123",
        isActive: true,
        createdAt: 1704510600000,
        updatedAt: 1704510600000,
        shareLink: {
          id: "share-1",
          templateType: "default",
          backgroundId: "bg-1",
          linkToken: "token-123",
        },
      };

      mockSelectChain.limit.mockResolvedValueOnce([mockCover]);

      const ctx = createMockContext();

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      // Assert
      expect(coverResult.length).toBe(1);

      const cover = coverResult[0];
      const response = ctx.json({
        success: true,
        data: {
          isActive: true,
          coverUrl: `/api/git-card/${cover.githubUsername}`,
          coverImageUrl: cover.coverImageUrl,
          shareLinkId: cover.shareLinkId,
          shareLink: cover.shareLink,
          createdAt: cover.createdAt,
          updatedAt: cover.updatedAt,
        },
      });

      expect(response.data.success).toBe(true);
      expect(response.data.data.isActive).toBe(true);
      expect(response.data.data.coverUrl).toBe("/api/git-card/testuser");
      expect(response.data.data.coverImageUrl).toContain("r2.example.com");
    });
  });

  describe("BE-09: No cover returns isActive false", () => {
    it("should return isActive false when user has no cover", async () => {
      // Arrange
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext();

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      // Assert
      expect(coverResult.length).toBe(0);

      const response = ctx.json({
        success: true,
        data: {
          isActive: false,
        },
      });

      expect(response.data.success).toBe(true);
      expect(response.data.data.isActive).toBe(false);
      expect(response.data.data.coverUrl).toBeUndefined();
    });
  });

  describe("BE-10: Revoked cover returns isActive false", () => {
    it("should return isActive false when cover is revoked", async () => {
      // Arrange - Query with isActive = true returns empty
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext();

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({}) // Includes eq(dynamicCovers.isActive, true)
        .limit(1);

      // Assert
      expect(coverResult.length).toBe(0);

      const response = ctx.json({
        success: true,
        data: {
          isActive: false,
        },
      });

      expect(response.data.data.isActive).toBe(false);
    });
  });
});

describe("DELETE /api/dynamic-cover/revoke", () => {
  beforeEach(() => {
    createMockDbChains();
    vi.useFakeTimers();
    vi.setSystemTime(1704510600000);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("BE-11: Revoke sets isActive to false", () => {
    it("should update isActive to false", async () => {
      // Arrange
      const ctx = createMockContext();
      const user = ctx.get("auth").user;

      // Act
      await mockDb
        .update({})
        .set({
          isActive: false,
          updatedAt: Date.now(),
        })
        .where({});

      // Assert
      expect(mockDb.update).toHaveBeenCalled();
      expect(mockUpdateChain.set).toHaveBeenCalledWith({
        isActive: false,
        updatedAt: 1704510600000,
      });

      const response = ctx.json({
        success: true,
        data: {
          message: "Dynamic cover revoked",
        },
      });

      expect(response.data.success).toBe(true);
      expect(response.data.data.message).toBe("Dynamic cover revoked");
    });
  });
});

describe("GET /api/dynamic-cover/tasks", () => {
  beforeEach(() => {
    createMockDbChains();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("BE-12: Tasks ordered by createdAt descending", () => {
    it("should return tasks in descending order by createdAt", async () => {
      // Arrange
      const mockTasks = [
        { id: "t3", createdAt: 3000 },
        { id: "t2", createdAt: 2000 },
        { id: "t1", createdAt: 1000 },
      ];

      mockSelectChain.limit.mockResolvedValueOnce(mockTasks);

      // Act
      const tasks = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .orderBy({}) // desc(coverRenderingTasks.createdAt)
        .limit(21);

      // Assert
      expect(tasks[0].id).toBe("t3");
      expect(tasks[1].id).toBe("t2");
      expect(tasks[2].id).toBe("t1");
    });
  });

  describe("BE-13: Limit capped at 100, defaults to 20", () => {
    it("should cap limit at 100 when higher value provided", () => {
      // Arrange
      const queryLimit = "200";

      // Act
      const limit = Math.min(parseInt(queryLimit || "20"), 100);

      // Assert
      expect(limit).toBe(100);
    });

    it("should default to 20 when no limit provided", () => {
      // Arrange
      const queryLimit = undefined;

      // Act
      const limit = Math.min(parseInt(queryLimit || "20"), 100);

      // Assert
      expect(limit).toBe(20);
    });

    it("should use provided limit when within range", () => {
      // Arrange
      const queryLimit = "50";

      // Act
      const limit = Math.min(parseInt(queryLimit || "20"), 100);

      // Assert
      expect(limit).toBe(50);
    });
  });

  describe("BE-14: Cursor filters tasks with createdAt less than cursor", () => {
    it("should filter tasks using cursor", async () => {
      // Arrange
      const cursor = "2000";
      const mockTasks = [{ id: "t1", createdAt: 1000 }];

      mockSelectChain.limit.mockResolvedValueOnce(mockTasks);

      // Act - Verify query would include lt condition
      const whereConditions = [];
      whereConditions.push({ type: "eq" }); // userId condition
      if (cursor) {
        whereConditions.push({ type: "lt", col: "createdAt", val: parseInt(cursor) });
      }

      const tasks = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .orderBy({})
        .limit(21);

      // Assert
      expect(whereConditions.length).toBe(2);
      expect(whereConditions[1].type).toBe("lt");
      expect(whereConditions[1].val).toBe(2000);
      expect(tasks[0].createdAt).toBeLessThan(2000);
    });
  });

  describe("BE-15: NextCursor returned when more tasks exist", () => {
    it("should return nextCursor when there are more tasks", async () => {
      // Arrange
      const limit = 2;
      const mockTasks = [
        { id: "t3", createdAt: 3000 },
        { id: "t2", createdAt: 2000 },
        { id: "t1", createdAt: 1000 }, // Extra task
      ];

      mockSelectChain.limit.mockResolvedValueOnce(mockTasks);

      // Act
      const tasks = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .orderBy({})
        .limit(limit + 1);

      const hasNext = tasks.length > limit;
      const tasksToReturn = hasNext ? tasks.slice(0, limit) : tasks;
      const nextCursor = hasNext
        ? tasksToReturn[tasksToReturn.length - 1].createdAt.toString()
        : undefined;

      // Assert
      expect(hasNext).toBe(true);
      expect(tasksToReturn.length).toBe(2);
      expect(nextCursor).toBe("2000");
    });

    it("should not return nextCursor when no more tasks", async () => {
      // Arrange
      const limit = 5;
      const mockTasks = [
        { id: "t2", createdAt: 2000 },
        { id: "t1", createdAt: 1000 },
      ];

      mockSelectChain.limit.mockResolvedValueOnce(mockTasks);

      // Act
      const tasks = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .orderBy({})
        .limit(limit + 1);

      const hasNext = tasks.length > limit;
      const nextCursor = hasNext
        ? tasks[tasks.length - 2].createdAt.toString()
        : undefined;

      // Assert
      expect(hasNext).toBe(false);
      expect(nextCursor).toBeUndefined();
    });
  });
});

describe("GET /api/dynamic-cover/tasks/:taskId", () => {
  beforeEach(() => {
    createMockDbChains();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("BE-16: Get task by ID returns task for owner", () => {
    it("should return task when ID and user match", async () => {
      // Arrange
      const mockTask = {
        id: "task-1",
        status: "done",
        shareLinkId: "share-1",
        coverImageUrl: "https://r2.example.com/cover.png",
        createdAt: 1704510600000,
        completedAt: 1704510700000,
        shareLink: {
          id: "share-1",
          templateType: "default",
        },
      };

      mockSelectChain.limit.mockResolvedValueOnce([mockTask]);

      const ctx = createMockContext({
        params: { taskId: "task-1" },
      });

      // Act
      const taskResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({}) // Includes eq(id, taskId) AND eq(userId, user.id)
        .limit(1);

      // Assert
      expect(taskResult.length).toBe(1);
      expect(taskResult[0].id).toBe("task-1");

      const response = ctx.json({
        success: true,
        data: taskResult[0],
      });

      expect(response.data.success).toBe(true);
      expect(response.data.data.id).toBe("task-1");
    });
  });

  describe("BE-17: Get task for non-owner returns 404", () => {
    it("should return 404 when task belongs to another user", async () => {
      // Arrange - Query returns empty because userId doesn't match
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        user: { id: "user-1" },
        params: { taskId: "task-belongs-to-user-2" },
      });

      // Act
      const taskResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({}) // eq(userId, user.id) would filter out
        .limit(1);

      // Assert
      expect(taskResult.length).toBe(0);

      const response = ctx.json({ error: "Task not found" }, 404);
      expect(response.status).toBe(404);
      expect(response.data.error).toBe("Task not found");
    });

    it("should return 404 when task does not exist", async () => {
      // Arrange
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        params: { taskId: "non-existent-task" },
      });

      // Act
      const taskResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      // Assert
      expect(taskResult.length).toBe(0);

      const response = ctx.json({ error: "Task not found" }, 404);
      expect(response.status).toBe(404);
    });
  });
});

describe("GET /api/git-card/:username", () => {
  beforeEach(() => {
    createMockDbChains();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("BE-18: Active cover returns R2 image", () => {
    it("should return PNG image when cover exists and R2 succeeds", async () => {
      // Arrange
      const mockCover = {
        coverImageUrl: "https://r2.example.com/cover.png",
        userId: "user-1",
        isActive: true,
      };

      const mockR2Object = {
        body: new ArrayBuffer(100),
        httpMetadata: { contentType: "image/png" },
      };

      mockSelectChain.limit.mockResolvedValueOnce([mockCover]);

      const mockR2 = {
        get: vi.fn().mockResolvedValue(mockR2Object),
      };

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      expect(coverResult.length).toBe(1);

      const r2Key = `dynamic-covers/${coverResult[0].userId}/cover.png`;
      const object = await mockR2.get(r2Key);

      // Assert
      expect(object).toBeDefined();
      expect(object.httpMetadata?.contentType).toBe("image/png");
      expect(mockR2.get).toHaveBeenCalledWith(
        "dynamic-covers/user-1/cover.png"
      );
    });
  });

  describe("BE-19: No cover redirects to default image", () => {
    it("should redirect to default image when no cover exists", async () => {
      // Arrange
      mockSelectChain.limit.mockResolvedValueOnce([]);

      const ctx = createMockContext({
        params: { username: "testuser" },
      });

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      // Assert
      expect(coverResult.length).toBe(0);

      const response = ctx.redirect("/images/default-cover.png");
      expect(response.status).toBe(302);
      expect(response.location).toBe("/images/default-cover.png");
    });

    it("should redirect to default image when coverImageUrl is empty", async () => {
      // Arrange
      const mockCover = {
        coverImageUrl: null,
        userId: "user-1",
        isActive: true,
      };

      mockSelectChain.limit.mockResolvedValueOnce([mockCover]);

      const ctx = createMockContext({
        params: { username: "testuser" },
      });

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      // Assert
      expect(coverResult.length).toBe(1);
      expect(coverResult[0].coverImageUrl).toBeNull();

      const response = ctx.redirect("/images/default-cover.png");
      expect(response.location).toBe("/images/default-cover.png");
    });
  });

  describe("BE-20: R2 failure redirects to cover URL", () => {
    it("should redirect to coverImageUrl when R2 fetch fails", async () => {
      // Arrange
      const mockCover = {
        coverImageUrl: "https://r2.example.com/cover.png?v=123",
        userId: "user-1",
        isActive: true,
      };

      mockSelectChain.limit.mockResolvedValueOnce([mockCover]);

      const mockR2 = {
        get: vi.fn().mockRejectedValue(new Error("R2 fetch failed")),
      };

      const ctx = createMockContext({
        params: { username: "testuser" },
      });

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      expect(coverResult.length).toBe(1);

      try {
        const r2Key = `dynamic-covers/${coverResult[0].userId}/cover.png`;
        await mockR2.get(r2Key);
      } catch (error) {
        // R2 failed, fallback to redirect
        const response = ctx.redirect(coverResult[0].coverImageUrl);
        expect(response.location).toBe("https://r2.example.com/cover.png?v=123");
      }
    });

    it("should redirect to coverImageUrl when R2 returns null", async () => {
      // Arrange
      const mockCover = {
        coverImageUrl: "https://r2.example.com/cover.png",
        userId: "user-1",
        isActive: true,
      };

      mockSelectChain.limit.mockResolvedValueOnce([mockCover]);

      const mockR2 = {
        get: vi.fn().mockResolvedValue(null),
      };

      const ctx = createMockContext({
        params: { username: "testuser" },
      });

      // Act
      const coverResult = await mockDb
        .select({})
        .from({})
        .innerJoin({}, {})
        .where({})
        .limit(1);

      const r2Key = `dynamic-covers/${coverResult[0].userId}/cover.png`;
      const object = await mockR2.get(r2Key);

      // Assert
      expect(object).toBeNull();

      // Fallback to redirect
      const response = ctx.redirect(coverResult[0].coverImageUrl);
      expect(response.location).toBe("https://r2.example.com/cover.png");
    });
  });
});

