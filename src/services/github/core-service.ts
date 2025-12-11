/**
 * GitHub 扩展数据服务核心类
 * V5 重构 - 模块化设计，职责清晰分离
 *
 * 设计原则：
 * - 数据分离：扩展数据独立存储，不影响常规GitHub数据
 * - 静默更新：后台自动检查和更新，对用户透明
 * - 按需获取：仅在AI功能需要时才获取扩展数据
 * - 性能优先：不影响现有API响应速度
 */

import { AnalysisManager } from "./analysis-manager";
import {
  checkExtendedDataStatus,
  markAsUpdating,
  waitForUpdateCompletion,
} from "./status-manager";
import { getFromCache, updateCacheAsync } from "./cache-manager";
import { getExtendedDataFromDb } from "./storage-manager";
import { updateExtendedDataInBackground } from "./update-manager";

import type {
  GitHubExtendedData,
  ExtendedDataStatusInfo,
} from '@/types';

/**
 * GitHub扩展数据服务
 * 负责扩展数据的存储、检查、更新和获取
 */
export class GitHubExtendedService {
  private analysisManager: AnalysisManager;

  private constructor() {
    this.analysisManager = new AnalysisManager();
  }

  // 单例实例
  private static instance: GitHubExtendedService;
  public static getInstance(): GitHubExtendedService {
    if (!GitHubExtendedService.instance) {
      GitHubExtendedService.instance = new GitHubExtendedService();
    }
    return GitHubExtendedService.instance;
  }

  // ==================== 数据状态检查 ====================

  /**
   * 检查用户扩展数据状态
   */
  async checkExtendedDataStatus(
    userId: string
  ): Promise<ExtendedDataStatusInfo> {
    return checkExtendedDataStatus(userId);
  }

  // ==================== 静默更新机制 ====================

  /**
   * 静默检查并更新扩展数据（在常规数据获取时调用）
   * 这个方法不会阻塞主流程，在后台异步执行
   */
  async silentCheckAndUpdate(userId: string): Promise<void> {
    try {
      console.log(`🔍 [SilentUpdate] Starting for user ${userId}`);

      // 步骤1: 检查数据状态
      console.log(
        `🔍 [SilentUpdate] Step 1: Checking data status for ${userId}`
      );
      const status = await checkExtendedDataStatus(userId);
      console.log(`📊 [SilentUpdate] Status check result for ${userId}:`, {
        exists: status.exists,
        expired: status.expired,
        needsUpdate: status.needsUpdate,
        updateStatus: status.updateStatus,
      });

      if (!status.needsUpdate) {
        console.log(`✅ [SilentUpdate] No update needed for user ${userId}`);
        return;
      }

      console.log(
        `🔄 [SilentUpdate] Update needed for user ${userId}, starting background update`
      );

      // 步骤2: 执行后台更新
      try {
        console.log(
          `🚀 [SilentUpdate] Step 2: Starting background update for ${userId}`
        );
        await updateExtendedDataInBackground(userId, this.analysisManager);
        console.log(
          `✅ [SilentUpdate] Background update completed successfully for ${userId}`
        );
      } catch (error) {
        console.error(
          `❌ [SilentUpdate] Background update failed for ${userId}:`,
          error
        );
        console.error(`❌ [SilentUpdate] Error details:`, {
          message: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : "No stack trace",
          userId,
        });

        // 重新抛出错误，让调用者知道更新失败
        throw error;
      }
    } catch (error) {
      console.error(
        `❌ [SilentUpdate] Fatal error during silent check for ${userId}:`,
        error
      );
      console.error(`❌ [SilentUpdate] Fatal error details:`, {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : "No stack trace",
        userId,
      });

      // 重新抛出错误
      throw error;
    }
  }

  /**
   * 强制更新扩展数据（用于设置页面的手动刷新）
   * 无论数据是否过期都会强制重新获取最新数据
   */
  async forceUpdateExtendedData(userId: string): Promise<void> {
    try {
      console.log(`🔄 [ForceUpdate] Starting forced update for user ${userId}`);

      // 直接执行后台更新，不检查数据状态
      console.log(
        `🚀 [ForceUpdate] Executing forced background update for ${userId}`
      );
      await updateExtendedDataInBackground(userId, this.analysisManager);

      console.log(
        `✅ [ForceUpdate] Forced update completed successfully for ${userId}`
      );
    } catch (error) {
      console.error(
        `❌ [ForceUpdate] Forced update failed for ${userId}:`,
        error
      );
      console.error(`❌ [ForceUpdate] Error details:`, {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : "No stack trace",
        userId,
      });

      // 重新抛出错误
      throw error;
    }
  }

  // ==================== 数据获取 ====================

  /**
   * 获取用户的扩展数据（用于AI功能）
   * 支持等待数据获取完成，避免在数据获取中返回错误
   */
  async getExtendedData(userId: string): Promise<GitHubExtendedData | null> {
    try {
      console.log(`🔍 [ExtendedData] Getting data for user ${userId}`);

      // 第一步：检查当前数据状态
      const status = await checkExtendedDataStatus(userId);
      console.log(`📊 [ExtendedData] Current status for ${userId}:`, status);

      // 如果数据存在且有效，直接返回
      if (status.exists && !status.expired && !status.needsUpdate) {
        console.log(
          `✅ [ExtendedData] Valid data exists for ${userId}, returning directly`
        );
        return await this.getExtendedDataFromCacheOrDb(userId);
      }

      // 如果数据正在更新中，等待完成
      if (status.updateStatus === "updating") {
        console.log(
          `⏳ [ExtendedData] Data is updating for ${userId}, waiting for completion`
        );
        const completedStatus = await waitForUpdateCompletion(userId);
        if (completedStatus) {
          return await this.getExtendedDataFromCacheOrDb(userId);
        }
        return null;
      }

      // 如果数据不存在或过期，触发获取并等待完成
      console.log(
        `🚀 [ExtendedData] Need to fetch data for ${userId}, starting update`
      );

      // 先设置状态为 updating，避免并发请求
      await markAsUpdating(userId);

      try {
        // 执行数据获取
        await updateExtendedDataInBackground(userId, this.analysisManager);

        // 获取完成后返回数据
        console.log(
          `✅ [ExtendedData] Update completed for ${userId}, returning data`
        );
        return await this.getExtendedDataFromCacheOrDb(userId);
      } catch (error) {
        console.error(`❌ [ExtendedData] Update failed for ${userId}:`, error);
        throw error;
      }
    } catch (error) {
      console.error(
        `❌ [ExtendedData] Error getting data for ${userId}:`,
        error
      );
      return null;
    }
  }

  // ==================== 内部辅助方法 ====================

  /**
   * 从缓存或数据库获取扩展数据
   */
  private async getExtendedDataFromCacheOrDb(
    userId: string
  ): Promise<GitHubExtendedData | null> {
    // 第一层：尝试从KV缓存获取
    const cachedData = await getFromCache(userId);
    if (cachedData) {
      return cachedData;
    }

    // 第二层：从数据库查询
    const dbData = await getExtendedDataFromDb(userId);
    if (dbData) {
      // 异步写入KV缓存，不阻塞返回
      updateCacheAsync(userId, dbData);
    }

    return dbData;
  }
}

// ==================== 导出单例实例 ====================

export const githubExtendedService = GitHubExtendedService.getInstance();
