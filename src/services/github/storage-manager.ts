/**
 * 存储管理模块
 * 专门负责 GitHub 扩展数据的数据库存储操作
 */

import { getDb } from "@/lib/db";
import { githubExtendedDatas } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { calculateExpirationTimestamp } from "@/constants/github-extended-cache";
import {
  serializeExtendedData,
  serializeAnalysisResult,
  deserializeExtendedData,
} from "./serialization-utils";
import type {
  GitHubExtendedData,
  ExpansionAnalysisResult,
} from '@/types';

/**
 * 保存扩展数据到数据库
 * 优化：实现高效的 UPSERT 操作和 JSON 序列化优化
 */
export async function saveExtendedData(
  userId: string,
  extendedData: GitHubExtendedData,
  analysisResult?: ExpansionAnalysisResult | null
): Promise<void> {
  try {
    const db = await getDb();
    const now = Date.now();
    const expiresAt = calculateExpirationTimestamp(now);

    // 优化：预先序列化 JSON 数据，避免重复序列化
    const serializedData = serializeExtendedData(extendedData);
    const serializedAnalysis = serializeAnalysisResult(analysisResult || null);

    const dataToSave = {
      userId,
      recentRepositoriesData: serializedData.recentRepositories,
      popularRepositoriesData: serializedData.popularRepositories,
      commitsData: serializedData.commits,
      readmeData: serializedData.readmes,
      techStackFilesData: serializedData.techStackFiles,
      timeStatsData: serializedData.timeStats,
      // 新增分析结果字段
      projectTypeData: serializedAnalysis.projectType,
      techStackData: serializedAnalysis.techStack,
      analysisMetadata: serializedAnalysis.metadata,
      dataVersion: extendedData.version,
      fetchedAt: now,
      expiresAt,
      updateStatus: "completed" as const,
      errorMessage: null,
      // 新增分析状态字段
      analysisVersion: serializedAnalysis.version,
      lastAnalyzedAt: serializedAnalysis.analyzedAt,
      repositoriesCount:
        extendedData.recentRepositories.length +
        extendedData.popularRepositories.length,
      commitsCount: extendedData.commits.length,
      readmesCount: extendedData.readmes.length,
      techStackFilesCount: extendedData.techStackFiles.length,
      timeStatsCount: extendedData.timeStats.length,
      updatedAt: now,
    };

    // 优化：使用 SQLite 的 INSERT OR REPLACE 语法实现真正的 UPSERT
    await db
      .insert(githubExtendedDatas)
      .values(dataToSave)
      .onConflictDoUpdate({
        target: githubExtendedDatas.userId,
        set: {
          recentRepositoriesData: serializedData.recentRepositories,
          popularRepositoriesData: serializedData.popularRepositories,
          commitsData: serializedData.commits,
          readmeData: serializedData.readmes,
          techStackFilesData: serializedData.techStackFiles,
          timeStatsData: serializedData.timeStats,
          // 新增分析结果字段更新
          projectTypeData: serializedAnalysis.projectType,
          techStackData: serializedAnalysis.techStack,
          analysisMetadata: serializedAnalysis.metadata,
          dataVersion: extendedData.version,
          fetchedAt: now,
          expiresAt,
          updateStatus: "completed",
          errorMessage: null,
          // 新增分析状态字段更新
          analysisVersion: serializedAnalysis.version,
          lastAnalyzedAt: serializedAnalysis.analyzedAt,
          repositoriesCount:
            extendedData.recentRepositories.length +
            extendedData.popularRepositories.length,
          commitsCount: extendedData.commits.length,
          readmesCount: extendedData.readmes.length,
          techStackFilesCount: extendedData.techStackFiles.length,
          timeStatsCount: extendedData.timeStats.length,
          updatedAt: now,
        },
      });

    console.log(`✅ [Extended Data] 数据保存成功 for ${userId}`);
  } catch (error) {
    console.error(`❌ [Extended Data] Save failed for user ${userId}:`, error);
    throw error;
  }
}

/**
 * 从数据库获取扩展数据
 * 优化：添加过期检查，提升查询性能
 */
export async function getExtendedDataFromDb(
  userId: string
): Promise<GitHubExtendedData | null> {
  try {
    const db = await getDb();
    const record = await db
      .select()
      .from(githubExtendedDatas)
      .where(eq(githubExtendedDatas.userId, userId))
      .get();

    if (!record || record.updateStatus !== "completed") {
      return null;
    }

    // 检查是否过期
    if (Date.now() > record.expiresAt) {
      return null;
    }

    // 优化：使用优化的 JSON 反序列化方法
    const extendedData = deserializeExtendedData(record);
    if (!extendedData) {
      return null;
    }

    console.log(`💾 [ExtendedData] 数据库查询成功 for ${userId}`);
    return extendedData;
  } catch (error) {
    console.error(`❌ [ExtendedData] 获取数据失败 for ${userId}:`, error);
    return null;
  }
}
