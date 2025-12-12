import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { createUserDataService } from "../../services/user-data-service";
import { createGitHubService } from "../../services/github";

const github = new Hono<{ Bindings: Bindings }>();

// GET /api/github/data - Get user's complete GitHub data
github.get("/data", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const forceRefresh = c.req.query("refresh") === "true";

  try {
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const result = await userDataService.getUserCompleteData(user.id, {
      forceRefresh,
    });

    if (!result.success) {
      return c.json({ error: result.error }, 500);
    }

    return c.json({
      success: true,
      data: result.data,
    });
  } catch (error) {
    console.error("Error fetching GitHub data:", error);
    return c.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch data",
      },
      500
    );
  }
});

// POST /api/github/data - Force refresh user's GitHub data
github.post("/data", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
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
      return c.json({ error: result.error }, 500);
    }

    return c.json({
      success: true,
      message: "Data refreshed successfully",
      data: result.data,
    });
  } catch (error) {
    console.error("Error refreshing GitHub data:", error);
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to refresh data",
      },
      500
    );
  }
});

// GET /api/github/extended - Get extended GitHub data for AI analysis
github.get("/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    // Extended data service would be called here
    // For now, return the complete data which includes language stats
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    const result = await userDataService.getUserCompleteData(user.id);

    if (!result.success) {
      return c.json({ error: result.error }, 500);
    }

    return c.json({
      success: true,
      data: {
        languageStats: result.data?.userData?.languageStats,
        contributionData: {
          commits: result.data?.userData?.commits,
          pullRequests: result.data?.userData?.pullRequests,
          issues: result.data?.userData?.issues,
          reviews: result.data?.userData?.reviews,
          contributedRepos: result.data?.userData?.contributedRepos,
        },
        scores: result.data?.multiDimensionScore,
      },
    });
  } catch (error) {
    console.error("Error fetching extended GitHub data:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch extended data",
      },
      500
    );
  }
});

// POST /api/github/extended - Force update extended data
github.post("/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const userDataService = createUserDataService(
      c.env.DB,
      c.env.KV,
      c.env.GITHUB_TOKENS
    );

    // Invalidate caches and force refresh
    await userDataService.invalidateUserCaches(user.id);

    const result = await userDataService.getUserCompleteData(user.id, {
      forceRefresh: true,
    });

    if (!result.success) {
      return c.json({ error: result.error }, 500);
    }

    return c.json({
      success: true,
      message: "Extended data updated successfully",
      data: {
        languageStats: result.data?.userData?.languageStats,
        scores: result.data?.multiDimensionScore,
      },
    });
  } catch (error) {
    console.error("Error updating extended GitHub data:", error);
    return c.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update extended data",
      },
      500
    );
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
    return c.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to fetch user data",
      },
      500
    );
  }
});

export { github };
