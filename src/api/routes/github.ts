import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "@/shared/types/platform/bindings";
import {
  createUserDataService,
  createReadOnlyUserDataService,
} from "../../services/user-data-service";
import { createSubscriptionService } from "../../services/stripe/subscription";
import { drizzle } from "drizzle-orm/d1";
import { normalizePlanId } from "../../shared/constants/subscription";
import {
  createGitHubExtendedService,
  createReadOnlyGitHubExtendedService,
  createGitHubService,
  TimeStatsFetchError,
} from "../../services/github";
import { buildTimeStatsFetchMessage } from "../../services/github/time-stats-messages";
import { DataVersionService } from "../../services/data-version-service";
import {
  errorResponse,
  errorWithSuccess,
  handleError,
  HttpStatus,
  needsReauthResponse,
} from "../utils/response";
import {
  loadOwnerFetchAccess,
  NeedsReauthError,
} from "../utils/owner-github-access";
import { loadPrivateAccessStatus } from "../../services/github/private-access-gate";

const github = new Hono<{ Bindings: Bindings }>();

async function resolveOwnerServices(c: { env: Bindings }, userId: string) {
  const access = await loadOwnerFetchAccess(c.env, userId);
  return {
    ...access,
    userDataService: createUserDataService(
      c.env.DB,
      c.env.KV,
      access.fetchContext.githubService
    ),
    extendedService: access.fetchContext.extendedService,
  };
}

function handleOwnerAccessError(c: { json: Function }, error: unknown): Response | null {
  if (error instanceof NeedsReauthError) {
    return needsReauthResponse(c as any);
  }
  return null;
}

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
  const isPro = isActive && planId === "pro";

  if (!isPro) {
    return errorWithSuccess(
      c,
      HttpStatus.FORBIDDEN,
      "Manual refresh is available for Pro users only. Free users are auto-updated every 10 days."
    );
  }

  // 使用 DataVersionService 统一判断刷新配额（基于 userQuotas.dataRefreshLastAt）
  // 而不是 contributeDatas.lastFullUpdate，因为 fix data 也会更新 lastFullUpdate
  const dataVersionService = new DataVersionService(c.env.DB);
  const refreshQuota = await dataVersionService.checkRefreshQuota(
    userId,
    isPro
  );

  if (!refreshQuota.canRefresh) {
    return errorWithSuccess(
      c,
      HttpStatus.TOO_MANY_REQUESTS,
      "You can refresh your GitHub data once per day on Pro."
    );
  }

  return { ok: true };
}

// GET /api/github/data - Get user's complete GitHub data
github.get("/data", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const invalidateCache = c.req.query("invalidateCache") === "true";
  const forceRefresh = c.req.query("refresh") === "true";

  try {
    const { userDataService } = await resolveOwnerServices(c, user.id);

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
    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;
    return handleError(c, error, "Failed to fetch data");
  }
});

