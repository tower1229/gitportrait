/**
 * 序列化工具模块
 * 专门处理 GitHub 扩展数据的序列化和反序列化
 */

import type {
  GitHubExtendedData,
  ExpansionAnalysisResult,
} from '@/types';
import { ProjectType } from '@/types';

/**
 * 优化的 JSON 序列化
 * 减少重复序列化操作，提升性能
 */
export function serializeExtendedData(extendedData: GitHubExtendedData): {
  recentRepositories: string;
  popularRepositories: string;
  commits: string;
  readmes: string;
  techStackFiles: string;
  timeStats: string;
} {
  try {
    return {
      recentRepositories: JSON.stringify(extendedData.recentRepositories),
      popularRepositories: JSON.stringify(extendedData.popularRepositories),
      commits: JSON.stringify(extendedData.commits),
      readmes: JSON.stringify(extendedData.readmes),
      techStackFiles: JSON.stringify(extendedData.techStackFiles),
      timeStats: JSON.stringify(extendedData.timeStats),
    };
  } catch (error) {
    console.error("❌ JSON serialization error:", error);
    // 返回空数组的序列化结果作为降级方案
    return {
      recentRepositories: "[]",
      popularRepositories: "[]",
      commits: "[]",
      readmes: "[]",
      techStackFiles: "[]",
      timeStats: "[]",
    };
  }
}

/**
 * 序列化分析结果
 * 将分析结果转换为数据库存储格式
 */
export function serializeAnalysisResult(
  analysisResult: ExpansionAnalysisResult | null
): {
  projectType: string | null;
  techStack: string | null;
  metadata: string | null;
  version: string;
  analyzedAt: number | null;
} {
  if (!analysisResult) {
    return {
      projectType: null,
      techStack: null,
      metadata: null,
      version: "1.0.0",
      analyzedAt: null,
    };
  }

  try {
    return {
      projectType: JSON.stringify(analysisResult.projectType),
      techStack: JSON.stringify(analysisResult.techStack),
      metadata: JSON.stringify({
        version: "1.0.0",
        analyzedAt: Date.now(),
        processingTime: analysisResult.metadata.processingTime,
        dataQuality: analysisResult.metadata.dataQuality,
      }),
      version: "1.0.0",
      analyzedAt: Date.now(),
    };
  } catch (error) {
    console.error("❌ Analysis result serialization error:", error);
    return {
      projectType: null,
      techStack: null,
      metadata: null,
      version: "1.0.0",
      analyzedAt: null,
    };
  }
}

/**
 * 优化的 JSON 反序列化
 * 使用类型安全的解析，提升性能和稳定性
 */
export function deserializeExtendedData(
  record: any
): GitHubExtendedData | null {
  try {
    const extendedData: GitHubExtendedData = {
      version: record.dataVersion,
      fetchedAt: record.fetchedAt,
      username: "", // 需要从用户表获取
      recentRepositories: safeJsonParse(record.recentRepositoriesData, []),
      popularRepositories: safeJsonParse(record.popularRepositoriesData, []),
      commits: safeJsonParse(record.commitsData, []),
      readmes: safeJsonParse(record.readmeData, []),
      techStackFiles: safeJsonParse(record.techStackFilesData, []),
      timeStats: safeJsonParse(record.timeStatsData, []),
      // 新增分析结果字段反序列化 - 提供默认值以确保类型安全
      projectTypeAnalysis: safeJsonParse(record.projectTypeData, {
        primaryType: "web_application" as ProjectType,
        secondaryTypes: [],
        confidence: 0.5,
        sources: {
          techStackFiles: 0,
          languageStats: 0,
          topics: 0,
          readme: 0,
          description: 0,
        },
      }),
      techStackAnalysis: safeJsonParse(record.techStackData, {
        primaryStack: [],
        supportingTools: [],
        confidence: 0.5,
        sources: {
          techStackFiles: 0,
          readme: 0,
        },
      }),
      analysisMetadata: safeJsonParse(record.analysisMetadata, {
        version: "1.0.0",
        analyzedAt: Date.now(),
        processingTime: 0,
        dataQuality: 0.5,
      }),
    };

    return extendedData;
  } catch (error) {
    console.error("❌ JSON deserialization error:", error);
    return null;
  }
}

/**
 * 将分析结果合并到扩展数据中
 * 用于缓存更新
 */
export function enrichExtendedDataWithAnalysis(
  extendedData: GitHubExtendedData,
  analysisResult: ExpansionAnalysisResult | null
): GitHubExtendedData {
  if (!analysisResult) {
    return extendedData;
  }

  return {
    ...extendedData,
    projectTypeAnalysis: analysisResult.projectType,
    techStackAnalysis: analysisResult.techStack,
    analysisMetadata: {
      version: "1.0.0",
      analyzedAt: Date.now(),
      processingTime: analysisResult.metadata.processingTime,
      dataQuality: analysisResult.metadata.dataQuality,
    },
  };
}

/**
 * 安全的 JSON 解析
 * 提供降级方案，避免解析错误导致系统崩溃
 */
function safeJsonParse<T>(jsonString: string | null, fallback: T): T {
  if (!jsonString) return fallback;

  try {
    const parsed = JSON.parse(jsonString);
    // 对于分析结果，允许对象类型
    if (fallback === undefined) {
      return parsed as T;
    }
    return Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch (error) {
    console.warn("⚠️ JSON parse error, using fallback:", error);
    return fallback;
  }
}
