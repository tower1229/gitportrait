/**
 * Dynamic Cover API Routes
 *
 * Handles dynamic cover endpoints:
 * - POST /api/dynamic-cover/set - Create rendering task
 * - GET /api/dynamic-cover/status - Get current cover status
 * - DELETE /api/dynamic-cover/revoke - Deactivate cover
 * - GET /api/dynamic-cover/tasks - List task history
 * - GET /api/dynamic-cover/tasks/:taskId - Get task details
 */

import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { drizzle } from "drizzle-orm/d1";
import { eq, and, desc, lt, sql } from "drizzle-orm";
import {
  dynamicCovers,
  coverRenderingTasks,
  shareLinks,
  users,
} from "../../services/db/schema";
import { errorResponse, HttpStatus, handleError } from "../utils/response";
import { createRenderingService } from "../../services/dynamic-cover";
import type {
  DynamicCoverStatusResponse,
  SetDynamicCoverResponse,
  RevokeDynamicCoverResponse,
  RenderingTasksResponse,
  RenderingTaskResponse,
} from "@/shared/types/api/responses";

const dynamicCover = new Hono<{ Bindings: Bindings }>();

// Create a separate router for the public git-card route
const gitCard = new Hono<{ Bindings: Bindings }>();

/**
 * GET /api/git-card/:username
 * Public endpoint to get dynamic cover image
 * Returns PNG image or redirects to default image
 */
gitCard.get("/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();

  try {
    const db = drizzle(c.env.DB);

    // Query dynamic cover (JOIN share_links to ensure it's active)
    const coverResult = await db
      .select({
        coverImageUrl: dynamicCovers.coverImageUrl,
        userId: dynamicCovers.userId,
        isActive: dynamicCovers.isActive,
      })
      .from(dynamicCovers)
      .innerJoin(shareLinks, eq(dynamicCovers.shareLinkId, shareLinks.id))
      .where(
        and(
          eq(dynamicCovers.githubUsername, username),
          eq(dynamicCovers.isActive, true),
          eq(shareLinks.isActive, true)
        )
      )
      .limit(1);

    // If no active cover, redirect to default image
    if (!coverResult.length || !coverResult[0].coverImageUrl) {
      return c.redirect("/images/default-cover.png");
    }

    // Try to get image from R2 directly for better control
    if (c.env.R2 && coverResult[0].userId) {
      try {
        const r2Key = `dynamic-covers/${coverResult[0].userId}/cover.png`;
        const object = await c.env.R2.get(r2Key);

        if (object) {
          const contentType = object.httpMetadata?.contentType || "image/png";
          return new Response(object.body, {
            headers: {
              "Content-Type": contentType,
              "Cache-Control": "public, max-age=3600",
            },
          });
        }
      } catch (r2Error) {
        console.error("[DynamicCover] R2 fetch error:", r2Error);
        // Fall through to redirect
      }
    }

    // Fallback: redirect to R2 public URL
    // The URL already includes version parameter for cache busting
    return c.redirect(coverResult[0].coverImageUrl);
  } catch (error) {
    console.error("[DynamicCover] Error getting cover image:", error);
    // On error, redirect to default image
    return c.redirect("/images/default-cover.png");
  }
});

/**
 * POST /api/dynamic-cover/set
 * Create a rendering task for dynamic cover
 */
dynamicCover.post("/set", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = (await c.req.json()) as {
    linkToken: string;
  };

  try {
    const db = drizzle(c.env.DB);

    // Validate share link exists and belongs to user
    const shareLinkResult = await db
      .select()
      .from(shareLinks)
      .where(
        and(
          eq(shareLinks.linkToken, body.linkToken),
          eq(shareLinks.userId, user.id),
          eq(shareLinks.isActive, true),
          sql`${shareLinks.expiresAt} > ${Date.now()}`
        )
      )
      .limit(1);

    if (!shareLinkResult.length) {
      return errorResponse(
        c,
        HttpStatus.BAD_REQUEST,
        "Share link not found. Please create a share link first."
      );
    }

    const shareLink = shareLinkResult[0];

    // Check for existing pending/rendering tasks
    const existingTask = await db
      .select()
      .from(coverRenderingTasks)
      .where(
        and(
          eq(coverRenderingTasks.userId, user.id),
          sql`${coverRenderingTasks.status} IN ('pending', 'rendering')`
        )
      )
      .limit(1);

    if (existingTask.length > 0) {
      return errorResponse(
        c,
        HttpStatus.TOO_MANY_REQUESTS,
        "Rendering in progress"
      );
    }

    // Create rendering task
    const taskId = crypto.randomUUID();
    const now = Date.now();

    await db.insert(coverRenderingTasks).values({
      id: taskId,
      userId: user.id,
      shareLinkId: shareLink.id,
      status: "pending",
      createdAt: now,
    });

    // Trigger async rendering (fire and forget)
    // The rendering will update the task status
    renderCoverAsync(
      c.env,
      taskId,
      user.id,
      shareLink.linkToken,
      shareLink.id
    ).catch((error) => {
      console.error(`[DynamicCover] Async rendering failed for task ${taskId}:`, error);
    });

    const response: SetDynamicCoverResponse = {
      success: true,
      data: {
        taskId,
        status: "pending",
        message: "Dynamic cover is being rendered...",
      },
    };

    return c.json(response);
  } catch (error) {
    return handleError(c, error, "Failed to set dynamic cover");
  }
});