// GET /api/github/data/status - Check user's data status (for debugging)
github.get("/data/status", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const privateAccessStatus = await loadPrivateAccessStatus(
      c.env.DB,
      user.id
    );
    const userDataService = createReadOnlyUserDataService(c.env.DB, c.env.KV);

    const status = await userDataService.checkDataStatus(user.id);

    return c.json({
      success: true,
      data: {
        userId: user.id,
        privateAccessStatus,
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
    const startTime = Date.now();

    // 只调用一次 assertManualRefreshAllowed 检查配额，基础数据和 Extended 数据共享配额
    const allowed = await assertManualRefreshAllowed(c, user.id);
    if (allowed instanceof Response) return allowed;

    const { userDataService, extendedService } = await resolveOwnerServices(
      c,
      user.id
    );

    // Invalidate caches first
    await userDataService.invalidateUserCaches(user.id);

    // 更新基础数据
    const result = await userDataService.getUserCompleteData(user.id, {
      forceRefresh: true,
    });

    if (!result.success) {
      // Record failed refresh
      const dataVersionService = new DataVersionService(c.env.DB);
      const versionLabel = DataVersionService.generateVersionLabel();
      await dataVersionService.recordDataUpdate(
        user.id,
        versionLabel,
        "manual",
        "failed",
        result.error
      );

      return errorResponse(
        c,
        HttpStatus.INTERNAL_SERVER_ERROR,
        result.error || "Failed to refresh data"
      );
    }

    // Generate version label and record successful refresh
    const dataVersionService = new DataVersionService(c.env.DB);
    const versionLabel = DataVersionService.generateVersionLabel();

    // Update version label in contributeData and record to history
    await Promise.all([
      dataVersionService.updateVersionLabel(user.id, versionLabel),
      dataVersionService.recordDataUpdate(
        user.id,
        versionLabel,
        "manual",
        "success"
      ),
      dataVersionService.recordManualRefresh(user.id),
    ]);

    console.log(
      `[GitHub Data Refresh] Data refreshed for user ${user.id}, version: ${versionLabel}`
    );

    // 触发 Extended 数据更新（直接调用 service 层方法，不通过 API，不消耗额外配额）
    // 使用 waitUntil 绑定后台更新任务到请求生命周期
    // 即使任务可能超过 30 秒，至少能确保任务开始执行

    // 先标记为 updating（确保状态检查时记录已存在）
    await extendedService.markAsUpdating(user.id);

    // 使用 waitUntil 绑定后台更新任务
    const updatePromise = extendedService
      .triggerBackgroundUpdate(user.id)
      .catch((error: Error) => {
        console.error(
          `[GitHub Data Refresh] Extended data update failed for user ${user.id}:`,
          error
        );
      });
    c.executionCtx.waitUntil(updatePromise);

    const processingTime = Date.now() - startTime;

    // NOTE: Auto AI Portrait trigger removed per PRD - GitHub数据版本管理与配额体系
    // Users should manually trigger AI analysis when they see "new version available" prompt

    return c.json({
      success: true,
      message: "基础数据更新成功，扩展数据正在后台更新",
      data: {
        ...result.data,
        dataVersionLabel: versionLabel,
      },
      metadata: {
        processingTime,
        extendedDataUpdated: "pending" as const,
        extendedDataMessage:
          "扩展数据更新可能需要几分钟，请稍后通过数据完整性检测查看状态",
      },
    });
  } catch (error) {
    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;
    return handleError(c, error, "Failed to refresh data");
  }
});

// GET /api/github/data/validity - Check data integrity
github.get("/data/validity", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const privateAccessStatus = await loadPrivateAccessStatus(
      c.env.DB,
      user.id
    );
    const userDataService = createReadOnlyUserDataService(c.env.DB, c.env.KV);
    const extendedService = createReadOnlyGitHubExtendedService(
      c.env.DB,
      c.env.KV
    );

    // 调用增强后的检测方法获取数据完整性状态
    const basicDataStatus = await userDataService.checkDataStatus(user.id);
    const extendedDataStatus = await extendedService.checkExtendedDataStatus(
      user.id
    );

    // 判断整体完整性
    const isComplete =
      (basicDataStatus.valid ?? false) && (extendedDataStatus.valid ?? false);
    const requiresRetry = !isComplete;

    return c.json({
      success: true,
      data: {
        basicData: {
          exists: basicDataStatus.exists,
          valid: basicDataStatus.valid ?? false,
          updateStatus: basicDataStatus.updateStatus,
          issues: basicDataStatus.issues,
        },
        extendedData: {
          exists: extendedDataStatus.exists,
          valid: extendedDataStatus.valid ?? false,
          updateStatus: extendedDataStatus.updateStatus,
          issues: extendedDataStatus.issues,
          // 新增字段：时间统计相关状态
          coreDataValid: extendedDataStatus.coreDataValid,
          timeStatsValid: extendedDataStatus.timeStatsValid,
          timeStatsExists: extendedDataStatus.timeStatsExists,
          timeStatsFetchedAt: extendedDataStatus.timeStatsFetchedAt,
          timeStatsSummary: extendedDataStatus.timeStatsSummary,
          timeStatsFetchStatus: extendedDataStatus.timeStatsFetchStatus,
          timeStatsFetchProgress: extendedDataStatus.timeStatsFetchProgress,
          timeStatsActionRequired: extendedDataStatus.timeStatsActionRequired,
          // 错误信息（如果更新失败）
          errorMessage: extendedDataStatus.errorMessage,
        },
        isComplete,
        requiresRetry,
        privateAccessStatus,
      },
    });
  } catch (error) {
    return handleError(c, error, "Failed to check data validity");
  }
});

