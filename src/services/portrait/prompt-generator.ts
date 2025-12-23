/**
 * Portrait Prompt Generator
 *
 * 基于 AI Portrait 分析数据动态生成高质量生图 Prompt。
 *
 * Flow:
 * 1. 输入 AI 分析数据（finalText, insightText, analyzerOutput）
 * 2. 调用 openai/gpt-4.1-nano 模型构造结构化生图 prompt
 * 3. 输出符合 Gemini 生图模型要求的 prompt
 */

import type {
  ILLMClient,
  ChatMessage,
  AIBriefConfig,
  TokenUsage,
} from "../llm-clients/clients";
import { LLMClientFactory, LLMClientError } from "../llm-clients/clients";

// =================================================================
// Types
// =================================================================

/**
 * AI 分析数据输入
 */
export interface PortraitAnalysisData {
  /** 优化后的最终文案 */
  finalText: string;
  /** 洞见分析文本 */
  insightText?: string;
  /** 12项分析结果 (JSON string or parsed array) */
  analyzerOutput?: string | AnalysisItem[];
}

/**
 * 分析项结构
 */
export interface AnalysisItem {
  name: string;
  value: string;
  source: string;
  usedLLM: boolean;
}

/**
 * Prompt 生成结果
 */
export interface PromptGenerationResult {
  /** 生成的生图 prompt */
  prompt: string;
  /** 处理时间（毫秒） */
  processingTime: number;
  /** 使用的模型 */
  model: string;
}

/**
 * Prompt Generator 配置
 */
export interface PromptGeneratorConfig {
  /** LLM 配置 */
  llmConfig: AIBriefConfig;
  /** 模型（已强制使用 openai/gpt-4.1-nano，此参数将被忽略） */
  model?: string;
  /** Temperature（默认 0.7） */
  temperature?: number;
  /** Max tokens（默认 2048） */
  maxTokens?: number;
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_MODEL = "openai/gpt-4.1-nano";
const DEFAULT_TEMPERATURE = 0.7;
const DEFAULT_MAX_TOKENS = 512; // 优化：只需要返回 JSON，减少 token 数量以加快响应速度
const PROMPT_GENERATION_TIMEOUT_MS = 25000; // 25秒超时，确保在 IoContext 30秒超时之前完成或失败

// 输入数据验证常量
const MIN_FINAL_TEXT_LENGTH = 10; // 最小长度：至少需要一些有意义的内容
const MAX_FINAL_TEXT_LENGTH = 10000; // 最大长度：防止过长的输入导致问题
const MAX_INSIGHT_TEXT_LENGTH = 5000; // 最大长度：insightText 应该相对简短

// =================================================================
// Prompt Generator
// =================================================================

/**
 * Portrait Prompt Generator
 *
 * 根据 AI Portrait 分析数据生成高质量生图 Prompt
 */
export class PortraitPromptGenerator {
  private readonly config: PromptGeneratorConfig;
  private readonly model: string;
  private readonly temperature: number;
  private readonly maxTokens: number;

  constructor(config: PromptGeneratorConfig) {
    this.config = config;
    // 强制使用 gpt5-nano 模型
    this.model = DEFAULT_MODEL;
    this.temperature = config.temperature ?? DEFAULT_TEMPERATURE;
    this.maxTokens = config.maxTokens ?? DEFAULT_MAX_TOKENS;
  }

  /**
   * 生成生图 Prompt
   */
  async generate(
    data: PortraitAnalysisData,
    locale: "en" | "zh" = "zh"
  ): Promise<PromptGenerationResult> {
    const startTime = Date.now();
    console.log(
      `[PromptGenerator] Starting prompt generation, locale: ${locale}`
    );

    // 验证输入数据
    this.validateInputData(data);

    // 第一步：使用简化的 prompt 获取电影和角色信息（JSON 格式）
    const userPrompt = this.buildUserPrompt(data, locale);
    const messages: ChatMessage[] = [{ role: "user", content: userPrompt }];

    // 创建超时控制器，确保在 IoContext 30秒超时之前完成
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => {
      timeoutController.abort();
    }, PROMPT_GENERATION_TIMEOUT_MS);

