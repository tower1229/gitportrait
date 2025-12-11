/**
 * AI Text Optimizer - AI文本优化器 (V6.0版)
 *
 * 职责：对WriterModule生成的文本进行智能优化
 * 架构：基于优化.md的文本优化 + 流式实时反馈
 *
 * V6.0重构优化：
 * - 从质量评估转型为文本优化，提供实际价值
 * - 集成优化.md的prompt模板，确保优化质量
 * - 使用AIGateway GPT-4o，提供最佳优化效果
 * - 流式处理架构，提供实时反馈体验
 * - 类型安全，完全移除any类型使用
 * - 保持向后兼容，支持现有调用方式
 */

import { BaseModule } from "./BaseModule";
import { createStreamlineLogger } from "../utils/StreamlineLogger";
import type { WriterOutput, CriticOutput } from "@/types";

interface TextOptimizationResult {
  optimizedText: string;
}

export class CriticModule extends BaseModule {
  constructor() {
    super("critic", "critic", {
      enableLogging: true,
      enableMetrics: true,
      timeout: 30000,
    });
  }

  /**
   * 流式质量评估方法 - 支持实时反馈 (保持向后兼容)
   */
  async evaluateTextWithStreaming(
    input: WriterOutput,
    onProgress: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<CriticOutput> {
    const generatedText = input.content.generatedText;
    if (!generatedText) {
      throw new Error("Generated text is required");
    }
    // 调用新的优化方法，但保持原有接口
    return this.optimizeTextWithStreaming(generatedText, onProgress);
  }

  /**
   * 流式文本优化方法 - 新的核心功能
   */
  async optimizeTextWithStreaming(
    originalText: string,
    onProgress: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<CriticOutput> {
    const startTime = Date.now();

    return this.executeWithWrapper(
      async () => {
        // 创建StreamlineLogger实例
        const logger = createStreamlineLogger(
          this.config.debugSessionId || `critic-session-${Date.now()}`,
          "critic"
        );

        try {
          // 流式输出：开始AI质量评估

          // Stage 1: 文本优化
          const optimizationResult =
            await logger.executeStage<TextOptimizationResult>(
              "文本优化",
              async (
                reportProgress: (progress: number, message: string) => void
              ) => {
                reportProgress(30, "正在启动文本优化...");

                // 使用优化.md中的prompt模板
                const optimizedText = await this.performTextOptimization(
                  originalText,
                  (message, chunk, isComplete, stage) => {
                    // 转发流式内容到外部回调
                    onProgress(message, chunk, isComplete, stage);

                    // 同时报告内部进度
                    if (chunk) {
                      reportProgress(80, "文本优化中...");
                    }
                  }
                );

                reportProgress(100, "文本优化完成");

                return {
                  optimizedText: optimizedText,
                };
              }
            );

          onProgress("文本优化完成", "", true, "optimization_complete");

          const processingTime = Date.now() - startTime;

          // 🎯 构造CriticOutput，只包含优化后的文本
          const criticOutput: CriticOutput = {
            status: "success",
            content: {
              optimizedText: optimizationResult.optimizedText,
            },
            processing_time: processingTime,
            metadata: {
              totalProcessingTime: processingTime,
              dataVersion: "1.0.0",
              llmCallCount: 1,
              timestamp: Date.now(),
              module: this.moduleName,
              optimizationMode: "text_optimization",
              version: "V6.0-Text-Optimizer",
            },
          };

          return criticOutput;
        } catch (error) {
          onProgress(
            "质量评估过程发生错误",
            error instanceof Error ? error.message : "未知错误",
            true,
            "evaluation_error"
          );
          throw error;
        }
      },
      { originalText }
    );
  }

  /**
   * 执行文本优化 - 使用优化.md中的prompt模板
   */
  private async performTextOptimization(
    originalText: string,
    onProgress: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<string> {
    try {
      // 使用优化.md中的prompt模板
      const prompt = `你是一位善于润色社交媒体内容的语言专家，我将向你提供一份开发者朋友的描述文案，目标是：在不改变原始文案的核心表达与风格调性的前提下，优化其语言流畅性、表达自然度，以及对目标对象的吸引力。

请执行以下任务：
1. 保留原文的主旨、语气、情绪和个性风格；
2. 修正语句不通顺、逻辑跳跃或语言僵硬之处；
3. 强化描述对象的吸引力，使其更具感染力与传播潜力；
4. 避免过度包装或偏离原意。

【原文】：
${originalText}

请仅输出优化后的文案，不要包含解释说明。`;

      let optimizedText = "";

      // 使用AIGateway GPT-4o进行文本优化
      const streamGenerator = this.callLLMStream({
        provider: "aigateway",
        model: "openai/gpt-4o",
        messages: [
          {
            role: "system",
            content:
              "你是一位专业的文案优化专家，专门优化技术类社交媒体内容。请严格按照用户要求进行优化。",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 1000,
        stream: true,
      });

      // 流式处理优化结果
      let chunkCount = 0;
      for await (const chunk of streamGenerator) {
        chunkCount++;
        if (chunkCount === 1) {
          onProgress(
            "🤔 AI正在优化文案...",
            "🔄",
            false,
            "optimization_content"
          );
        }

        const content = chunk.choices[0]?.delta?.content;
        if (content) {
          optimizedText += content;
          onProgress(
            "文案优化生成中...",
            content,
            false,
            "optimization_content"
          );
        }
      }

      return optimizedText || originalText; // 如果优化失败，返回原文
    } catch (error) {
      console.error("Text optimization failed:", error);
      return originalText; // 出错时返回原文
    }
  }

  /**
   * 健康检查 - V6.1 约定大于配置版本
   */
  protected async performHealthCheck(): Promise<boolean> {
    try {
      // V6.1: 使用约定大于配置的简化调用
      // 健康检查不需要格式化输出，使用 AI Gateway
      const testPrompt = '请返回JSON格式: {"status": "ok"}';

      const response = await this.callLLM({
        provider: "aigateway",
        model: "openai/gpt-4o",
        messages: [
          {
            role: "system",
            content: "你是一个测试助手，请严格按要求返回JSON格式。",
          },
          {
            role: "user",
            content: testPrompt,
          },
        ],
        temperature: 0.1,
        max_tokens: 50,
        timeout: 30000,
      });

      const responseText = response.choices[0]?.message?.content || "";
      return responseText.includes("ok");
    } catch {
      return false;
    }
  }
}
