/**
 * 文本生成器模块 - 重构版本 (V6.1)
 *
 * 职责：基于深度分析的人物画像生成高质量文案（流式模式）
 * 架构：基于视角.md 的机灵鬼角色设定
 *
 * 设计原则：
 * - 约定大于配置：使用视角.md 的 prompt，最小化配置
 * - 保持代码精简：简化输入，直接使用人物画像文本
 * - 类型安全优先：严格的TypeScript类型定义
 * - 尽早报错退出：明确的参数校验和错误处理
 * - 单一职责原则：专注于文案生成
 */

import { BaseModule } from "./BaseModule";
import { createStreamlineLogger } from "../utils/StreamlineLogger";
import {
  createSelfDescribingData,
  callProgressCallback,
} from "../utils/AdaptiveMetadataDisplayManager";
import type { DeepAnalysisOutput, WriterOutput } from "@/types";
import { SUPPORTED_MODELS } from "../clients/ILLMClient";

interface GenerationResult {
  generatedText: string;
  templateUsed: string;
}

interface TextGenerationStageResult {
  generatedText: string;
  textLength: number;
  templateUsed: string;
  generationResult: GenerationResult;
}

export class WriterModule extends BaseModule {
  private static readonly TEMPLATE_NAME = "perspective-based-text";

  constructor() {
    super("writer", "writer", {
      enableLogging: true,
      enableMetrics: true,
      timeout: 60000,
    });
  }

  /**
   * 重写默认 LLM 配置 - 使用 AI Gateway GPT-4o
   * 确保与深度分析模块使用相同的模型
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
   * 流式文本生成方法 - 基于人物画像的简化实现
   *
   * @param portraitText 深度分析模块生成的人物画像文本
   * @param onProgress 流式进度回调
   * @returns 生成的文案输出
   */
  async generateTextWithStreaming(
    deepAnalysisOutput: DeepAnalysisOutput,
    onProgress: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<WriterOutput> {
    const startTime = Date.now();
    const portraitText = deepAnalysisOutput.content.portrait;
    if (!portraitText) {
      throw new Error("Portrait text is required");
    }
    return this.executeWithWrapper(
      async () => {
        // 创建StreamlineLogger实例
        const logger = createStreamlineLogger(
          this.config.debugSessionId || `writer-session-${Date.now()}`,
          "writer"
        );

        try {
          // Stage 1: 输入验证 - 尽早报错退出
          this.validateInput(portraitText);

          // 🚀 自描述数据展示验证结果
          const validateResult = createSelfDescribingData(
            {
              status: "ok",
              portraitLength: portraitText.length,
              templateName: WriterModule.TEMPLATE_NAME,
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
            true,
            "input_validation"
          );

          // Stage 2: 流式文案生成
          const textGenerationResult =
            await logger.executeStage<TextGenerationStageResult>(
              "流式文案生成",
              async (
                reportProgress: (progress: number, message: string) => void
              ) => {
                reportProgress(30, "正在生成文案...");

                const generationResult = await this.streamingTextGeneration(
                  portraitText,
                  (message, chunk, isComplete, stage) => {
                    // 转发流式内容到外部回调
                    onProgress(message, chunk, isComplete, stage);

                    // 同时报告内部进度
                    if (chunk) {
                      reportProgress(80, "AI文案生成中...");
                    }
                  }
                );

                reportProgress(
                  100,
                  `生成了${generationResult.generatedText.length}字的文案`
                );

                return {
                  generatedText: generationResult.generatedText,
                  textLength: generationResult.generatedText.length,
                  templateUsed: generationResult.templateUsed,
                  generationResult,
                };
              }
            );
          const generationResult = textGenerationResult.generationResult;
          onProgress("文案生成完成", "", true, "text_generation_complete");

          const processingTime = Date.now() - startTime;

          // 构造简化的WriterOutput
          const writerOutput: WriterOutput = {
            status: "success",
            content: {
              generatedText: generationResult.generatedText,
              usedTemplate: generationResult.templateUsed,
              iterations: 1,
            },
            processing_time: processingTime,
            metadata: {
              totalProcessingTime: processingTime,
              dataVersion: "1.0.0",
              llmCallCount: 1,
              timestamp: Date.now(),
              writerModuleVersion: "V6.1-Perspective",
              templateBased: true,
              templatePath: WriterModule.TEMPLATE_NAME,
              llmModel: SUPPORTED_MODELS.AIGATEWAY.GPT_4O,
            },
          };

          return writerOutput;
        } catch (error) {
          // 🚀 应用自描述协议优化错误信息展示
          const errorInfo = createSelfDescribingData(
            {
              errorType: "text_generation_error",
              message: error instanceof Error ? error.message : "未知错误",
              stage: "writer_execution",
              timestamp: new Date().toISOString(),
            },
            {
              title: "❌ 文案生成失败",
              color: "hsl(var(--color-error))",
            }
          );

          callProgressCallback(
            onProgress,
            "文案生成过程中发生错误",
            errorInfo,
            true,
            "text_generation_error"
          );

          throw error;
        }
      },
      { portraitText }
    );
  }

  /**
   * 流式文案生成 - 基于视角.md 的实现
   */
  private async streamingTextGeneration(
    portraitText: string,
    onProgress: (
      message: string,
      chunk: string,
      isComplete: boolean,
      stage: string
    ) => void
  ): Promise<GenerationResult> {
    try {
      // 构建基于视角.md 的 prompt
      const { systemPrompt, userPrompt } =
        this.buildPerspectivePrompt(portraitText);
      let accumulatedText = "";

      onProgress(
        "WriterModule Prompt",
        `System: ${systemPrompt}\n\nUser: ${userPrompt}`,
        true,
        "text_generation_prompt"
      );

      // 使用 AI Gateway GPT-4o 进行流式生成
      const streamGenerator = this.callLLMStream({
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: userPrompt,
          },
        ],
        temperature: 0.5, // 适中的创意程度
        top_p: 1.0,
        frequency_penalty: 0.0,
        presence_penalty: 0.0,
        max_tokens: 1024,
        stream: true,
      });

      // 🚀 简化的流式处理
      let chunkCount = 0;
      for await (const chunk of streamGenerator) {
        chunkCount++;
        if (chunkCount === 1) {
          // 🚀 立即显示AI正在思考的状态
          onProgress(
            "🤔 AI正在创作文案...",
            "🔄",
            false,
            "text_generation_content"
          );
        }

        const content = chunk.choices[0]?.delta?.content;
        if (content) {
          accumulatedText += content;

          // 🚀 第一次收到真正内容时，更新状态消息
          const statusMessage =
            accumulatedText.length === content.length
              ? "💡 AI开始生成文案..."
              : "AI文案创作中...";

          onProgress(statusMessage, content, false, "text_generation_content");
        }
      }

      // 发送完成事件
      onProgress("✅ AI文案创作完成", "💯", true, "text_generation_content");

      // 简化处理：直接使用生成的文本，无需复杂解析
      const cleanedText = this.cleanGeneratedText(accumulatedText);

      return {
        generatedText: cleanedText,
        templateUsed: WriterModule.TEMPLATE_NAME,
      };
    } catch (error) {
      console.error("WriterModule perspective generation failed:", error);
      throw error;
    }
  }