    try {
      // 使用流式响应来获取完整内容
      let accumulatedContent = "";
      let finalUsage: TokenUsage | null = null;
      let finalFinishReason: string | null = null;
      let finalModel: string | null = null;

      await LLMClientFactory.executeWithFallback(
        this.config.llmConfig,
        async (client: ILLMClient) => {
          // 检查超时
          if (timeoutController.signal.aborted) {
            throw new LLMClientError(
              `Prompt generation timeout after ${PROMPT_GENERATION_TIMEOUT_MS}ms`,
              this.config.llmConfig.llm.provider,
              "timeout",
              true
            );
          }

          // 使用流式响应，添加超时保护
          for await (const chunk of client.chatStream({
            messages,
            model: this.model,
            temperature: this.temperature,
            max_tokens: this.maxTokens,
            timeout: PROMPT_GENERATION_TIMEOUT_MS, // 传递超时参数给 LLM 客户端
          })) {
            // 检查超时
            if (timeoutController.signal.aborted) {
              throw new LLMClientError(
                `Prompt generation timeout after ${PROMPT_GENERATION_TIMEOUT_MS}ms`,
                this.config.llmConfig.llm.provider,
                "timeout",
                true
              );
            }
            // 累积内容（流式响应使用 delta.content）
            if (chunk.choices && chunk.choices.length > 0) {
              const content = chunk.choices[0]?.delta?.content;
              if (content) {
                accumulatedContent += content;
              }
            }

            // 记录 usage 信息（最后一个 chunk 通常包含完整的 usage）
            if (chunk.usage) {
              const usage = chunk.usage;
              finalUsage = {
                prompt_tokens: usage.prompt_tokens || 0,
                completion_tokens: usage.completion_tokens || 0,
                total_tokens: usage.total_tokens || 0,
              };
            }

            // 记录 finish_reason（最后一个 chunk 包含）
            if (chunk.choices && chunk.choices.length > 0) {
              const finishReason = chunk.choices[0]?.finish_reason;
              if (finishReason) {
                finalFinishReason = finishReason;
              }
            }

            // 记录 model
            if (chunk.model) {
              finalModel = chunk.model;
            }
          }
        }
      );

      // 清除超时定时器
      clearTimeout(timeoutId);

      const rawContent = accumulatedContent.trim();

      if (!rawContent) {
        throw new Error(
          `LLM returned empty response. Finish reason: ${
            finalFinishReason || "unknown"
          }`
        );
      }

      // 解析 JSON 响应
      let movieRoleData: { movie: string; role: string; description: string };
      try {
        // 尝试提取 JSON（可能包含 markdown 代码块或其他格式）
        const jsonMatch = rawContent.match(
          /\{[\s\S]*"movie"[\s\S]*"role"[\s\S]*"description"[\s\S]*\}/
        );
        const jsonText = jsonMatch ? jsonMatch[0] : rawContent;
        movieRoleData = JSON.parse(jsonText);

        if (
          !movieRoleData.movie ||
          !movieRoleData.role ||
          !movieRoleData.description
        ) {
          throw new Error(
            "JSON response missing required fields: movie or role or description"
          );
        }
      } catch (parseError) {
        console.error(
          `[PromptGenerator] Failed to parse JSON response: ${rawContent}`
        );
        throw new Error(
          `Failed to parse LLM response as JSON: ${
            parseError instanceof Error
              ? parseError.message
              : String(parseError)
          }`
        );
      }

      // 第二步：在代码中填充最终的 prompt 模板
      const generatedPrompt = this.buildFinalPrompt(
        movieRoleData.movie,
        movieRoleData.role,
        movieRoleData.description,
        locale
      );

      const processingTime = Date.now() - startTime;
      const totalTokens: number | string = finalUsage
        ? (finalUsage as TokenUsage).total_tokens
        : "N/A";
      console.log(
        `[PromptGenerator] Prompt generated successfully in ${processingTime}ms, ` +
          `tokens: ${totalTokens}, ` +
          `movie="${movieRoleData.movie}", role="${movieRoleData.role}", ` +
          `prompt_length=${generatedPrompt.length}`
      );

      return {
        prompt: generatedPrompt,
        processingTime,
        model: finalModel || this.model,
      };
    } catch (error) {
      // 清除超时定时器（如果还在运行）
      clearTimeout(timeoutId);

      // 检查是否是超时错误
      if (timeoutController.signal.aborted) {
        const elapsed = Date.now() - startTime;
        console.error(
          `[PromptGenerator] Prompt generation timeout after ${elapsed}ms (limit: ${PROMPT_GENERATION_TIMEOUT_MS}ms)`
        );
        throw new LLMClientError(
          `Prompt generation timeout after ${PROMPT_GENERATION_TIMEOUT_MS}ms`,
          this.config.llmConfig.llm.provider,
          "timeout",
          true
        );
      }

      console.error(
        `[PromptGenerator] Failed to generate prompt: ` +
          `error=${error instanceof Error ? error.message : String(error)}, ` +
          `stack=${error instanceof Error ? error.stack : "N/A"}`
      );

      if (error instanceof LLMClientError) {
        throw error;
      }

      throw new LLMClientError(
        `Prompt generation failed: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
        this.config.llmConfig.llm.provider,
        "prompt_generation_error",
        false
      );
    }
  }

  /**
   * 验证输入数据
   *
   * 在调用 LLM 之前验证输入数据的有效性和完整性
   */
  private validateInputData(data: PortraitAnalysisData): void {
    // 验证 finalText（必需字段）
    if (!data.finalText || typeof data.finalText !== "string") {
      throw new LLMClientError(
        "finalText is required and must be a string",
        this.config.llmConfig.llm.provider,
        "validation_failed",
        false
      );
    }

    const trimmedFinalText = data.finalText.trim();
    if (trimmedFinalText.length === 0) {
      throw new LLMClientError(
        "finalText cannot be empty or contain only whitespace",
        this.config.llmConfig.llm.provider,
        "validation_failed",
        false
      );
    }

    if (trimmedFinalText.length < MIN_FINAL_TEXT_LENGTH) {
      throw new LLMClientError(
        `finalText is too short (minimum ${MIN_FINAL_TEXT_LENGTH} characters, got ${trimmedFinalText.length})`,
        this.config.llmConfig.llm.provider,
        "validation_failed",
        false
      );
    }

    if (trimmedFinalText.length > MAX_FINAL_TEXT_LENGTH) {
      console.warn(
        `[PromptGenerator] finalText is very long (${trimmedFinalText.length} characters), ` +
          `may cause issues. Maximum recommended: ${MAX_FINAL_TEXT_LENGTH}`
      );
      // 不抛出错误，只记录警告，允许继续处理
    }

    // 验证 insightText（可选字段）
    if (data.insightText !== undefined && data.insightText !== null) {
      if (typeof data.insightText !== "string") {
        throw new LLMClientError(
          "insightText must be a string if provided",
          this.config.llmConfig.llm.provider,
          "validation_failed",
          false
        );
      }

      const trimmedInsightText = data.insightText.trim();
      if (trimmedInsightText.length === 0) {
        // 如果 insightText 为空字符串，记录警告但不修改原始数据
        // buildUserPrompt 会检查 data.insightText 是否存在且非空
        console.warn(
          "[PromptGenerator] insightText is empty, it will be ignored in prompt generation"
        );
      } else if (trimmedInsightText.length > MAX_INSIGHT_TEXT_LENGTH) {
        console.warn(
          `[PromptGenerator] insightText is very long (${trimmedInsightText.length} characters), ` +
            `may cause issues. Maximum recommended: ${MAX_INSIGHT_TEXT_LENGTH}`
        );
        // 不抛出错误，只记录警告，允许继续处理
      }
    }

    // 验证 analyzerOutput（可选字段）
    if (data.analyzerOutput !== undefined && data.analyzerOutput !== null) {
      if (typeof data.analyzerOutput === "string") {
        // 如果是字符串，尝试解析为 JSON
        try {
          const parsed = JSON.parse(data.analyzerOutput);
          // 验证解析后的结构
          if (!Array.isArray(parsed)) {
            throw new LLMClientError(
              "analyzerOutput must be a JSON array if provided as string",
              this.config.llmConfig.llm.provider,
              "validation_failed",
              false
            );
          }
          // 验证数组中的每个元素是否符合 AnalysisItem 结构
          for (const item of parsed) {
            if (
              typeof item !== "object" ||
              !item.name ||
              !item.value ||
              typeof item.name !== "string" ||
              typeof item.value !== "string"
            ) {
              throw new LLMClientError(
                "analyzerOutput array items must have 'name' and 'value' string fields",
                this.config.llmConfig.llm.provider,
                "validation_failed",
                false
              );
            }
          }
        } catch (parseError) {
          if (parseError instanceof LLMClientError) {
            throw parseError;
          }
          throw new LLMClientError(
            `analyzerOutput is not valid JSON: ${
              parseError instanceof Error
                ? parseError.message
                : String(parseError)
            }`,
            this.config.llmConfig.llm.provider,
            "validation_failed",
            false
          );
        }
      } else if (Array.isArray(data.analyzerOutput)) {
        // 如果是数组，验证结构
        for (const item of data.analyzerOutput) {
          if (
            typeof item !== "object" ||
            !item.name ||
            !item.value ||
            typeof item.name !== "string" ||
            typeof item.value !== "string"
          ) {
            throw new LLMClientError(
              "analyzerOutput array items must have 'name' and 'value' string fields",
              this.config.llmConfig.llm.provider,
              "validation_failed",
              false
            );
          }
        }
      } else {
        throw new LLMClientError(
          "analyzerOutput must be a string or an array if provided",
          this.config.llmConfig.llm.provider,
          "validation_failed",
          false
        );
      }
    }

    console.log(
      `[PromptGenerator] Input data validation passed: ` +
        `finalText length: ${trimmedFinalText.length}, ` +
        `insightText: ${
          data.insightText
            ? `present (${data.insightText.trim().length} chars)`
            : "not provided"
        }, ` +
        `analyzerOutput: ${data.analyzerOutput ? "present" : "not provided"}`
    );
  }

  /**
   * 构建 User Prompt
   */
  private buildUserPrompt(
    data: PortraitAnalysisData,
    locale: "en" | "zh" = "zh"
  ): string {
    const parts: string[] = [];

    parts.push(
      `分析下面这份对一个开发者的 GitHub 行为数据的洞察结果，利用你的知识库检索与该开发者有相似之处的电影/小说角色，并输出电影/小说名称、角色名称、一句原著中关于该角色的经典描写或台词，以json格式输出。`
    );

    parts.push(`\n-------------\n`);

    // 洞察（只有当 insightText 存在且非空时才包含）
    if (data.insightText && data.insightText.trim().length > 0) {
      parts.push(`【洞察】`);
      parts.push(data.insightText.trim());
      parts.push(`\n`);
    }

    parts.push(`--------------\n`);

    // JSON 输出模板
    parts.push(`【json 输出模板】`);
    parts.push(`{
  "movie": "电影名称",
  "role": "角色名称",
  "description":"经典描述或台词"
}`);

    parts.push(`\n-----------------\n`);

    // 根据语言配置替换"使用中文"为"使用英文"
    const languageInstruction = locale === "en" ? "使用英文" : "使用中文";
    parts.push(
      `直接输出填充之后的 json 数据，不要有任何前缀说明，${languageInstruction}`
    );

    return parts.join("\n");
  }

  /**
   * 构建最终的生图 Prompt
   */
  private buildFinalPrompt(
    movie: string,
    role: string,
    description: string,
    locale: "en" | "zh" = "zh"
  ): string {
    const textInstruction =
      locale === "zh" ? "请生成中文文字" : "Please generate text in English";

    return `请为电影/小说《${movie}》中的著名角色【${role}】设计一张高品质的3D 竖版海报，需要先检索电影/小说信息和著名的片段场景。

首先，请利用你的知识库检索这个电影的内容，找出一个包含目标角色的最具代表性的名场面或核心地点。在画面中央，将这个场景构建为一个精致的轴侧视角3D微缩模型。风格要采用梦工厂动画那种细腻、柔和的渲染风格。你需要还原当时的建筑细节、人物动态以及环境氛围，无论是暴风雨还是宁静的午后，都要自然地融合在模型的光影里。

关于背景，不要使用简单的纯白底。请在模型周围营造一种带有淡淡水墨晕染和流动光雾的虚空环境，色调雅致，让画面看起来有呼吸感和纵深感，衬托出中央模型的珍贵。

最后是底部的排版，${textInstruction}。居中写上角色名称【${role}】，字体要有与原著风格匹配的设计感。在名称下方，排版描述或台词【${description}】，字体使用优雅的衬线体。整体布局要像一个高级的博物馆藏品铭牌那样精致平衡。

直接输出图片，不要有任何前置说明`;
  }
}

/**
 * 创建 Prompt Generator 实例
 */
export function createPromptGenerator(
  config: PromptGeneratorConfig
): PortraitPromptGenerator {
  return new PortraitPromptGenerator(config);
}
