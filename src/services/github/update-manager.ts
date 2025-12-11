/**
 * 更新机制管理模块
 * 专门负责 GitHub 扩展数据的获取和更新逻辑
 */

import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { fetchExtendedGitHubData } from "@/lib/github/extended-fetch";
import { AnalysisManager } from "./analysis-manager";
import { saveExtendedData } from "./storage-manager";
import { updateCacheAsync } from "./cache-manager";
import { markAsFailed } from "./status-manager";
import type { ExtendedRequestInit } from "@/types/services/requests";

/**
 * 后台更新扩展数据
 */
export async function updateExtendedDataInBackground(
  userId: string,
  analysisManager: AnalysisManager
): Promise<void> {
  try {
    console.log(
      `🚀 [BackgroundUpdate] Starting extended data fetch for user ${userId}`
    );

    // 步骤1: 获取用户信息
    console.log(
      `👤 [BackgroundUpdate] Step 1: Fetching user info for ${userId}`
    );
    const db = await getDb();

    // 添加详细的调试信息
    console.log(`🔍 [BackgroundUpdate] Database instance type:`, typeof db);
    console.log(
      `🔍 [BackgroundUpdate] Database query method available:`,
      !!db.query
    );
    console.log(`🔍 [BackgroundUpdate] Environment:`, process.env.NODE_ENV);
    console.log(`🔍 [BackgroundUpdate] Runtime:`, process.env.NEXT_RUNTIME);

    // 检查数据库连接详情
    if ("$client" in db) {
      console.log(
        `🔍 [BackgroundUpdate] Database client type:`,
        typeof db.$client
      );
      console.log(
        `🔍 [BackgroundUpdate] Database client constructor:`,
        db.$client.constructor.name
      );

      // 如果是SQLite，检查文件路径
      if (db.$client.constructor.name === "Database") {
        try {
          const dbPath = (db.$client as any).name;
          console.log(`🔍 [BackgroundUpdate] SQLite database path:`, dbPath);
        } catch (e) {
          console.log(`🔍 [BackgroundUpdate] Could not get SQLite path:`, e);
        }
      }
    }

    // 尝试查询用户
    let user;
    try {
      user = await db.query.users.findFirst({
        where: eq(users.id, userId),
      });
      console.log(`🔍 [BackgroundUpdate] User query result:`, user);
    } catch (queryError) {
      console.error(`❌ [BackgroundUpdate] Database query failed:`, queryError);
      throw new Error(
        `Database query failed: ${
          queryError instanceof Error ? queryError.message : String(queryError)
        }`
      );
    }

    if (!user) {
      console.error(
        `❌ [BackgroundUpdate] User not found in database: ${userId}`
      );
      console.error(`🔍 [BackgroundUpdate] Database type:`, typeof db);
      console.error(
        `🔍 [BackgroundUpdate] Database client type:`,
        typeof db.$client
      );

      // 提供更详细的错误信息
      throw new Error(
        `User not found: ${userId} - Please ensure the user exists in the database`
      );
    }

    console.log(
      `👤 [BackgroundUpdate] Found user: ${user.username} (${userId})`
    );

    // 步骤2: 验证 GitHub Token
    console.log(`🔑 [BackgroundUpdate] Step 2: Validating GitHub token`);
    const testToken = await validateGitHubToken();

    console.log(
      `🔑 [BackgroundUpdate] GitHub token validated: ${testToken.substring(
        0,
        8
      )}...`
    );

    // 步骤3: 获取仓库列表
    console.log(
      `📦 [BackgroundUpdate] Step 3: Fetching repositories for ${user.username}`
    );
    const repos = await fetchUserRepositories();

    console.log(
      `📦 [BackgroundUpdate] Found ${repos.length} repositories for ${user.username}`
    );

    // 步骤4: 获取扩展数据
    console.log(
      `🔧 [BackgroundUpdate] Step 4: Fetching extended data for ${user.username}`
    );
    const extendedData = await fetchExtendedGitHubData(user.username, repos);

    console.log(`🔧 [BackgroundUpdate] Extended data fetched successfully:`, {
      recentRepositories: extendedData.recentRepositories.length,
      popularRepositories: extendedData.popularRepositories.length,
      commits: extendedData.commits.length,
      readmes: extendedData.readmes.length,
      techStackFiles: extendedData.techStackFiles.length,
      timeStats: extendedData.timeStats.length,
    });

    // 步骤5: 执行分析（如果启用）
    console.log(`🔍 [BackgroundUpdate] Step 5: Running analysis for ${userId}`);
    const analysisResult = await analysisManager.runAnalysis(extendedData);

    // 步骤6: 保存到数据库
    console.log(
      `💾 [BackgroundUpdate] Step 6: Saving extended data to database for ${userId}`
    );
    await saveExtendedData(userId, extendedData, analysisResult);

    // 步骤7: 异步更新缓存
    updateCacheAsync(userId, extendedData, analysisResult);

    console.log(
      `✅ [BackgroundUpdate] Extended data fetch completed successfully for user ${userId}`
    );
  } catch (error) {
    console.error(`❌ [BackgroundUpdate] Failed for user ${userId}:`, error);
    console.error(`❌ [BackgroundUpdate] Error details:`, {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : "No stack trace",
      userId,
    });

    // 标记为失败状态
    await markAsFailed(
      userId,
      error instanceof Error ? error.message : "Unknown error"
    );

    // 重新抛出错误
    throw error;
  }
}

/**
 * 验证 GitHub Token
 */
async function validateGitHubToken(): Promise<string> {
  try {
    const tokenManagerModule = await import("@/lib/github/token-manager");
    const tokenManager = tokenManagerModule.getTokenManager();
    const testToken = tokenManager.getBestAvailableToken();

    if (!testToken) {
      throw new Error("No GitHub token available");
    }

    return testToken;
  } catch (tokenError) {
    console.error(`❌ [BackgroundUpdate] Token validation failed:`, tokenError);
    throw new Error(
      `Token manager failed: ${
        tokenError instanceof Error ? tokenError.message : String(tokenError)
      }`
    );
  }
}

/**
 * 获取用户仓库列表
 */
async function fetchUserRepositories(): Promise<any[]> {
  const extendedFetchModule = await import("@/lib/github/extended-fetch");
  const reposUrl = `https://api.github.com/user/repos?affiliation=owner,organization_member&sort=pushed&per_page=50`;

  console.log(`📡 [BackgroundUpdate] Making API request to: ${reposUrl}`);
  const requestOptions: ExtendedRequestInit = {
    next: { revalidate: 3600 },
  };
  const reposResponse = await extendedFetchModule.fetchWithAuth(
    reposUrl,
    requestOptions
  );

  console.log(
    `📡 [BackgroundUpdate] API response status: ${reposResponse.status}`
  );

  if (!reposResponse.ok) {
    const errorText = await reposResponse.text();
    console.error(`❌ [BackgroundUpdate] GitHub API error:`, {
      status: reposResponse.status,
      statusText: reposResponse.statusText,
      body: errorText,
      url: reposUrl,
    });
    throw new Error(
      `Failed to fetch repositories: ${reposResponse.status} - ${errorText}`
    );
  }

  return (await reposResponse.json()) as any[];
}
