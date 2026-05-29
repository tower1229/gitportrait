/**
 * Analysis Analyzer Module
 *
 * 第一阶段：12 项结构化分析
 * - 10 项算法分析
 * - 2 项 LLM 分析
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import { AnalysisBaseModule } from "./base-module";
import type {
  AnalysisPipelineInput,
  AnalysisAnalyzerOutput,
  AnalysisItem,
  AnalysisItemName,
} from "./types";
import {
  ANALYZER_MAP,
  getAllItems,
  getAlgorithmItems,
  getLLMItems,
} from "../analyzers/analyzer-map";
import {
  ALGORITHM_ANALYZERS,
  resolveTimeDependentDataSource,
} from "../analyzers/algorithm-analyzers";
import {
  LLM_PROMPT_BUILDERS,
  LLM_RESULT_PARSERS,
  analyzePersonality,
} from "../analyzers/llm-analyzers";
import type { AnalysisComputationService } from "../../github/architecture/analysis-computation-service";
import type { AiStageModels } from "@/shared/constants/ai-models";
import { RepositoryArchitectureService } from "../../github/architecture/repository-analysis-service";
import type {
  RuleEngineResult,
  TechStackFileData,
} from "@/shared/types/core/github";

/**
 * Analysis Analyzer Module
 *
 * 执行 12 项结构化分析：
 * - 11 项算法分析（不需要 LLM）
 * - 1 项 LLM 分析（personality_analysis）
 */
export class AnalysisAnalyzerModule extends AnalysisBaseModule<
  AnalysisPipelineInput,
  AnalysisAnalyzerOutput
