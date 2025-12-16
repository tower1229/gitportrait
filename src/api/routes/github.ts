import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { createUserDataService } from "../../services/user-data-service";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { contributeDatas } from "../../services/db/schema";
import { normalizePlanId } from "../../shared/constants/subscription";
import {
  createGitHubService,
  createGitHubExtendedService,
} from "../../services/github";
import { BriefService } from "../../services/ai-brief/brief-service";
import type {
  GitHubUserInput,
  MultiDimensionScoreInput,
  PipelineInput,
} from "../../services/ai-brief/pipeline/types";
import {
  errorResponse,
  errorWithSuccess,
  handleError,
  HttpStatus,
} from "../utils/response";

const github = new Hono<{ Bindings: Bindings }>();

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

async function assertManualRefreshAllowed(
  c: any,
  userId: string
): Promise<{ ok: true } | Response> {
  const subscriptionService = createSubscriptionService(
    c.env.DB,
    c.env.STRIPE_SECRET_KEY
  );
  const subscription = await subscriptionService.getUserSubscription(userId);

  const isActive =
    !!subscription &&
    subscription.status === "active" &&
    subscription.currentPeriodEnd > Date.now();
  const planId = normalizePlanId(subscription?.planId);
  const isPro = isActive && (planId === "pro" || planId === "premium");

  if (!isPro) {
    return errorWithSuccess(
      c,
      HttpStatus.FORBIDDEN,
      "Manual refresh is available for Pro users only. Free users are auto-updated every 10 days."
    );
  }

  const db = drizzle(c.env.DB);
  const record = await db
    .select({ lastFullUpdate: contributeDatas.lastFullUpdate })
    .from(contributeDatas)
    .where(eq(contributeDatas.userId, userId))
    .get();

  const lastFullUpdate = record?.lastFullUpdate || 0;
  if (lastFullUpdate > 0) {
    const now = Date.now();
    const nextAvailableAt = lastFullUpdate + ONE_DAY_MS;
    if (now < nextAvailableAt) {
      return errorWithSuccess(
        c,
        HttpStatus.TOO_MANY_REQUESTS,
        "You can refresh your GitHub data once per day on Pro."
      );
    }
  }

  return { ok: true };
}

// GET /api/github/data - Get user's complete GitHub data
github.get("/data", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const invalidateCache = c.req.query("invalidateCache") === "true";
  const forceRefresh = c.req.query("refresh") === "true";

  try {
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    if (invalidateCache) {
      await userDataService.invalidateUserCaches(user.id);
    }

    if (forceRefresh) {
      const allowed = await assertManualRefreshAllowed(c, user.id);
      if (allowed instanceof Response) return allowed;
    }

    const result = await userDataService.getUserCompleteData(user.id, {
      forceRefresh,
    });

    if (!result.success) {
      return errorResponse(
        c,
        HttpStatus.INTERNAL_SERVER_ERROR,
        result.error || "Failed to fetch data"
      );
    }

    return c.json({
      success: true,
      data: result.data,
    });
  } catch (error) {
    return handleError(c, error, "Failed to fetch data");
  }
});

