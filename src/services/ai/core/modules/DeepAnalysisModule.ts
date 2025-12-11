/**
 * 深度分析模块 - 双步骤 LLM 分析架构
 *
 * 职责：通过【洞见】和【凝视】两步分析，将结构化数据转化为深度用户画像
 * 架构：洞见分析 → 凝视分析 → 深度画像文本
 *
 * 设计原则：
 * - 约定大于配置：提供合理默认值，最小化配置
 * - 类型安全优先：严格的 TypeScript 类型定义
 * - 尽早报错退出：明确的参数校验和错误处理
 * - 复用优先原则：集成现有的洞见和凝视分析器
 * - 单一职责原则：专注于深度分析流程协调
 */

import { BaseModule } from "./BaseModule";
import { InsightAnalyzer } from "../../analyzers/InsightAnalyzer";
import { GazeAnalyzer } from "../../analyzers/GazeAnalyzer";
import { createStreamlineLogger } from "../utils/StreamlineLogger";
import {
  createSelfDescribingData,
  callProgressCallback,
} from "../utils/AdaptiveMetadataDisplayManager";
import type {
  AnalyzerOutput,
  AnalysisItem,
  DeepAnalysisOutput,
  DeepAnalysisResult,
  DeepAnalysisConfig,
  ProgressCallback,
} from "@/types/ai";
import {
  DEFAULT_DEEP_ANALYSIS_CONFIG,
  DEFAULT_VALIDATION_RULES,
} from "@/types/ai";
import { SUPPORTED_MODELS } from "../clients/ILLMClient";

/**
 * 成本监控配置
 * GPT-4o 定价参考（每1K tokens）
 */
const COST_CONFIG = {
  GPT_4O_INPUT_COST_PER_1K: 0.005, // $0.005 per 1K input tokens
  GPT_4O_OUTPUT_COST_PER_1K: 0.015, // $0.015 per 1K output tokens
  MAX_COST_PER_REQUEST: 1.0, // 单次请求最大成本限制（美元）
} as const;

/**
 * 成本监控接口
 */
interface CostMetrics {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCost: number;
  costBreakdown: {
    inputCost: number;
    outputCost: number;
  };
}

/**
 * 深度分析模块类
 * 继承 BaseModule，集成洞见和凝视分析器
 */
export class DeepAnalysisModule extends BaseModule {
  private insightAnalyzer: InsightAnalyzer;
  private gazeAnalyzer: GazeAnalyzer;

  constructor(config: Partial<DeepAnalysisConfig> = {}) {
    // 约定大于配置 - 合并默认配置
    const finalConfig = { ...DEFAULT_DEEP_ANALYSIS_CONFIG, ...config };

    super("deep-analysis", "deep-analysis", {
      timeout: finalConfig.timeout,
    });

    // 初始化分析器，传入 BaseModule 的 LLM 调用方法
    this.insightAnalyzer = new InsightAnalyzer(
      this.callLLM.bind(this),
      this.callLLMStream.bind(this)
    );
    this.gazeAnalyzer = new GazeAnalyzer(
      this.callLLM.bind(this),
      this.callLLMStream.bind(this)
    );
  }

  /**
   * 重写默认 LLM 配置 - 使用 AI Gateway GPT-4o
   * 针对深度分析优化的配置
   */
  protected getDefaultLLMConfig(): Pick<
    import("../clients/ILLMClient").DynamicChatOptions,
    "provider" | "model"
  > {
    return {
      provider: "aigateway",
      model: SUPPORTED_MODELS.AIGATEWAY.GPT_4O,
    };
  }