// POST /api/github/data/retry - Free retry for incomplete data (no quota consumed)
github.post("/data/retry", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const startTime = Date.now();

    const { userDataService, extendedService } = await resolveOwnerServices(
      c,
      user.id
    );

    // 先检测数据完整性，获取当前状态
    const basicDataStatus = await userDataService.checkDataStatus(user.id);
    const extendedDataStatus = await extendedService.checkExtendedDataStatus(
      user.id
    );

    // 记录修复前的状态
    const beforeFix = {
      basicDataValid: basicDataStatus.valid ?? false,
      extendedDataValid: extendedDataStatus.valid ?? false,
      basicDataIssues: basicDataStatus.issues,
      extendedDataIssues: extendedDataStatus.issues,
    };

    // 严格判断是否需要修复（防止滥用）
    if (
      beforeFix.basicDataValid === true &&
      beforeFix.extendedDataValid === true
    ) {
      return c.json(
        {
          success: false,
          error: "Data is already complete. No retry needed.",
          data: {
            basicData: { valid: true },
            extendedData: { valid: true },
          },
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // 解析请求体（可选：指定要修复的数据类型）
    let fixBasicData: boolean | undefined;
    let fixExtendedData: boolean | undefined;
    try {
      const body = await c.req.json();
      fixBasicData = body.fixBasicData;
      fixExtendedData = body.fixExtendedData;
    } catch {
      // 如果请求体为空或解析失败，使用默认逻辑（修复所有不完整的数据）
    }

    // 分别修复数据（只修复有问题的数据，节省资源）
    // 显式模式：当请求体提供 fixBasicData/fixExtendedData 任一字段时，
    // 仅执行被明确设置为 true 的修复项，不再自动修复其它异常项。
    const explicitFixMode =
      fixBasicData !== undefined || fixExtendedData !== undefined;
    let basicDataFixed = false;
    let extendedDataFixed = false;

    // 修复基础数据
    if (
      (explicitFixMode ? fixBasicData === true : !beforeFix.basicDataValid) &&
      !beforeFix.basicDataValid
    ) {
      // 不调用 assertManualRefreshAllowed，不消耗配额
      await userDataService.invalidateUserCaches(user.id);
      const result = await userDataService.getUserCompleteData(user.id, {
        forceRefresh: true,
      });
      if (result.success) {
        basicDataFixed = true;
      }
    }

    // 修复 Extended 数据
    if (
      (explicitFixMode
        ? fixExtendedData === true
        : !beforeFix.extendedDataValid) &&
      !beforeFix.extendedDataValid
    ) {
      // 不调用 assertManualRefreshAllowed，不消耗配额
      // 先标记为 updating（确保状态检查时记录已存在）
      await extendedService.markAsUpdating(user.id);
      extendedDataFixed = true;

      // 使用 waitUntil 绑定后台更新任务到请求生命周期
      // 即使任务可能超过 30 秒，至少能确保任务开始执行
      const updatePromise = extendedService
        .triggerBackgroundUpdate(user.id)
        .catch((error: Error) => {
          console.error(
            `[Data Retry] Extended data update failed for user ${user.id}:`,
            error
          );
        });
      c.executionCtx.waitUntil(updatePromise);
    }

    const processingTime = Date.now() - startTime;

    // 获取修复后的状态（如果修复成功）
    const afterBasicDataStatus = basicDataFixed
      ? await userDataService.checkDataStatus(user.id)
      : basicDataStatus;
    const afterExtendedDataStatus = extendedDataFixed
      ? await extendedService.checkExtendedDataStatus(user.id)
      : extendedDataStatus;

    const afterFix = {
      basicDataValid: afterBasicDataStatus.valid ?? false,
      extendedDataValid: afterExtendedDataStatus.valid ?? false,
    };

    return c.json({
      success: true,
      message: "Data retry completed",
      data: {
        basicDataFixed,
        extendedDataFixed,
        beforeFix,
        afterFix,
      },
      metadata: {
        processingTime,
      },
    });
  } catch (error) {
    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;
    return handleError(c, error, "Failed to retry data fix");
  }
});

// GET /api/github/extended - Get extended GitHub data for AI analysis
// Query params:
//   - invalidateCache?: boolean (optional, for debugging) - Force cache invalidation
// Note: Cache is automatically invalidated when timeStats data is updated
github.get("/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const startTime = Date.now();
    // Optional cache invalidation parameter (mainly for debugging)
    // Normally not needed as cache is auto-invalidated on data updates
    const invalidateCache = c.req.query("invalidateCache") === "true";

    const { extendedService } = await resolveOwnerServices(c, user.id);

    // Manual cache invalidation (for debugging purposes)
    if (invalidateCache) {
      await extendedService.invalidateUserCaches(user.id);
      console.log(
        `[GET /api/github/extended] Cache invalidated for user ${user.id}`
      );
    }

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
        },
      },
    });
  } catch (error) {
    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;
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

    const { extendedService } = await resolveOwnerServices(c, user.id);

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
    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;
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
    const privateAccessStatus = await loadPrivateAccessStatus(
      c.env.DB,
      user.id
    );

    const extendedService = createReadOnlyGitHubExtendedService(
      c.env.DB,
      c.env.KV
    );

    const status = await extendedService.checkExtendedDataStatus(user.id);

    return c.json({
      success: true,
      status,
      privateAccessStatus,
    });
  } catch (error) {
    return handleError(c, error, "Failed to check status");
  }
});