/**
 * GET /api/dynamic-cover/status
 * Get current dynamic cover status
 */
dynamicCover.get("/status", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);

    // Query dynamic cover with share link info (JOIN)
    const coverResult = await db
      .select({
        userId: dynamicCovers.userId,
        githubUsername: dynamicCovers.githubUsername,
        shareLinkId: dynamicCovers.shareLinkId,
        coverImageUrl: dynamicCovers.coverImageUrl,
        isActive: dynamicCovers.isActive,
        createdAt: dynamicCovers.createdAt,
        updatedAt: dynamicCovers.updatedAt,
        shareLink: {
          id: shareLinks.id,
          templateType: shareLinks.templateType,
          backgroundId: shareLinks.backgroundId,
          aiAnalysisId: shareLinks.aiAnalysisId,
          aiPortraitId: shareLinks.aiPortraitId,
          linkToken: shareLinks.linkToken,
        },
      })
      .from(dynamicCovers)
      .innerJoin(shareLinks, eq(dynamicCovers.shareLinkId, shareLinks.id))
      .where(
        and(
          eq(dynamicCovers.userId, user.id),
          eq(dynamicCovers.isActive, true),
          eq(shareLinks.isActive, true)
        )
      )
      .limit(1);

    if (!coverResult.length) {
      const response: DynamicCoverStatusResponse = {
        success: true,
        data: {
          isActive: false,
        },
      };
      return c.json(response);
    }

    const cover = coverResult[0];
    const coverUrl = `/api/git-card/${cover.githubUsername}`;

    const response: DynamicCoverStatusResponse = {
      success: true,
      data: {
        isActive: true,
        coverUrl,
        coverImageUrl: cover.coverImageUrl,
        shareLinkId: cover.shareLinkId,
        shareLink: cover.shareLink,
        createdAt: cover.createdAt,
        updatedAt: cover.updatedAt,
      },
    };

    return c.json(response);
  } catch (error) {
    return handleError(c, error, "Failed to get dynamic cover status");
  }
});

/**
 * DELETE /api/dynamic-cover/revoke
 * Deactivate dynamic cover
 */
dynamicCover.delete("/revoke", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);

    // Update isActive to false
    await db
      .update(dynamicCovers)
      .set({
        isActive: false,
        updatedAt: Date.now(),
      })
      .where(eq(dynamicCovers.userId, user.id));

    const response: RevokeDynamicCoverResponse = {
      success: true,
      data: {
        message: "Dynamic cover revoked",
      },
    };

    return c.json(response);
  } catch (error) {
    return handleError(c, error, "Failed to revoke dynamic cover");
  }
});

/**
 * GET /api/dynamic-cover/tasks
 * List rendering task history with pagination
 */
dynamicCover.get("/tasks", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const db = drizzle(c.env.DB);

    const limit = Math.min(
      parseInt(c.req.query("limit") || "20"),
      100
    );
    const cursor = c.req.query("cursor");

    // Build where conditions
    const whereConditions = [eq(coverRenderingTasks.userId, user.id)];
    if (cursor) {
      whereConditions.push(lt(coverRenderingTasks.createdAt, parseInt(cursor)));
    }

    // Build query with JOIN to get share link info
    const tasks = await db
      .select({
        id: coverRenderingTasks.id,
        status: coverRenderingTasks.status,
        shareLinkId: coverRenderingTasks.shareLinkId,
        coverImageUrl: coverRenderingTasks.coverImageUrl,
        errorMessage: coverRenderingTasks.errorMessage,
        createdAt: coverRenderingTasks.createdAt,
        startedAt: coverRenderingTasks.startedAt,
        completedAt: coverRenderingTasks.completedAt,
        shareLink: {
          id: shareLinks.id,
          templateType: shareLinks.templateType,
          backgroundId: shareLinks.backgroundId,
          aiAnalysisId: shareLinks.aiAnalysisId,
          aiPortraitId: shareLinks.aiPortraitId,
          linkToken: shareLinks.linkToken,
        },
      })
      .from(coverRenderingTasks)
      .innerJoin(
        shareLinks,
        eq(coverRenderingTasks.shareLinkId, shareLinks.id)
      )
      .where(and(...whereConditions))
      .orderBy(desc(coverRenderingTasks.createdAt))
      .limit(limit + 1); // Fetch one extra to check if there's a next page

    // Check if there's a next page
    const hasNext = tasks.length > limit;
    const tasksToReturn = hasNext ? tasks.slice(0, limit) : tasks;
    const nextCursor = hasNext
      ? tasksToReturn[tasksToReturn.length - 1].createdAt.toString()
      : undefined;

    const response: RenderingTasksResponse = {
      success: true,
      data: {
        tasks: tasksToReturn,
        nextCursor,
      },
    };

    return c.json(response);
  } catch (error) {
    return handleError(c, error, "Failed to get rendering tasks");
  }
});

