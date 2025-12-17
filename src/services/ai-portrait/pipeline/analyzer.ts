/**
 * Portrait Analyzer Module
 *
 * 第一阶段：12 项结构化分析
 * - 10 项算法分析
 * - 2 项 LLM 分析
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import { PortraitBaseModule } from "./base-module";
import type {
  PortraitPipelineInput,
  PortraitAnalyzerOutput,
  PortraitAnalyzerMetadata,
  AnalysisItem,
  AnalysisItemName,
} from "./types";
import {
  ANALYZER_MAP,
  getAllItems,
  getAlgorithmItems,
  getLLMItems,
} from "../analyzers/analyzer-map";
import { ALGORITHM_ANALYZERS } from "../analyzers/algorithm-analyzers";
import {
  LLM_PROMPT_BUILDERS,
  LLM_RESULT_PARSERS,
} from "../analyzers/llm-analyzers";

/**
 * Portrait Analyzer Module
 *
 * 执行 12 项结构化分析：
 * - 10 项算法分析（不需要 LLM）
 * - 2 项 LLM 分析（commit_sentiment, tech_stack_list）
 */
export class PortraitAnalyzerModule extends PortraitBaseModule<
  PortraitPipelineInput,
  PortraitAnalyzerOutput
> {
  constructor(client: ILLMClient) {
    super("Portrait Analyzer", "analyzer", client);
  }

  protected async process(
    input: PortraitPipelineInput
  ): Promise<PortraitAnalyzerOutput> {
    const startTime = Date.now();
    const { userData, extendedData, config } = input;
    const analyzerConfig = config?.analyzer;

    // 确定要执行的分析项
    let items = getAllItems();

    if (analyzerConfig?.includeItems) {
      items = items.filter((item) => analyzerConfig.includeItems!.includes(item));
    }
    if (analyzerConfig?.excludeItems) {
      items = items.filter((item) => !analyzerConfig.excludeItems!.includes(item));
    }

    this.reportProgress(5, `Analyzing ${items.length} items...`);

    const results: AnalysisItem[] = [];
    const itemTimings: Record<string, number> = {};
    const errors: string[] = [];
    let llmCallCount = 0;

    // 执行算法分析（快速）
    const algorithmItems = items.filter((item) => getAlgorithmItems().includes(item));
    this.reportProgress(10, `Running ${algorithmItems.length} algorithm analyses...`);

    for (const itemName of algorithmItems) {
      const itemStart = Date.now();
      try {
        const analyzer = ALGORITHM_ANALYZERS[itemName];
        if (analyzer) {
          const value = analyzer(userData, extendedData);
          results.push({
            name: itemName,
            value,
            source: ANALYZER_MAP[itemName].source,
            usedLLM: false,
            metadata: {
              processingTime: Date.now() - itemStart,
              dataCompleteness: 1,
            },
          });
        }
      } catch (error) {
        errors.push(`${itemName}: ${error instanceof Error ? error.message : "Unknown error"}`);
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
          const promptBuilder = LLM_PROMPT_BUILDERS[itemName as keyof typeof LLM_PROMPT_BUILDERS];
          const resultParser = LLM_RESULT_PARSERS[itemName as keyof typeof LLM_RESULT_PARSERS];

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
        } catch (error) {
          errors.push(`${itemName}: ${error instanceof Error ? error.message : "Unknown error"}`);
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

    const metadata: PortraitAnalyzerMetadata = {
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

