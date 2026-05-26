/**
 * Portrait Prompt Generator
 *
 * 基于 AI Portrait 分析数据动态生成高质量生图 Prompt。
 *
 * Flow:
 * 1. 输入 AI 分析数据（portraitText, analyzerOutput）
 * 2. 调用 DeepSeek Flash 模型构造结构化生图 prompt（JSON）
 * 3. 输出符合 Gemini 生图模型要求的 prompt
 */

import type {
  ILLMClient,
  ChatMessage,
  AIBriefConfig,
  TokenUsage,
} from "../llm-clients/clients";
import { LLMClientFactory, LLMClientError } from "../llm-clients/clients";
import { DEFAULT_CONFIG } from "../llm-clients/clients/types";
import { resolveThinkingForStage } from "@/shared/constants/ai-models";

// =================================================================
// Types
// =================================================================

/**
 * AI 分析数据输入
 */
export interface PortraitAnalysisData {
  /** 凝视画像文本 */
  portraitText?: string;
  /** 多维分析结果 (JSON string or parsed array) */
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
  /** 影视/小说名称（LLM 返回的原始信息） */
  movieWork: string;
  /** 角色名称（LLM 返回的原始信息） */
  movieRole: string;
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
  /** Flash model for JSON prompt extraction */
  model?: string;
  /** Temperature（默认 0.7） */
  temperature?: number;
  /** Max tokens（默认 2048） */
  maxTokens?: number;
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_MODEL = DEFAULT_CONFIG.DEEPSEEK_MODEL_FLASH;
const DEFAULT_TEMPERATURE = 0.7;
const DEFAULT_MAX_TOKENS = 512; // 优化：只需要返回 JSON，减少 token 数量以加快响应速度
const PROMPT_GENERATION_TIMEOUT_MS = 25000; // 25秒超时，确保在 IoContext 30秒超时之前完成或失败

// 输入数据验证常量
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
    this.model = config.model || DEFAULT_MODEL;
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
    const messages: ChatMessage[] = [
      {
        role: "system",
        content: `你擅长从人物内在结构出发，
将现实中的人格画像，
类比到电影或小说中的具体角色。
你优先选择最具代表性的单一角色，
而不是罗列多个相似选项。
`,
      },
      { role: "user", content: userPrompt },
    ];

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
            timeout: PROMPT_GENERATION_TIMEOUT_MS,
            thinking: resolveThinkingForStage("promptJson"),
            response_format: { type: "json_object" },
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
      let movieRoleData: { work: string; role: string };
      try {
        // 尝试提取 JSON（可能包含 markdown 代码块或其他格式）
        const jsonMatch = rawContent.match(
          /\{[\s\S]*"work"[\s\S]*"role"[\s\S]*\}/
        );
        const jsonText = jsonMatch ? jsonMatch[0] : rawContent;
        movieRoleData = JSON.parse(jsonText);

        if (!movieRoleData.work || !movieRoleData.role) {
          throw new Error(
            "JSON response missing required fields: work or role"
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
        movieRoleData.work,
        movieRoleData.role,
        locale
      );

      const processingTime = Date.now() - startTime;
      const totalTokens: number | string = finalUsage
        ? (finalUsage as TokenUsage).total_tokens
        : "N/A";
      console.log(
        `[PromptGenerator] Prompt generated successfully in ${processingTime}ms, ` +
          `tokens: ${totalTokens}, ` +
          `work="${movieRoleData.work}", role="${movieRoleData.role}", ` +
          `prompt_length=${generatedPrompt.length}`
      );

      return {
        prompt: generatedPrompt,
        movieWork: movieRoleData.work,
        movieRole: movieRoleData.role,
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
    // 验证 portraitText（可选字段）
    if (data.portraitText !== undefined && data.portraitText !== null) {
      if (typeof data.portraitText !== "string") {
        throw new LLMClientError(
          "portraitText must be a string if provided",
          this.config.llmConfig.llm.provider,
          "validation_failed",
          false
        );
      }

      const trimmedPortraitText = data.portraitText.trim();
      if (trimmedPortraitText.length === 0) {
        // 如果 portraitText 为空字符串，记录警告但不修改原始数据
        // buildUserPrompt 会检查 data.portraitText 是否存在且非空
        console.warn(
          "[PromptGenerator] portraitText is empty, it will be ignored in prompt generation"
        );
      } else if (trimmedPortraitText.length > MAX_INSIGHT_TEXT_LENGTH) {
        console.warn(
          `[PromptGenerator] portraitText is very long (${trimmedPortraitText.length} characters), ` +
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
        `portraitText: ${
          data.portraitText
            ? `present (${data.portraitText.trim().length} chars)`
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
    const languageInstruction = locale === "en" ? "英文" : "中文";
    parts.push(
      `下面是一份对某位开发者的凝视画像。

请完成一件事：
联想【一个】电影或小说角色，并输出 JSON，格式如下：
{
  "work": "${languageInstruction}作品名称",
  "role": "${languageInstruction}角色名称"
}

要求：
- 不是表层相似（职业、情节）
- 只基于内在动机、冲突和气质
- 不要列出多个候选

凝视画像如下：
`
    );

    // 凝视画像（只有当 portraitText 存在且非空时才包含）
    if (data.portraitText && data.portraitText.trim().length > 0) {
      parts.push(data.portraitText.trim());
    }

    return parts.join("\n");
  }

  /**
   * 构建最终的生图 Prompt
   *
   * @public 允许 ImageService 在运行时根据 work 和 role 生成 prompt
   */
  public buildFinalPrompt(
    work: string,
    role: string,
    locale: "en" | "zh" = "zh"
  ): string {
    // const textInstruction =
    //   locale === "zh" ? "请生成中文文字" : "Please generate text in English";

    return `请为电影/小说《${work}》中的著名角色【${role}】设计一张高品质的3D 海报，宽高比为1:1，需要先检索电影/小说信息和著名的片段场景。

首先，请利用你的知识库检索这个电影的内容，找出一个包含目标角色的最具代表性的名场面或核心地点。在画面中央，将这个场景构建为一个精致的轴侧视角3D微缩模型。风格要采用梦工厂动画那种细腻、柔和的渲染风格。你需要还原当时的建筑细节、人物动态以及环境氛围，无论是暴风雨还是宁静的午后，都要自然地融合在模型的光影里。

关于背景，不要使用简单的纯白底。请在模型周围营造一种带有淡淡水墨晕染和流动光雾的虚空环境，色调雅致，让画面看起来有呼吸感和纵深感，衬托出中央模型的珍贵。

最后是底部的排版。居中写上角色名称【${role}】，字体要有与原著风格匹配的设计感。在名称下方，排版作品名称《${work}》，字体使用优雅的衬线体。整体布局要像一个高级的博物馆藏品铭牌那样精致平衡。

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