/**
 * GET /api/dynamic-cover/tasks/:taskId
 * Get single task details
 */
dynamicCover.get("/tasks/:taskId", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { taskId } = c.req.param();

  try {
    const db = drizzle(c.env.DB);

    const taskResult = await db
      .select({
        id: coverRenderingTasks.id,
        status: coverRenderingTasks.status,
        shareLinkId: coverRenderingTasks.shareLinkId,
        coverImageUrl: coverRenderingTasks.coverImageUrl,
        errorMessage: coverRenderingTasks.errorMessage,
        createdAt: coverRenderingTasks.createdAt,
        startedAt: coverRenderingTasks.startedAt,
        completedAt: coverRenderingTasks.completedAt,
        shareLink: {
          id: shareLinks.id,
          templateType: shareLinks.templateType,
          backgroundId: shareLinks.backgroundId,
          aiAnalysisId: shareLinks.aiAnalysisId,
          aiPortraitId: shareLinks.aiPortraitId,
          linkToken: shareLinks.linkToken,
        },
      })
      .from(coverRenderingTasks)
      .innerJoin(
        shareLinks,
        eq(coverRenderingTasks.shareLinkId, shareLinks.id)
      )
      .where(
        and(
          eq(coverRenderingTasks.id, taskId),
          eq(coverRenderingTasks.userId, user.id)
        )
      )
      .limit(1);

    if (!taskResult.length) {
      return errorResponse(c, HttpStatus.NOT_FOUND, "Task not found");
    }

    const response: RenderingTaskResponse = {
      success: true,
      data: taskResult[0],
    };

    return c.json(response);
  } catch (error) {
    return handleError(c, error, "Failed to get task details");
  }
});

/**
 * Async rendering function
 * Updates task status as it progresses
 */
async function renderCoverAsync(
  env: Bindings,
  taskId: string,
  userId: string,
  linkToken: string,
  shareLinkId: string
): Promise<void> {
  const db = drizzle(env.DB);

  try {
    // Update task status to rendering
    await db
      .update(coverRenderingTasks)
      .set({
        status: "rendering",
        startedAt: Date.now(),
      })
      .where(eq(coverRenderingTasks.id, taskId));

    // Create rendering service
    const renderingService = createRenderingService(
      env.BROWSER,
      env.R2,
      {
        appUrl: env.APP_URL,
        r2PublicUrl: env.R2_PUBLIC_URL,
      }
    );

    // Render the share link
    const result = await renderingService.renderShareLink(linkToken, userId);

    if (!result.success || !result.imageUrl) {
      // Update task as failed
      await db
        .update(coverRenderingTasks)
        .set({
          status: "failed",
          errorMessage: result.error || "Rendering failed",
          completedAt: Date.now(),
        })
        .where(eq(coverRenderingTasks.id, taskId));
      return;
    }

    // Get user's GitHub username
    const userResult = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!userResult.length) {
      throw new Error("User not found");
    }

    const githubUsername = userResult[0].username;

    // Update or create dynamic cover
    await db
      .insert(dynamicCovers)
      .values({
        userId,
        githubUsername,
        shareLinkId,
        coverImageUrl: result.imageUrl,
        isActive: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      .onConflictDoUpdate({
        target: dynamicCovers.userId,
        set: {
          shareLinkId,
          coverImageUrl: result.imageUrl,
          isActive: true,
          updatedAt: Date.now(),
        },
      });

    // Update task as done
    await db
      .update(coverRenderingTasks)
      .set({
        status: "done",
        coverImageUrl: result.imageUrl,
        completedAt: Date.now(),
      })
      .where(eq(coverRenderingTasks.id, taskId));
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : String(error);
    console.error(`[DynamicCover] Rendering error for task ${taskId}:`, errorMessage);

    // Update task as failed
    await db
      .update(coverRenderingTasks)
      .set({
        status: "failed",
        errorMessage: errorMessage,
        completedAt: Date.now(),
      })
      .where(eq(coverRenderingTasks.id, taskId));
  }
}

export { dynamicCover, gitCard };

