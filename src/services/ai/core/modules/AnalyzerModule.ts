/**
 * GitHub 数据分析器
 * 基于 analyzer-map.json 实现12项分析功能
 *
 * 职责：分析 UserData + GitHubExtendedData，输出结构化分析结果
 * 策略：算法分析 + LLM分析的混合模式
 *
 * 设计原则：
 * - 类型安全优先：严格的 TypeScript 类型定义
 * - 约定大于配置：提供合理的默认值
 * - 尽早报错：明确的参数校验和错误处理
 */

import { BaseModule } from "./BaseModule";
import { createStreamlineLogger } from "../utils/StreamlineLogger";
import type {
  AnalyzerOutput,
  AnalyzerConfig,
  AnalyzerInput,
  AnalysisItem,
  AnalysisItemName,
} from "@/types";

import { DEFAULT_ANALYZER_CONFIG } from "@/types/debug";
import { AnalyzerFactory } from "../../analyzers/AnalyzerFactory";
import {
  createSelfDescribingData,
  callProgressCallback,
} from "../utils/AdaptiveMetadataDisplayManager";

export class AnalyzerModule extends BaseModule {
  private analyzerFactory: AnalyzerFactory;

  constructor() {
    super("analyzer", "analyzer", {
      timeout: 60000,
      enableLogging: true,
      enableMetrics: true,
    });
    this.analyzerFactory = new AnalyzerFactory();
  }