  /**
   * 生成深度分析
   * 主要方法：协调洞见和凝视两步分析流程
   *
   * @param analyzerOutput 分析器输出（包含分析项数组）
   * @param onProgress 流式进度回调
   * @returns 深度分析结果
   */
  async generateDeepAnalysis(
    analyzerOutput: AnalyzerOutput,
    onProgress?: ProgressCallback
  ): Promise<DeepAnalysisOutput> {
    const startTime = Date.now();

    return this.executeWithWrapper(
      async () => {
        // 创建 StreamlineLogger 实例
        const logger = createStreamlineLogger(
          this.config.debugSessionId || `deep-analysis-session-${Date.now()}`,
          "deep-analysis"
        );

        try {
          // Stage 1: 输入验证 - 尽早报错退出
          this.validateInput(analyzerOutput);

          // 🚀 自描述数据展示验证结果
          const validateResult = createSelfDescribingData(
            {
              status: "ok",
              analysisItemsCount: analyzerOutput.content.length,
              validItemsCount: this.getValidItemsCount(analyzerOutput.content),
            },
            {
              title: "🔍 输入验证完成",
              color: "hsl(var(--color-success))",
            }
          );

          callProgressCallback(
            onProgress,
            "输入验证完成",
            validateResult,
            false,
            "input_validation"
          );

          // Stage 2: 洞见分析
          const insightResult = await logger.executeStage(
            "洞见分析",
            async (progressReporter) => {
              // 创建组合进度回调，同时支持 StreamlineLogger 和外部回调
              const combinedProgressCallback: ProgressCallback = (
                message,
                data,
                isComplete,
                stage
              ) => {
                // 报告给 StreamlineLogger
                if (!isComplete) {
                  // 从消息中提取进度百分比
                  const progressMatch = message.match(/(\d+)%/);
                  const progress = progressMatch
                    ? parseInt(progressMatch[1])
                    : 0;
                  progressReporter(progress, message);
                }

                // 报告给外部回调
                if (onProgress) {
                  onProgress(message, data, isComplete, stage);
                }
              };

              return await this.executeInsightAnalysis(
                analyzerOutput.content,
                combinedProgressCallback
              );
            }
          );

          // Stage 3: 凝视分析
          const gazeResult = await logger.executeStage(
            "凝视分析",
            async (progressReporter) => {
              // 创建组合进度回调，同时支持 StreamlineLogger 和外部回调
              const combinedProgressCallback: ProgressCallback = (
                message,
                data,
                isComplete,
                stage
              ) => {
                // 报告给 StreamlineLogger
                if (!isComplete) {
                  // 从消息中提取进度百分比
                  const progressMatch = message.match(/(\d+)%/);
                  const progress = progressMatch
                    ? parseInt(progressMatch[1])
                    : 0;
                  progressReporter(progress, message);
                }

                // 报告给外部回调
                if (onProgress) {
                  onProgress(message, data, isComplete, stage);
                }
              };

              return await this.executeGazeAnalysis(
                insightResult.text,
                combinedProgressCallback
              );
            }
          );

          const totalProcessingTime = Date.now() - startTime;

          // 构造深度分析结果
          // 计算成本指标
          const costMetrics = this.calculateCostMetrics(
            insightResult,
            gazeResult
          );

          const deepAnalysisResult: DeepAnalysisResult = {
            insight: insightResult.text,
            portrait: gazeResult.text,
            confidence: this.calculateOverallConfidence(
              insightResult.confidence,
              gazeResult.confidence
            ),
            metadata: {
              insightProcessingTime: insightResult.processingTime,
              portraitProcessingTime: gazeResult.processingTime,
              totalProcessingTime,
              insightConfidence: insightResult.confidence,
              portraitConfidence: gazeResult.confidence,
              analysisItemsCount: analyzerOutput.content.length,
              llmModel: SUPPORTED_MODELS.AIGATEWAY.GPT_4O, // 使用 AI Gateway GPT-4o
              templateVersions: {
                insight: "洞见-v1.0",
                gaze: "凝视-v1.0",
              },
              // 添加成本监控信息
              costMetrics,
            },
          };

          // 构造最终输出 - 类型安全优先
          const deepAnalysisOutput: DeepAnalysisOutput = {
            status: "success",
            content: deepAnalysisResult,
            processing_time: totalProcessingTime,
            confidence: deepAnalysisResult.confidence,
            metadata: {
              module: this.moduleName,
              timestamp: Date.now(),
              analysisItemsCount: analyzerOutput.content.length,
              stages: ["input_validation", "insight_analysis", "gaze_analysis"],
            },
          };

          // 报告完成
          const completeResult = createSelfDescribingData(
            {
              status: "complete",
              totalTime: totalProcessingTime,
              confidence: deepAnalysisResult.confidence,
              insightLength: insightResult.text.length,
              portraitLength: gazeResult.text.length,
            },
            {
              title: "✅ 深度分析完成",
              color: "hsl(var(--color-success))",
            }
          );

          callProgressCallback(
            onProgress,
            "深度分析完成",
            completeResult,
            true,
            "complete"
          );

          return deepAnalysisOutput;
        } catch (error) {
          // 错误处理 - 尽早报错退出
          const errorInfo = createSelfDescribingData(
            {
              errorType: "deep_analysis_error",
              message: error instanceof Error ? error.message : "未知错误",
              stage: "deep_analysis_execution",
              timestamp: new Date().toISOString(),
            },
            {
              title: "❌ 深度分析失败",
              color: "hsl(var(--color-error))",
            }
          );

          callProgressCallback(
            onProgress,
            "深度分析失败",
            errorInfo,
            true,
            "error"
          );

          throw error;
        }
      },
      { analyzerOutput }
    );
  }

