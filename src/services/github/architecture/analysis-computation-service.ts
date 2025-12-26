/**
 * Analysis Computation Service
 *
 * 分析计算服务核心，实现 project_type 和 tech_stack_list 的运行时计算
 */

import type {
  RuleEngineResult,
  ArchitectureSignal,
} from "@shared/types/core/github";
import type { ILLMClient } from "../../llm-clients/clients/types";
import { DataVersionService } from "../../data-version-service";
import { RepositoryArchitectureService } from "./repository-analysis-service";
import { AnalysisCacheService } from "./analysis-cache-service";
import { loadSignalProjectTypeMap, loadSignalAliasMap } from "./config-loader";
import type { ProjectType } from "@shared/types/core/github";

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
  private llmClient: ILLMClient;
  private dataVersionService: DataVersionService;

  constructor(
    cacheService: AnalysisCacheService,
    repositoryService: RepositoryArchitectureService,
    llmClient: ILLMClient,
    dataVersionService: DataVersionService
  ) {
    this.cacheService = cacheService;
    this.repositoryService = repositoryService;
    this.llmClient = llmClient;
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

    const analysisVersion = "1.0.0"; // 分析版本，可以从配置中读取

    // 检查缓存
    const cached = await this.cacheService.get(
      userId,
      extendedDataVersion,
      analysisVersion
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
    // 信号聚合（去重策略：同一仓库中同一 signal 只计一次）
    const signalMap = new Map<string, { count: number; totalScore: number }>();

    for (const result of repositoryResults.values()) {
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

    // 信号统计和排序（Top 10）
    const sortedSignals = Array.from(signalMap.entries())
      .map(([name, stats]) => ({
        name,
        avgScore: stats.totalScore / stats.count,
        count: stats.count,
        weight: (stats.totalScore / stats.count) * stats.count,
      }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 10);

    if (sortedSignals.length === 0) {
      return [];
    }

    // LLM 调用转换（传入权重信息）
    const signalNames = sortedSignals.map((s) => s.name);
    const llmResponse = await this.callLLMForTechStack(
      signalNames,
      sortedSignals
    );

    // Post-process 校验与映射
    const techStack = this.postProcessTechStack(llmResponse, signalNames);

    return techStack;
  }

  /**
   * 调用 LLM 转换技术栈
   */
  private async callLLMForTechStack(
    signalNames: string[],
    signalStats?: Array<{
      name: string;
      count: number;
      avgScore: number;
      weight: number;
    }>
  ): Promise<string> {
    try {
      // 构建带权重信息的信号列表
      let signalsInfo = signalNames.join(", ");
      if (signalStats && signalStats.length > 0) {
        signalsInfo = signalStats
          .slice(0, 10)
          .map((s) => `${s.name} (出现${s.count}次)`)
          .join(", ");
      }

      const prompt = `从以下技术栈信号中，筛选出开发者最核心、最有代表性的技术栈（5-8个）。
信号按重要性排序，优先选择前面的技术。

约束条件：
- ✅ 必须从以下信号列表中选择，不允许创造未出现的技术
- ✅ 必须返回技术名称的原始拼写（如 "TypeScript" 而非 "TS"）
- ✅ 优先选择出现次数多、权重高的技术
- ❌ 不允许返回抽象词（如 "Frontend"、"Backend"）
- ❌ 不允许返回工具链概念（如 "CI/CD"、"DevOps"）

技术栈信号（按重要性排序）：
${signalsInfo}

以 JSON 数组格式输出，例如：["React", "TypeScript", "Node.js", "Vue", "Tailwind CSS"]
只输出 JSON 数组，不要其他内容。`;

      const response = await this.llmClient.chat({
        messages: [{ role: "user", content: prompt }],
        model: "openai/gpt-4o-mini",
        temperature: 0.3,
        max_tokens: 500,
      });

      return response.choices[0]?.message?.content || "[]";
    } catch (error) {
      console.error("LLM call failed for tech stack:", error);
      return "[]";
    }
  }

  /**
   * Post-process 校验与映射
   */
  private postProcessTechStack(
    llmResponse: string,
    originalSignals: string[]
  ): string[] {
    try {
      // 尝试解析 JSON
      const cleaned = llmResponse.trim();
      const match = cleaned.match(/\[[\s\S]*\]/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed)) {
          // 应用别名映射
          const aliasMap = loadSignalAliasMap();
          const mapped = parsed
            .filter((item): item is string => typeof item === "string")
            .map((item) => {
              const normalized = item.toLowerCase().trim();
              return aliasMap[normalized] || item;
            })
            .filter((item) => {
              // 验证：确保映射后的名称在原始信号中
              return originalSignals.some(
                (signal) => signal.toLowerCase() === item.toLowerCase()
              );
            })
            .slice(0, 8);

          return mapped;
        }
      }
    } catch (error) {
      console.error("Failed to parse LLM response:", error);
    }

    // 降级：直接使用原始信号名称（Top 8，应用别名映射）
    // 优先返回权重高的信号，确保覆盖主要技术栈
    const aliasMap = loadSignalAliasMap();
    return originalSignals.slice(0, 8).map((signal) => {
      const normalized = signal.toLowerCase();
      return aliasMap[normalized] || signal;
    });
  }
}