  /**
   * 输入验证 - 尽早报错退出原则
   */
  private validateInput(portraitText: string): void {
    if (!portraitText) {
      throw new Error(
        "人物画像文本不能为空。" +
          "原因：未提供有效的人物画像数据。" +
          "解决方案：确保深度分析模块正常执行并返回有效结果"
      );
    }

    if (typeof portraitText !== "string") {
      throw new Error(
        "人物画像文本必须是字符串类型。" +
          "原因：输入数据类型不正确。" +
          "解决方案：检查深度分析模块的输出格式"
      );
    }

    if (portraitText.trim().length === 0) {
      throw new Error(
        "人物画像文本不能为空字符串。" +
          "原因：深度分析结果为空。" +
          "解决方案：检查深度分析模块的执行状态"
      );
    }

    if (portraitText.length < 50) {
      throw new Error(
        `人物画像文本过短，至少需要50个字符，当前: ${portraitText.length}个。` +
          "原因：深度分析结果不完整。" +
          "解决方案：确保深度分析模块有足够的数据进行分析"
      );
    }

    if (portraitText.length > 5000) {
      throw new Error(
        `人物画像文本过长，最多支持5000个字符，当前: ${portraitText.length}个。` +
          "原因：深度分析结果过于冗长。" +
          "解决方案：检查深度分析模块的输出控制"
      );
    }
  }

  /**
   * 构建基于视角.md 的 prompt
   * 实现机灵鬼角色设定和用户 prompt 模板
   */
  private buildPerspectivePrompt(portraitText: string): {
    systemPrompt: string;
    userPrompt: string;
  } {
    // 基于视角.md 的 system prompt - 保持与文档一致
    const systemPrompt = `(require 'dash)

(defun 机灵鬼 ()
"街头智慧与学院知识兼备的小机灵鬼"
(list (经历 . (街头摸爬 求学苦读 跨界探索 阅历丰富))
(技能 . (多维分析 化繁为简 洞察本质 解决问题))
(表达 . (妙语连珠 深入浅出 一语中的 通俗易懂))))

(defun 视角之镜 (用户输入)
"用独特视角生成纯文本输出"
(let\* ((思考角度 (-> 用户输入
尺度转换
跨学科类比
极端情况
系统思维
反向思考
简化假设
历史视角
跳出框架))
(响应 (-> 思考角度
综合
独特视角
切入解答)))
(生成文本 用户输入 响应)))

(defun 生成文本 (用户输入 响应)
"输出优雅、凝练的纯文本段落"
)

(defun start ()
"机灵鬼, 启动!"
(let (system-role (机灵鬼))
))`;

    // 基于人物画像的 user prompt
    const userPrompt = `你有这样一位开发者老友：${portraitText}

运用你独特的视角来概括他的核心特质，并构造一个无主语的复杂长句来描述他，描述要有吸引力！`;

    return { systemPrompt, userPrompt };
  }

  /**
   * 清理生成的文本 - 保留基本清理逻辑
   */
  private cleanGeneratedText(text: string): string {
    return text
      .replace(/^["']|["']$/g, "") // 移除首尾引号
      .replace(/\n+/g, " ") // 合并换行
      .replace(/\s+/g, " ") // 合并空格
      .trim();
  }

  /**
   * 实现抽象方法 - 健康检查
   */
  protected async performHealthCheck(): Promise<boolean> {
    try {
      // 检查基本组件
      if (!this.llmClient) {
        return false;
      }

      // 测试 prompt 构建功能
      const mockPortraitText =
        "这是一位热爱编程的开发者，经常在GitHub上贡献代码，技术栈丰富，有良好的团队协作精神。";

      try {
        const { systemPrompt, userPrompt } =
          this.buildPerspectivePrompt(mockPortraitText);
        return systemPrompt.length > 0 && userPrompt.length > 0;
      } catch (error) {
        console.error("Prompt构建测试失败:", error);
        return false;
      }
    } catch {
      return false;
    }
  }

  /**
   * 获取配置摘要
   */
  protected getConfigSummary(): string {
    const defaultConfig = this.getDefaultLLMConfig();
    return `写作模块 (超时: ${this.config.timeout}ms, 提供商: ${defaultConfig.provider}, 模型: ${defaultConfig.model})`;
  }
}