  /**
   * 输入验证 - 尽早报错退出原则
   */
  private validateInput(analyzerOutput: AnalyzerOutput): void {
    if (!analyzerOutput) {
      throw new Error(
        "分析器输出不能为空。" +
          "原因：未提供有效的分析器输出数据。" +
          "解决方案：确保分析器模块正常执行并返回有效结果"
      );
    }

    if (!analyzerOutput.content || !Array.isArray(analyzerOutput.content)) {
      throw new Error(
        "分析器输出必须包含分析项数组。" +
          "原因：分析器输出格式不正确。" +
          "解决方案：检查分析器模块的输出格式"
      );
    }

    if (
      analyzerOutput.content.length < DEFAULT_VALIDATION_RULES.minAnalysisItems
    ) {
      throw new Error(
        `分析项数量不足，至少需要${DEFAULT_VALIDATION_RULES.minAnalysisItems}个，当前: ${analyzerOutput.content.length}个。` +
          "原因：GitHub数据不足或分析器执行不完整。" +
          "解决方案：确保GitHub数据完整性或检查分析器配置"
      );
    }

    if (
      analyzerOutput.content.length > DEFAULT_VALIDATION_RULES.maxAnalysisItems
    ) {
      throw new Error(
        `分析项数量过多，最多支持${DEFAULT_VALIDATION_RULES.maxAnalysisItems}个，当前: ${analyzerOutput.content.length}个。` +
          "原因：分析器返回了过多的分析项。" +
          "解决方案：检查分析器配置或过滤不必要的分析项"
      );
    }

    // 检查分析项的基本结构
    for (const item of analyzerOutput.content) {
      if (!item.name || !item.value) {
        throw new Error(
          `分析项缺少必要字段。` +
            `原因：分析项 ${item.name || "未知"} 缺少 name 或 value 字段。` +
            "解决方案：检查分析器输出格式是否正确"
        );
      }
    }

    // 检查是否有足够的有效数据
    const validItems = analyzerOutput.content.filter(
      (item) => item.value && item.value.trim().length > 0
    );

    if (validItems.length < DEFAULT_VALIDATION_RULES.minAnalysisItems) {
      throw new Error(
        `有效分析项不足，至少需要${DEFAULT_VALIDATION_RULES.minAnalysisItems}个，当前: ${validItems.length}个。` +
          "原因：多数分析项的值为空或无效。" +
          "解决方案：检查GitHub数据质量或分析器执行状态"
      );
    }
  }

  /**
   * 执行洞见分析
   */
  private async executeInsightAnalysis(
    analysisItems: AnalysisItem[],
    onProgress?: ProgressCallback
  ): Promise<{ text: string; confidence: number; processingTime: number }> {
    const startTime = Date.now();

    try {
      const insightText = await this.insightAnalyzer.analyzeInsight(
        analysisItems,
        onProgress
      );

      // 验证结果完整性 - 尽早报错退出
      if (
        !insightText ||
        typeof insightText !== "string" ||
        insightText.trim().length === 0
      ) {
        throw new Error("洞见分析返回空结果");
      }

      if (
        insightText.trim().length < DEFAULT_VALIDATION_RULES.minInsightLength
      ) {
        throw new Error(
          `洞见分析结果过短，至少需要${
            DEFAULT_VALIDATION_RULES.minInsightLength
          }个字符，当前: ${insightText.trim().length}个`
        );
      }

      const processingTime = Date.now() - startTime;

      return {
        text: insightText.trim(),
        confidence: 0.85, // 基于洞见分析的置信度
        processingTime,
      };
    } catch (error) {
      // 不做降级处理，直接抛出错误
      throw new Error(
        `洞见分析失败: ${
          error instanceof Error ? error.message : "未知错误"
        }。` +
          "原因：LLM调用失败或分析逻辑错误。" +
          "解决方案：检查LLM服务状态或输入数据格式"
      );
    }
  }

