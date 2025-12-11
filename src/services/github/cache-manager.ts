/**
 * 缓存管理模块
 * 专门负责 GitHub 扩展数据的 KV 缓存操作
 */

import { cacheManager } from "@/lib/cloudflare/kv-cache-manager";
import { enrichExtendedDataWithAnalysis } from "./serialization-utils";
import type {
  GitHubExtendedData,
  ExpansionAnalysisResult,
} from '@/types';
import { KV_CACHE_CONFIG } from "@/constants/github-extended-cache";

/**
 * 从 KV 缓存获取扩展数据
 */
export async function getFromCache(
  userId: string
): Promise<GitHubExtendedData | null> {
  try {
    const cacheKey = `${KV_CACHE_CONFIG.KEY_PREFIX}:${userId}`;
    const startTime = Date.now();
    const cachedData = await cacheManager.get<GitHubExtendedData>(cacheKey);
    const responseTime = Date.now() - startTime;

    if (cachedData) {
      console.log(
        `🎯 [ExtendedData] KV缓存命中 for ${userId} (${responseTime}ms)`
      );
      return cachedData;
    }

    return null;
  } catch (error) {
    console.warn(`⚠️ [ExtendedData] KV缓存读取失败 for ${userId}:`, error);
    return null;
  }
}

/**
 * 将扩展数据写入 KV 缓存
 */
export async function setToCache(
  userId: string,
  extendedData: GitHubExtendedData
): Promise<void> {
  try {
    const cacheKey = `${KV_CACHE_CONFIG.KEY_PREFIX}:${userId}`;

    await cacheManager.set(cacheKey, extendedData, {
      expirationTtl: KV_CACHE_CONFIG.TTL_SECONDS,
    });

    console.log(`🎯 [Extended Data] KV缓存更新成功 for ${userId}`);
  } catch (error) {
    console.warn(`⚠️ [Extended Data] KV缓存写入失败 for ${userId}:`, error);
    // 缓存失败不影响主流程，静默处理
  }
}

/**
 * 异步更新缓存
 * 不阻塞主流程，提升响应速度
 */
export function updateCacheAsync(
  userId: string,
  extendedData: GitHubExtendedData,
  analysisResult?: ExpansionAnalysisResult | null
): void {
  // 将分析结果合并到扩展数据中
  const enrichedExtendedData = enrichExtendedDataWithAnalysis(
    extendedData,
    analysisResult || null
  );

  // 异步执行，不等待结果
  setToCache(userId, enrichedExtendedData)
    .then(() => {
      console.log(`🎯 [Extended Data] 异步KV缓存更新成功 for ${userId}`);
    })
    .catch((error) => {
      console.warn(
        `⚠️ [Extended Data] 异步KV缓存更新失败 for ${userId}:`,
        error
      );
    });
}

/**
 * 删除用户的缓存数据
 */
export async function deleteFromCache(userId: string): Promise<void> {
  try {
    const cacheKey = `${KV_CACHE_CONFIG.KEY_PREFIX}:${userId}`;

    await cacheManager.delete(cacheKey);

    console.log(`🗑️ [Extended Data] KV缓存删除成功 for ${userId}`);
  } catch (error) {
    console.warn(`⚠️ [Extended Data] KV缓存删除失败 for ${userId}:`, error);
  }
}