  /**
   * 主分析方法 - 基于 analyzer-map.json 的混合分析
   */
  async analyzeWithStreaming(
    input: AnalyzerInput,
    config: AnalyzerConfig = DEFAULT_ANALYZER_CONFIG,
    onProgress?: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<AnalyzerOutput> {
    const startTime = Date.now();

    return this.executeWithWrapper(
      async () => {
        const logger = createStreamlineLogger(
          this.config.debugSessionId || `analyzer-session-${Date.now()}`,
          "analyzer"
        );

        try {
          // Stage 1: 数据验证
          this.validateInput(input);

          // 🚀 应用自描述协议优化数据验证结果展示
          const validateResult = createSelfDescribingData(
            {
              status: "ok",
              username: input.userData.username,
            },
            {
              title: "🔍 输入数据验证完成",
              color: "hsl(var(--color-success))",
            }
          );

          // 使用重载的 onProgress 支持自描述数据
          callProgressCallback(
            onProgress,
            "输入数据验证完成",
            validateResult,
            true,
            "data_validation"
          );

          // Stage 2: 执行分析项
          const results = await logger.executeStage("执行分析项", async () => {
            // 🚀 创建进度自描述数据
            const initProgress = createSelfDescribingData("执行分析项", {
              title: "📊 分析进度: 10%",
              color: "hsl(var(--color-info))",
            });

            callProgressCallback(
              onProgress,
              "开始初始化分析器",
              initProgress,
              false,
              "analysis_progress"
            );

            await new Promise((resolve) => setTimeout(resolve, 100));

            const analysisResults = await this.executeAnalysisItems(
              input,
              config,
              onProgress
            );

            await new Promise((resolve) => setTimeout(resolve, 100));
            // 🚀 创建完成自描述数据
            const completionProgress = createSelfDescribingData(
              `
100%`,
              {
                title: `✅ 分析完成: ${analysisResults.length}项`,
                color: "hsl(var(--color-success))",
              }
            );

            callProgressCallback(
              onProgress,
              `✅ 分析完成:${analysisResults.length}个分析项`,
              completionProgress,
              true,
              "analysis_progress"
            );

            await new Promise((resolve) => setTimeout(resolve, 100));
            // 🚀 创建完成自描述数据
            const completionData = createSelfDescribingData(analysisResults, {
              type: "json",
              title: `✅ 分析结果`,
            });

            callProgressCallback(
              onProgress,
              `分析结果`,
              completionData,
              true,
              "analysis_complete"
            );

            return analysisResults;
          });

          // 直接生成最终结果，移除 Stage 3 和 Stage 4
          const finalOutput = await logger.executeStage(
            "生成最终结果",
            async () => {
              const output = this.buildFinalOutput(
                results,
                Date.now() - startTime
              );
              return output;
            }
          );

          return finalOutput;
        } catch (error) {
          // 🚀 应用自描述协议优化错误信息展示
          const errorInfo = createSelfDescribingData(
            {
              errorType: "analysis_error",
              message: error instanceof Error ? error.message : "未知错误",
              stage: "analyzer_execution",
              timestamp: new Date().toISOString(),
              username: input?.userData?.username || "unknown",
            },
            {
              title: "❌ 分析过程发生错误",
              color: "hsl(var(--color-error))",
            }
          );

          callProgressCallback(
            onProgress,
            "分析过程中发生错误",
            errorInfo,
            true,
            "analysis_error"
          );

          throw error;
        }
      },
      { input, config }
    );
  }

  /**
   * 验证输入数据
   */
  private validateInput(input: AnalyzerInput): void {
    if (!input) {
      throw new Error("分析输入数据不能为空");
    }

    if (!input.userData) {
      throw new Error("用户数据不能为空");
    }

    if (!input.userData.username) {
      throw new Error("用户名不能为空");
    }

    if (!input.extendedData) {
      throw new Error("扩展数据不能为空");
    }

    // 严格检查：项目类型分析结果必须存在
    if (!input.extendedData.projectTypeAnalysis) {
      console.log(
        "项目类型分析结果缺失，请检查 GitHubExtendedData 获取和分析流程:",
        Object.keys(input.extendedData)
      );
      throw new Error(
        "项目类型分析结果缺失，请检查 GitHubExtendedData 获取和分析流程"
      );
    }
  }

  /**
   * 执行所有分析项
   */
  private async executeAnalysisItems(
    input: AnalyzerInput,
    config: AnalyzerConfig,
    onProgress?: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<AnalysisItem[]> {
    // 获取要分析的项目列表
    const itemsToAnalyze = this.getItemsToAnalyze(config);

    // 使用AnalyzerFactory批量执行分析
    return await this.analyzerFactory.analyzeMultiple(
      input,
      itemsToAnalyze,
      (result) => {
        const completionProgress = createSelfDescribingData(
          `
${result.name} 分析完成`
        );
        callProgressCallback(
          onProgress,
          `分析完成`,
          completionProgress,
          false,
          "analysis_progress"
        );
      }
    );
  }

  /**
   * 获取要分析的项目列表
   */
  private getItemsToAnalyze(config: AnalyzerConfig): AnalysisItemName[] {
    let itemsToAnalyze = this.analyzerFactory.getSupportedItems();

    // 应用包含列表
    if (config.includeItems && config.includeItems.length > 0) {
      itemsToAnalyze = config.includeItems.filter((item) =>
        this.analyzerFactory.isItemSupported(item)
      );
    }

    // 应用排除列表
    if (config.excludeItems && config.excludeItems.length > 0) {
      itemsToAnalyze = itemsToAnalyze.filter(
        (item) => !config.excludeItems!.includes(item)
      );
    }

    return itemsToAnalyze;
  }

  /**
   * 构建最终输出结果
   */
  private buildFinalOutput(
    results: AnalysisItem[],
    totalProcessingTime: number
  ): AnalyzerOutput {
    const successCount = results.filter((r) => r.value !== "error").length;
    const llmCallCount = results.filter((r) => r.usedLLM).length;

    return {
      status: "success",
      content: results, // 使用标签数组作为内容
      processing_time: totalProcessingTime,
      metadata: {
        totalProcessingTime,
        dataVersion: "1.0.0",
        llmCallCount,
        timestamp: Date.now(),
        summary: {
          successCount,
          totalCount: results.length,
          dataQuality: this.assessDataQuality(successCount, results.length),
        },
      },
    };
  }

  /**
   * 评估数据质量
   */
  private assessDataQuality(
    successCount: number,
    totalCount: number
  ): "excellent" | "good" | "fair" | "poor" {
    const successRate = totalCount > 0 ? successCount / totalCount : 0;
    if (successRate >= 0.9) return "excellent";
    if (successRate >= 0.7) return "good";
    if (successRate >= 0.5) return "fair";
    return "poor";
  }

  /**
   * 健康检查
   */
  protected async performHealthCheck(): Promise<boolean> {
    try {
      return await this.analyzerFactory.healthCheck();
    } catch {
      return false;
    }
  }
}