// GET /api/github/data/status - Check user's data status (for debugging)
github.get("/data/status", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const status = await userDataService.checkDataStatus(user.id);

    return c.json({
      success: true,
      data: {
        userId: user.id,
        ...status,
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to check status");
  }
});

// POST /api/github/data - Force refresh user's GitHub data
github.post("/data", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const allowed = await assertManualRefreshAllowed(c, user.id);
    if (allowed instanceof Response) return allowed;

    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    // Invalidate caches first
    await userDataService.invalidateUserCaches(user.id);

    // Get fresh data
    const result = await userDataService.getUserCompleteData(user.id, {
      forceRefresh: true,
    });

    if (!result.success) {
      return errorResponse(
        c,
        HttpStatus.INTERNAL_SERVER_ERROR,
        result.error || "Failed to refresh data"
      );
    }

    // Trigger AI brief generation silently after data refresh
    // This runs in the background and doesn't block the response
    console.log(`[GitHub Refresh] Checking if AI Brief should be triggered...`);
    console.log(
      `[GitHub Refresh] userData exists: ${!!result.data
        ?.userData}, scores exists: ${!!result.data?.multiDimensionScore}`
    );
    if (result.data?.userData && result.data?.multiDimensionScore) {
      console.log(
        `[GitHub Refresh] Preparing to trigger AI Brief for user: ${user.id}`
      );
      try {
        const userData: GitHubUserInput = {
          login: result.data.userData.login,
          name: result.data.userData.name || undefined,
          bio: result.data.userData.bio || undefined,
          location: result.data.userData.location || undefined,
          blog: result.data.userData.blog || undefined,
          publicRepos: result.data.userData.publicRepos,
          followers: result.data.userData.followers,
          following: result.data.userData.following,
          totalStars: result.data.userData.totalStars,
          totalForks: result.data.userData.totalForks,
          commits: result.data.userData.commits,
          pullRequests: result.data.userData.pullRequests,
          issues: result.data.userData.issues,
          reviews: result.data.userData.reviews,
          contributedRepos: result.data.userData.contributedRepos,
          languageStats: result.data.userData.languageStats
            ? typeof result.data.userData.languageStats === "string"
              ? JSON.parse(result.data.userData.languageStats)
              : result.data.userData.languageStats
            : undefined,
          userCreatedAt: result.data.userData.createdAt,
        };

        const scores: MultiDimensionScoreInput = {
          commitScore: result.data.multiDimensionScore.commitScore,
          collaborationScore:
            result.data.multiDimensionScore.collaborationScore,
          influenceScore: result.data.multiDimensionScore.influenceScore,
          explorationScore: result.data.multiDimensionScore.explorationScore,
          overallGrade: result.data.multiDimensionScore.overallGrade,
          totalScore: result.data.multiDimensionScore.totalScore,
        };

        const briefService = new BriefService(c.env.DB, c.env);
        const pipelineInput: PipelineInput = { userData, scores, locale: "en" };

        // Use waitUntil to ensure pipeline completes in background.
        // This is critical for Cloudflare Workers - without waitUntil,
        // the Worker may terminate before the async pipeline finishes.
        c.executionCtx.waitUntil(
          briefService
            .trigger(
              user.id,
              pipelineInput,
              "data_refresh",
              false, // syncMode = false (do not block request)
              c.executionCtx.waitUntil.bind(c.executionCtx)
            )
            .then((result) => {
              console.log(
                `[GitHub Data Refresh] AI Brief completed: status=${result.status}, briefId=${result.briefId}`
              );
            })
            .catch((err) => {
              console.error("AI Brief trigger failed:", err);
            })
        );

        console.log(
          `[GitHub Data Refresh] AI Brief triggered for user ${user.id}`
        );
      } catch (briefError) {
        // Log but don't fail the data refresh
        console.error("AI Brief trigger setup failed:", briefError);
      }
    }

    return c.json({
      success: true,
      message: "Data refreshed successfully",
      data: result.data,
    });
  } catch (error) {
    return handleError(c, error, "Failed to refresh data");
  }
});