// POST /api/github/extended/time-stats - Fetch time statistics data (multi-step, optional)
github.post("/extended/time-stats", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const { extendedService } = await resolveOwnerServices(c, user.id);

    const status = await extendedService.checkExtendedDataStatus(user.id);

    if (!status.coreDataValid) {
      return c.json(
        {
          success: false,
          error: "核心扩展数据是必需的，请先获取核心扩展数据",
          code: "TIME_STATS_CORE_REQUIRED",
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const force = body.force === true;

    const result = await extendedService.startOrContinueTimeStatsFetch(
      user.id,
      { force },
      c.executionCtx.waitUntil.bind(c.executionCtx)
    );

    let aggregateState = result.aggregateState;
    let timeStatsSummary: Awaited<
      ReturnType<typeof extendedService.checkExtendedDataStatus>
    >["timeStatsSummary"];

    if (result.timeStatsFetchStatus === "completed") {
      const refreshed = await extendedService.checkExtendedDataStatus(user.id);
      aggregateState = refreshed.timeStatsSummary?.state ?? aggregateState;
      timeStatsSummary = refreshed.timeStatsSummary;
    }

    const responseData =
      aggregateState !== undefined
        ? { ...result, aggregateState }
        : result;

    const message = buildTimeStatsFetchMessage(
      responseData,
      aggregateState,
      timeStatsSummary
    );

    return c.json({
      success: true,
      message,
      data: responseData,
    });
  } catch (error) {
    const reauth = handleOwnerAccessError(c, error);
    if (reauth) return reauth;
    console.error("Error triggering time stats update:", error);

    if (error instanceof TimeStatsFetchError) {
      const statusCode =
        error.code === "TIME_STATS_CORE_REQUIRED"
          ? HttpStatus.BAD_REQUEST
          : HttpStatus.INTERNAL_SERVER_ERROR;
      return c.json(
        {
          success: false,
          error: error.message,
          code: error.code,
        },
        statusCode
      );
    }

    const isTimeout =
      error instanceof Error && error.message.includes("timeout");
    return c.json(
      {
        success: false,
        error: isTimeout
          ? error.message
          : "Failed to trigger time stats update",
        code: isTimeout ? "TIME_STATS_TIMEOUT" : undefined,
      },
      HttpStatus.INTERNAL_SERVER_ERROR
    );
  }
});

// GET /api/github/user/:username - Get public user data (no auth required)
github.get("/user/:username", optionalAuthMiddleware, async (c) => {
  const { username } = c.req.param();

  try {
    const githubService = createGitHubService(c.env.GITHUB_TOKENS, c.env.KV);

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
