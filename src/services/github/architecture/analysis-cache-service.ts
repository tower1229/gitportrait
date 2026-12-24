/**
 * Analysis Cache Service
 *
 * 分析结果缓存服务，基于 CacheManager 实现，支持版本检查和过期时间检查
 */

import type { AnyKVNamespace } from "../../cloudflare/kv-service";
import { CacheManager, createCacheManager } from "../../cloudflare/kv-cache-manager";
import { ANALYSIS_CACHE_CONFIG } from "@/shared/constants/analysis-cache";

/**
 * 缓存数据结构
 */
export interface AnalysisCacheData {
  /** 技术栈列表（只缓存 tech_stack_list） */
  techStackList: string[];
  /** 数据版本 */
  extendedDataVersion: string;
  /** 分析版本 */
  analysisVersion: string;
  /** 分类版本 */
  taxonomyVersion?: string;
  /** 过期时间戳 */
  expiresAt: number;
}

/**
 * 分析结果缓存服务
 */
export class AnalysisCacheService {
  private cacheManager: CacheManager;

  constructor(kvBinding?: AnyKVNamespace) {
    this.cacheManager = createCacheManager(kvBinding, ANALYSIS_CACHE_CONFIG.KEY_PREFIX);
  }

  /**
   * 生成缓存键
   * 格式: analysis_result:{userId}:{extendedDataVersion}
   * 注意: CacheManager 会自动添加 KEY_PREFIX，所以这里只需要返回 userId:version
   */
  private generateCacheKey(userId: string, extendedDataVersion: string): string {
    return `${userId}:${extendedDataVersion}`;
  }

  /**
   * 获取缓存（包含版本检查）
   * @param userId 用户ID
   * @param extendedDataVersion 扩展数据版本
   * @param analysisVersion 分析版本
   * @param taxonomyVersion 分类版本
   * @returns 缓存的技术栈列表，如果版本不匹配或过期则返回 null
   */
  async get(
    userId: string,
    extendedDataVersion: string,
    analysisVersion: string,
    taxonomyVersion: string
  ): Promise<string[] | null> {
    try {
      const cacheKey = this.generateCacheKey(userId, extendedDataVersion);
      const cached = await this.cacheManager.get<AnalysisCacheData>(cacheKey);

      if (!cached) {
        return null;
      }

      // 检查版本一致性
      if (
        cached.extendedDataVersion !== extendedDataVersion ||
        cached.analysisVersion !== analysisVersion
      ) {
        // 版本不匹配，删除缓存
        await this.invalidate(userId, extendedDataVersion);
        return null;
      }

      // 检查 taxonomyVersion 版本一致性
      if (cached.taxonomyVersion !== taxonomyVersion) {
        // taxonomyVersion 不匹配，删除缓存
        await this.invalidate(userId, extendedDataVersion);
        return null;
      }

      // 检查过期时间
      if (cached.expiresAt && Date.now() > cached.expiresAt) {
        // 已过期，删除缓存
        await this.invalidate(userId, extendedDataVersion);
        return null;
      }

      return cached.techStackList;
    } catch (error) {
      console.error("Analysis cache get error:", error);
      return null;
    }
  }

  /**
   * 设置缓存（只缓存 tech_stack_list）
   * @param userId 用户ID
   * @param extendedDataVersion 扩展数据版本
   * @param analysisVersion 分析版本
   * @param taxonomyVersion 分类版本
   * @param techStackList 技术栈列表
   */
  async set(
    userId: string,
    extendedDataVersion: string,
    analysisVersion: string,
    taxonomyVersion: string,
    techStackList: string[]
  ): Promise<void> {
    try {
      const cacheKey = this.generateCacheKey(userId, extendedDataVersion);
      const expiresAt = Date.now() + ANALYSIS_CACHE_CONFIG.TTL_SECONDS * 1000;

      const cacheData: AnalysisCacheData = {
        techStackList,
        extendedDataVersion,
        analysisVersion,
        taxonomyVersion,
        expiresAt,
      };

      await this.cacheManager.set(cacheKey, cacheData, {
        expirationTtl: ANALYSIS_CACHE_CONFIG.TTL_SECONDS,
      });
    } catch (error) {
      console.error("Analysis cache set error:", error);
    }
  }

  /**
   * 使缓存失效
   * @param userId 用户ID
   * @param extendedDataVersion 扩展数据版本（可选，如果不提供则删除所有该用户的缓存）
   */
  async invalidate(userId: string, extendedDataVersion?: string): Promise<void> {
    try {
      if (extendedDataVersion) {
        const cacheKey = this.generateCacheKey(userId, extendedDataVersion);
        await this.cacheManager.delete(cacheKey);
      } else {
        // 删除所有该用户的缓存（通过前缀匹配）
        // 注意：CacheManager 可能不支持批量删除，这里先实现单个删除
        // 如果需要批量删除，需要扩展 CacheManager
        console.warn("Bulk cache invalidation not implemented, skipping");
      }
    } catch (error) {
      console.error("Analysis cache invalidation error:", error);
    }
  }
}