// GET /api/github/extended - Get extended GitHub data for AI analysis
github.get("/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const startTime = Date.now();

    const extendedService = createGitHubExtendedService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    // Get extended data
    const extendedData = await extendedService.getExtendedData(user.id);
    const processingTime = Date.now() - startTime;

    if (!extendedData) {
      // Check status for better error message
      const status = await extendedService.checkExtendedDataStatus(user.id);

      return c.json(
        {
          success: false,
          error:
            status.updateStatus === "updating"
              ? "Data is being processed. Please try again in a few moments."
              : "Extended data not available. Please try refreshing your data.",
          metadata: {
            processingTime,
            status,
            dataSize: {
              recentRepositories: 0,
              popularRepositories: 0,
              commits: 0,
              readmes: 0,
              techStackFiles: 0,
              timeStats: 0,
              hasProjectTypeAnalysis: false,
              hasTechStackAnalysis: false,
              hasAnalysisMetadata: false,
            },
          },
        },
        status.updateStatus === "updating" ? 202 : 404
      );
    }

    return c.json({
      success: true,
      data: extendedData,
      metadata: {
        processingTime,
        dataSize: {
          recentRepositories: extendedData.recentRepositories.length,
          popularRepositories: extendedData.popularRepositories.length,
          commits: extendedData.commits.length,
          readmes: extendedData.readmes.length,
          techStackFiles: extendedData.techStackFiles.length,
          timeStats: extendedData.timeStats.length,
          hasProjectTypeAnalysis: !!extendedData.projectTypeAnalysis,
          hasTechStackAnalysis: !!extendedData.techStackAnalysis,
          hasAnalysisMetadata: !!extendedData.analysisMetadata,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching extended GitHub data:", error);
    return errorWithSuccess(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      error instanceof Error ? error.message : "Failed to fetch extended data"
    );
  }
});

// POST /api/github/extended - Force update extended data
github.post("/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const startTime = Date.now();

    // Parse request body for forceUpdate flag
    let forceUpdate = false;
    try {
      const body = await c.req.json();
      forceUpdate = body.forceUpdate === true;
    } catch {
      // If no body or parsing fails, use default
      forceUpdate = false;
    }

    console.log(
      `🔄 [GitHub Extended API] ${
        forceUpdate ? "Force" : "Conditional"
      } update for ${user.id}`
    );

    const extendedService = createGitHubExtendedService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    if (forceUpdate) {
      const allowed = await assertManualRefreshAllowed(c, user.id);
      if (allowed instanceof Response) return allowed;
      await extendedService.forceUpdateExtendedData(user.id);
    } else {
      await extendedService.silentCheckAndUpdate(user.id);
    }

    const processingTime = Date.now() - startTime;

    // Get status after update
    const status = await extendedService.checkExtendedDataStatus(user.id);

    return c.json({
      success: true,
      message: `Data refresh completed successfully${
        forceUpdate ? " (forced update)" : ""
      }`,
      status,
      metadata: {
        processingTime,
        userId: user.id,
        timestamp: new Date().toISOString(),
        updateMethod: forceUpdate
          ? "forced_synchronous"
          : "conditional_synchronous",
        forceUpdate,
      },
    });
  } catch (error) {
    console.error("Error updating extended GitHub data:", error);
    return errorWithSuccess(
      c,
      HttpStatus.INTERNAL_SERVER_ERROR,
      `Data refresh failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
});

// GET /api/github/extended/status - Get extended data status (lightweight)
github.get("/extended/status", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const extendedService = createGitHubExtendedService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const status = await extendedService.checkExtendedDataStatus(user.id);

    return c.json({
      success: true,
      status,
    });
  } catch (error) {
    return handleError(c, error, "Failed to check status");
  }
});

// GET /api/github/user/:username - Get public user data (no auth required)
github.get("/user/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();

  try {
    const githubService = createGitHubService(c.env.GITHUB_TOKENS);

    const { user: userData, contributions } =
      await githubService.getCompleteUserData(username);

    return c.json({
      success: true,
      data: {
        user: {
          login: userData.login,
          name: userData.name,
          avatarUrl: userData.avatar_url,
          bio: userData.bio,
          blog: userData.blog,
          location: userData.location,
          twitterUsername: userData.twitter_username,
          publicRepos: userData.public_repos,
          followers: userData.followers,
          following: userData.following,
          createdAt: userData.created_at,
        },
        contributions: {
          commits: contributions.commits,
          pullRequests: contributions.pull_requests,
          issues: contributions.issues,
          reviews: contributions.reviews,
          totalStars: contributions.total_stars,
          totalForks: contributions.total_forks,
          contributedRepos: contributions.contributed_repos,
          contributionScore: contributions.contribution_score,
          languageStats: contributions.language_stats,
        },
      },
    });
  } catch (error) {
    console.error(`Error fetching user data for ${username}:`, error);
    return handleError(c, error, "Failed to fetch user data");
  }
});

export { github };