> {
  private computationService?: AnalysisComputationService;
  private readonly stageModels: AiStageModels;
  private repositoryService: RepositoryArchitectureService;

  constructor(
    client: ILLMClient,
    stageModels: AiStageModels,
    computationService?: AnalysisComputationService
  ) {
    super("Analysis Analyzer", "analyzer", client);
    this.stageModels = stageModels;
    this.computationService = computationService;
    this.repositoryService = new RepositoryArchitectureService();
  }

  protected async process(
    input: AnalysisPipelineInput,
    signal?: AbortSignal
  ): Promise<AnalysisAnalyzerOutput> {
    const startTime = Date.now();
    const { userData, extendedData, config } = input;
    const analyzerConfig = config?.analyzer;

    // 先计算仓库分析结果（如果启用了新的运行时计算）
    let repositoryResults: Map<string, RuleEngineResult> | null = null;
    if (this.computationService && extendedData.techStackFiles.length > 0) {
      try {
        this.reportProgress(2, "Computing repository architecture analysis...");

        // 按仓库分组技术栈文件
        const repoFilesMap = new Map<string, TechStackFileData[]>();
        for (const file of extendedData.techStackFiles) {
          const files = repoFilesMap.get(file.repository) || [];
          files.push(file);
          repoFilesMap.set(file.repository, files);
        }

        // 批量分析仓库
        repositoryResults = await this.repositoryService.analyzeRepositories(
          repoFilesMap
        );
        this.reportProgress(
          5,
          `Analyzed ${repositoryResults.size} repositories`
        );
      } catch (error) {
        console.error("Failed to compute repository analysis:", error);
        // 继续使用降级逻辑
      }
    }

    // 确定要执行的分析项
    let items = getAllItems();

    if (analyzerConfig?.includeItems) {
      items = items.filter((item) =>
        analyzerConfig.includeItems!.includes(item)
      );
    }
    if (analyzerConfig?.excludeItems) {
      items = items.filter(
        (item) => !analyzerConfig.excludeItems!.includes(item)
      );
    }

    this.reportProgress(5, `Analyzing ${items.length} items...`);

    const results: AnalysisItem[] = [];
    const itemTimings: Record<string, number> = {};
    const errors: string[] = [];
    let llmCallCount = 0;

    // 执行算法分析（快速）
    const algorithmItems = items.filter((item) =>
      getAlgorithmItems().includes(item)
    );
    this.reportProgress(
      10,
      `Running ${algorithmItems.length} algorithm analyses...`
    );

    for (const itemName of algorithmItems) {
      const itemStart = Date.now();
      try {
        // 特殊处理 project_type：使用新的运行时计算服务
        if (
          itemName === "project_type" &&
          this.computationService &&
          repositoryResults
        ) {
          try {
            // 使用 userId（如果可用）或 login 作为用户标识符（用于缓存键）
            const userIdentifier = input.userId || userData.login || "";
            const projectTypeResult =
              await this.computationService.getProjectType(
                userIdentifier,
                repositoryResults
              );

            // 格式化返回值为字符串数组的 JSON
            const value = JSON.stringify(projectTypeResult.project_type);

            // 构建 metadata，包含 repositoryAnalysis 摘要
            const metadata: AnalysisItem["metadata"] = {
              processingTime: Date.now() - itemStart,
              dataCompleteness:
                projectTypeResult.status === "success" ? 1 : 0.5,
              status: projectTypeResult.status,
            };

            // 保存 repositoryResults 摘要到 metadata
            if (repositoryResults && repositoryResults.size > 0) {
              const repositories = Array.from(repositoryResults.entries()).map(
                ([name, result]) => ({
                  name,
                  signals: result.signals
                    .sort((a, b) => b.score - a.score)
                    .map((signal) => ({
                      name: signal.name,
                      score: signal.score,
                      category: signal.category,
                    })),
                })
              );

              metadata.repositoryAnalysis = {
                repositories,
                totalRepositories: repositoryResults.size,
              };
            }

            results.push({
              name: itemName,
              value,
              source: ANALYZER_MAP[itemName].source,
              usedLLM: false,
              metadata,
            });
            itemTimings[itemName] = Date.now() - itemStart;
            continue;
          } catch (error) {
            console.error(
              "Failed to compute project type with new service:",
              error
            );
            // 降级到旧逻辑
          }
        }

        // 特殊处理 tech_stack_list：使用新的运行时计算服务
        if (
          itemName === "tech_stack_list" &&
          this.computationService &&
          repositoryResults
        ) {
          try {
            // 使用 userId（如果可用）或 login 作为用户标识符（用于缓存键）
            const userIdentifier = input.userId || userData.login || "";
            const techStack = await this.computationService.getTechStack(
              userIdentifier,
              repositoryResults
            );

            // 格式化为 JSON 数组字符串
            const value = JSON.stringify(techStack);
            results.push({
              name: itemName,
              value,
              source: ANALYZER_MAP[itemName].source,
              usedLLM: false,
              metadata: {
                processingTime: Date.now() - itemStart,
                dataCompleteness: techStack.length > 0 ? 1 : 0.5,
              },
            });
            itemTimings[itemName] = Date.now() - itemStart;
            continue;
          } catch (error) {
            console.error(
              "Failed to compute tech stack with new service:",
              error
            );
            // 降级到旧逻辑
          }
        }

        const analyzer = ALGORITHM_ANALYZERS[itemName];
        if (analyzer) {
          const value = analyzer(userData, extendedData);
          const metadata: AnalysisItem["metadata"] = {
            processingTime: Date.now() - itemStart,
            dataCompleteness:
              value === "requires_time_stats" || value === "insufficient_data"
                ? 0.5
                : 1,
          };

          if (
            itemName === "busiest_day" ||
            itemName === "weekly_commit_trend"
          ) {
            const dataSource = resolveTimeDependentDataSource(
              itemName,
              value,
              extendedData
            );
            if (dataSource) {
              metadata.dataSource = dataSource;
            }
          }

          results.push({
            name: itemName,
            value,
            source: ANALYZER_MAP[itemName].source,
            usedLLM: false,
            metadata,
          });
        }
      } catch (error) {
        errors.push(
          `${itemName}: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        );
        results.push({
          name: itemName,
          value: "analysis_failed",
          source: ANALYZER_MAP[itemName].source,
          usedLLM: false,
          metadata: {
            processingTime: Date.now() - itemStart,
            dataCompleteness: 0,
            error: error instanceof Error ? error.message : "Unknown error",
          },
        });
      }
      itemTimings[itemName] = Date.now() - itemStart;
    }

    // 执行 LLM 分析（如果启用）
    const llmItems = items.filter((item) => getLLMItems().includes(item));
    const enableLLM = analyzerConfig?.enableLLM !== false;

    if (enableLLM && llmItems.length > 0) {
      this.reportProgress(50, `Running ${llmItems.length} LLM analyses...`);

      for (const itemName of llmItems) {
        const itemStart = Date.now();
        try {
          // 特殊处理 personality_analysis（两阶段 LLM 调用）
          if (itemName === "personality_analysis") {
            const locale = input.locale || "zh";
            const { result, metadata: analysisMetadata } = await analyzePersonality(
              userData,
              extendedData,
              this.client,
              locale,
              this.stageModels
            );

            // 如果 README 数据不足，返回 insufficient_data
            if (analysisMetadata.readmeCount === 0) {
              results.push({
                name: itemName,
                value: "insufficient_data",
                source: ANALYZER_MAP[itemName].source,
                usedLLM: false,
                metadata: {
                  processingTime: Date.now() - itemStart,
                  dataCompleteness: 0,
                },
              });
            } else {
              // 如果分析失败（traits 为空且 overall 为"分析失败"），返回 llm_analysis_failed
              if (result.traits.length === 0 && result.overall === "分析失败") {
                results.push({
                  name: itemName,
                  value: "llm_analysis_failed",
                  source: ANALYZER_MAP[itemName].source,
                  usedLLM: true,
                  metadata: {
                    processingTime: Date.now() - itemStart,
                    dataCompleteness: 0,
                  },
                });
              } else {
                // 成功分析，存储 JSON 格式的结果
                llmCallCount += 2; // 两阶段调用
                results.push({
                  name: itemName,
                  value: JSON.stringify(result),
                  source: ANALYZER_MAP[itemName].source,
                  usedLLM: true,
                  metadata: {
                    processingTime: Date.now() - itemStart,
                    dataCompleteness: analysisMetadata.readmeCount > 0 ? 1 : 0,
                    readmeCount: analysisMetadata.readmeCount,
                    clueCount: analysisMetadata.clueCount,
                  },
                });
              }
            }
          } else {
            // 标准 LLM 分析流程（其他 LLM 分析项）
            const promptBuilder =
              LLM_PROMPT_BUILDERS[itemName as keyof typeof LLM_PROMPT_BUILDERS];
            const resultParser =
              LLM_RESULT_PARSERS[itemName as keyof typeof LLM_RESULT_PARSERS];

            if (promptBuilder && resultParser) {
              const prompt = promptBuilder(userData, extendedData);

              if (prompt) {
                llmCallCount++;
                const response = await this.callLLMForText({
                  messages: [{ role: "user", content: prompt }],
                  temperature: 0.3,
                  max_tokens: 512,
                });

                const value = resultParser(response);
                results.push({
                  name: itemName,
                  value,
                  source: ANALYZER_MAP[itemName].source,
                  usedLLM: true,
                  metadata: {
                    processingTime: Date.now() - itemStart,
                    dataCompleteness: 1,
                  },
                });
              } else {
                // 没有足够数据进行 LLM 分析
                results.push({
                  name: itemName,
                  value: "insufficient_data",
                  source: ANALYZER_MAP[itemName].source,
                  usedLLM: false,
                  metadata: {
                    processingTime: Date.now() - itemStart,
                    dataCompleteness: 0,
                  },
                });
              }
            }
          }
        } catch (error) {
          errors.push(
            `${itemName}: ${
              error instanceof Error ? error.message : "Unknown error"
            }`
          );
          results.push({
            name: itemName,
            value: "llm_analysis_failed",
            source: ANALYZER_MAP[itemName].source,
            usedLLM: true,
            metadata: {
              processingTime: Date.now() - itemStart,
              dataCompleteness: 0,
              error: error instanceof Error ? error.message : "Unknown error",
            },
          });
        }
        itemTimings[itemName] = Date.now() - itemStart;
      }
    }

    this.reportProgress(90, "Finalizing analysis results...");

    // 计算数据质量
    const successCount = results.filter(
      (r) => r.value !== "analysis_failed" && r.value !== "llm_analysis_failed"
    ).length;
    const dataQuality = this.calculateDataQuality(successCount, results.length);

    const metadata: AnalysisAnalyzerOutput["metadata"] = {
      totalProcessingTime: Date.now() - startTime,
      dataVersion: "portrait_v1",
      llmCallCount,
      timestamp: Date.now(),
      summary: {
        successCount,
        totalCount: results.length,
        dataQuality,
      },
      itemTimings: itemTimings as Record<AnalysisItemName, number>,
      errors: errors.length > 0 ? errors : undefined,
    };

    return {
      status: successCount > 0 ? "success" : "error",
      content: results,
      metadata,
    };
  }

  private calculateDataQuality(
    successCount: number,
    totalCount: number
  ): "excellent" | "good" | "fair" | "poor" {
    const ratio = totalCount > 0 ? successCount / totalCount : 0;

    if (ratio >= 0.9) return "excellent";
    if (ratio >= 0.7) return "good";
    if (ratio >= 0.5) return "fair";
    return "poor";
  }
}
