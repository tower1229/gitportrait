/**
 * Analysis Computation Service
 *
 * 分析计算服务核心，实现 project_type 和 tech_stack_list 的运行时计算
 */

import type {
  RuleEngineResult,
  ArchitectureSignal,
} from "@/shared/types/core/github";
import { DataVersionService } from "../../data-version-service";
import { RepositoryArchitectureService } from "./repository-analysis-service";
import { AnalysisCacheService } from "./analysis-cache-service";
import { loadSignalProjectTypeMap, loadSignalAliasMap } from "./config-loader";
import { loadRulesConfig } from "./rule-loader";
import type { ProjectType } from "@/shared/types/core/github";

/**
 * 项目类型计算结果
 */
export interface ProjectTypeResult {
  project_type: string[];
  status: "success" | "insufficient_signals" | "fallback";
}

/**
 * 分析计算服务
 */
export class AnalysisComputationService {
  private cacheService: AnalysisCacheService;
  private repositoryService: RepositoryArchitectureService;
  private dataVersionService: DataVersionService;

  constructor(
    cacheService: AnalysisCacheService,
    repositoryService: RepositoryArchitectureService,
    dataVersionService: DataVersionService
  ) {
    this.cacheService = cacheService;
    this.repositoryService = repositoryService;
    this.dataVersionService = dataVersionService;
  }

  /**
   * 获取项目类型（运行时计算，不缓存）
   */
  async getProjectType(
    userId: string,
    repositoryResults: Map<string, RuleEngineResult>
  ): Promise<ProjectTypeResult> {
    // 信号聚合
    const signalMap = new Map<string, { count: number; totalScore: number }>();

    for (const result of repositoryResults.values()) {
      // 去重策略：同一仓库中同一 signal 只计一次
      const seenSignals = new Set<string>();
      for (const signal of result.signals) {
        if (!seenSignals.has(signal.name)) {
          seenSignals.add(signal.name);
          const existing = signalMap.get(signal.name) || {
            count: 0,
            totalScore: 0,
          };
          signalMap.set(signal.name, {
            count: existing.count + 1,
            totalScore: existing.totalScore + signal.score,
          });
        }
      }
    }

    if (signalMap.size === 0) {
      return {
        project_type: [],
        status: "insufficient_signals",
      };
    }

    // 加载映射规则配置
    const mappingConfig = loadSignalProjectTypeMap();

    // 权重计算
    const projectTypeWeights = new Map<string, number>();

    for (const [signalName, stats] of signalMap.entries()) {
      const mapping = mappingConfig[signalName];
      if (!mapping) {
        continue;
      }

      const avgScore = stats.totalScore / stats.count;
      const weight = avgScore * stats.count * mapping.weightMultiplier;

      for (const projectType of mapping.types) {
        const existing = projectTypeWeights.get(projectType) || 0;
        projectTypeWeights.set(projectType, existing + weight);
      }
    }

    if (projectTypeWeights.size === 0) {
      return {
        project_type: [],
        status: "fallback",
      };
    }

    // 排序输出 Top 2
    const sorted = Array.from(projectTypeWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([type]) => type);

    return {
      project_type: sorted,
      status: "success",
    };
  }

  /**
   * 获取技术栈列表（运行时计算 + KV 缓存）
   */
  async getTechStack(
    userId: string,
    repositoryResults: Map<string, RuleEngineResult>
  ): Promise<string[]> {
    // 获取当前数据版本
    const extendedDataVersion =
      await this.dataVersionService.getCurrentVersionLabel(userId);
    if (!extendedDataVersion) {
      // 如果没有版本信息，直接计算（不缓存）
      return this.computeTechStack(repositoryResults);
    }

    const analysisVersion = "2.0.0"; // 分析版本：2.0.0 表示移除 LLM 调用，直接使用信号聚合
    const taxonomyVersion = loadRulesConfig().taxonomyVersion; // 从规则配置获取分类版本

    // 检查缓存
    const cached = await this.cacheService.get(
      userId,
      extendedDataVersion,
      analysisVersion,
      taxonomyVersion
    );

    if (cached) {
      return cached;
    }

    // 缓存未命中，计算技术栈
    const techStack = await this.computeTechStack(repositoryResults);

    // 写入缓存
    await this.cacheService.set(
      userId,
      extendedDataVersion,
      analysisVersion,
      taxonomyVersion,
      techStack
    );

    return techStack;
  }

  /**
   * 计算技术栈（内部方法）
   */
  private async computeTechStack(
    repositoryResults: Map<string, RuleEngineResult>
  ): Promise<string[]> {
    // 加载别名映射
    const aliasMap = loadSignalAliasMap();

    // 信号聚合（去重策略：同一仓库中同一 signal 只计一次）
    // 先应用别名映射，然后对映射后的名称进行聚合
    const mappedSignalMap = new Map<string, { count: number; totalScore: number }>();

    for (const result of repositoryResults.values()) {
      const seenSignals = new Set<string>();
      for (const signal of result.signals) {
        if (!seenSignals.has(signal.name)) {
          seenSignals.add(signal.name);
          // 应用别名映射
          const normalized = signal.name.toLowerCase();
          const mappedName = aliasMap[normalized] || signal.name;

          const existing = mappedSignalMap.get(mappedName) || {
            count: 0,
            totalScore: 0,
          };
          mappedSignalMap.set(mappedName, {
            count: existing.count + 1,
            totalScore: existing.totalScore + signal.score,
          });
        }
      }
    }

    if (mappedSignalMap.size === 0) {
      return [];
    }

    // 信号统计和排序（Top 5）
    const sortedSignals = Array.from(mappedSignalMap.entries())
      .map(([name, stats]) => ({
        name,
        avgScore: stats.totalScore / stats.count,
        count: stats.count,
        weight: (stats.totalScore / stats.count) * stats.count,
      }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5);

    // 返回映射后的技术栈名称（已经映射过了，直接返回）
    return sortedSignals.map((signal) => signal.name);
  }

}