  /**
   * 执行凝视分析
   */
  private async executeGazeAnalysis(
    insightText: string,
    onProgress?: ProgressCallback
  ): Promise<{ text: string; confidence: number; processingTime: number }> {
    const startTime = Date.now();

    try {
      const portraitText = await this.gazeAnalyzer.analyzePortrait(
        insightText,
        onProgress
      );

      // 验证结果完整性 - 尽早报错退出
      if (
        !portraitText ||
        typeof portraitText !== "string" ||
        portraitText.trim().length === 0
      ) {
        throw new Error("凝视分析返回空结果");
      }

      if (
        portraitText.trim().length < DEFAULT_VALIDATION_RULES.minPortraitLength
      ) {
        throw new Error(
          `凝视分析结果过短，至少需要${
            DEFAULT_VALIDATION_RULES.minPortraitLength
          }个字符，当前: ${portraitText.trim().length}个`
        );
      }

      const processingTime = Date.now() - startTime;

      return {
        text: portraitText.trim(),
        confidence: 0.9, // 基于凝视分析的置信度
        processingTime,
      };
    } catch (error) {
      // 不做降级处理，直接抛出错误
      throw new Error(
        `凝视分析失败: ${
          error instanceof Error ? error.message : "未知错误"
        }。` +
          "原因：LLM调用失败或洞见数据不完整。" +
          "解决方案：检查LLM服务状态或洞见分析结果"
      );
    }
  }

  /**
   * 计算整体置信度
   * 洞见置信度权重 40%，画像置信度权重 60%
   */
  private calculateOverallConfidence(
    insightConfidence: number,
    portraitConfidence: number
  ): number {
    return insightConfidence * 0.4 + portraitConfidence * 0.6;
  }

  /**
   * 获取有效分析项数量
   */
  private getValidItemsCount(analysisItems: AnalysisItem[]): number {
    return analysisItems.filter(
      (item) => item.value && item.value.trim().length > 0
    ).length;
  }

  /**
   * 计算成本指标
   * 基于 token 使用量估算成本
   */
  private calculateCostMetrics(
    insightResult: { text: string; confidence: number; processingTime: number },
    gazeResult: { text: string; confidence: number; processingTime: number }
  ): CostMetrics {
    // 估算 token 使用量（粗略估算：1 token ≈ 0.75 个英文单词 ≈ 1 个中文字符）
    const estimateTokens = (text: string): number => {
      // 中文字符数 + 英文单词数的估算
      const chineseChars = (text.match(/[\u4e00-\u9fff]/g) || []).length;
      const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;
      return Math.ceil(chineseChars + englishWords * 0.75);
    };

    // 估算输入 tokens（系统提示词 + 用户输入）
    const systemPromptTokens = 800; // 系统提示词的估算 token 数
    const userInputTokens = estimateTokens(insightResult.text); // 用户输入数据的估算 token 数
    const totalInputTokens = systemPromptTokens * 2 + userInputTokens;
    const insightOutputTokens = estimateTokens(insightResult.text);
    const gazeOutputTokens = estimateTokens(gazeResult.text);
    const totalOutputTokens = insightOutputTokens + gazeOutputTokens;

    const totalTokens = totalInputTokens + totalOutputTokens;

    // 计算成本
    const inputCost =
      (totalInputTokens / 1000) * COST_CONFIG.GPT_4O_INPUT_COST_PER_1K;
    const outputCost =
      (totalOutputTokens / 1000) * COST_CONFIG.GPT_4O_OUTPUT_COST_PER_1K;
    const estimatedCost = inputCost + outputCost;

    // 成本预警
    if (estimatedCost > COST_CONFIG.MAX_COST_PER_REQUEST) {
      console.warn(
        `深度分析成本较高: $${estimatedCost.toFixed(4)}, 超过限制 $${
          COST_CONFIG.MAX_COST_PER_REQUEST
        }`
      );
    }

    return {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens,
      estimatedCost,
      costBreakdown: {
        inputCost,
        outputCost,
      },
    };
  }

  /**
   * 健康检查 - 检查 AI Gateway 的健康状态
   */
  protected async performHealthCheck(): Promise<boolean> {
    try {
      // 使用 BaseModule 的健康检查方法检查 AI Gateway
      return await this.checkLLMHealth("aigateway");
    } catch {
      return false;
    }
  }

  /**
   * 获取配置摘要
   */
  protected getConfigSummary(): string {
    const defaultConfig = this.getDefaultLLMConfig();
    return `深度分析模块 (超时: ${this.config.timeout}ms, 提供商: ${defaultConfig.provider}, 模型: ${defaultConfig.model})`;
  }
}
