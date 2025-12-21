/**
 * Portrait Prompt Generator
 *
 * 基于 AI Portrait 分析数据动态生成高质量生图 Prompt。
 *
 * Flow:
 * 1. 输入 AI 分析数据（finalText, portraitText, insightText, analyzerOutput）
 * 2. 调用 openai/gpt-5-nano 模型构造结构化生图 prompt
 * 3. 输出符合 Gemini 生图模型要求的 prompt
 */

import type {
  ILLMClient,
  ChatMessage,
  AIBriefConfig,
} from "../llm-clients/clients";
import { LLMClientFactory, LLMClientError } from "../llm-clients/clients";

// =================================================================
// Types
// =================================================================

/**
 * AI 分析数据输入
 */
export interface PortraitAnalysisData {
  /** 开发者用户名 */
  username: string;
  /** 优化后的最终文案 */
  finalText: string;
  /** 凝视画像文本 */
  portraitText?: string;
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
  /** 模型（已强制使用 openai/gpt-5-nano，此参数将被忽略） */
  model?: string;
  /** Temperature（默认 0.7） */
  temperature?: number;
  /** Max tokens（默认 2048） */
  maxTokens?: number;
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_MODEL = "openai/gpt-5-nano";
const DEFAULT_TEMPERATURE = 0.7;
const DEFAULT_MAX_TOKENS = 8192; // 增加 max_tokens，流式响应可以处理更大的输出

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
  async generate(data: PortraitAnalysisData): Promise<PromptGenerationResult> {
    const startTime = Date.now();
    console.log(
      `[PromptGenerator] Starting prompt generation for user: ${data.username}`
    );

    // 构建 User Prompt
    const userPrompt = this.buildUserPrompt(data);

    // 调用 LLM
    const messages: ChatMessage[] = [{ role: "user", content: userPrompt }];

    try {
      // 使用流式响应来获取完整内容，避免 token 限制导致内容丢失
      let accumulatedContent = "";
      let finalUsage: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
      } | null = null;
      let finalFinishReason: string | null = null;
      let finalModel: string | null = null;

      await LLMClientFactory.executeWithFallback(
        this.config.llmConfig,
        async (client: ILLMClient) => {
          // 使用流式响应
          for await (const chunk of client.chatStream({
            messages,
            model: this.model,
            temperature: this.temperature,
            max_tokens: this.maxTokens,
          })) {
            // 累积内容（流式响应使用 delta.content）
            if (chunk.choices && chunk.choices.length > 0) {
              const content = chunk.choices[0]?.delta?.content;
              if (content) {
                accumulatedContent += content;
              }
            }

            // 记录 usage 信息（最后一个 chunk 通常包含完整的 usage）
            if (chunk.usage) {
              finalUsage = {
                prompt_tokens: chunk.usage.prompt_tokens || 0,
                completion_tokens: chunk.usage.completion_tokens || 0,
                total_tokens: chunk.usage.total_tokens || 0,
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

      // 构建响应对象（兼容原有代码）
      const response = {
        choices: [
          {
            message: {
              content: accumulatedContent,
              role: "assistant",
            },
            finish_reason: finalFinishReason || null,
          },
        ],
        usage: finalUsage || {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
        },
        model: finalModel || this.model,
      };

      const choice = response.choices[0];
      const rawContent = choice?.message?.content || "";
      let generatedPrompt = rawContent.trim();

      // 截断到"精致平衡。"位置（如果存在）
      // 期望的prompt只输出到"精致平衡。"，后面的内容（角色称谓和台词示例）不应该包含在最终prompt中
      const endMarker = "精致平衡。";
      const endIndex = generatedPrompt.indexOf(endMarker);
      if (endIndex !== -1) {
        // 找到结束标记，截断到该位置（包含结束标记）
        generatedPrompt = generatedPrompt
          .substring(0, endIndex + endMarker.length)
          .trim();
      }

      // 检查是否因为 token 限制导致截断
      if (choice?.finish_reason === "length") {
        console.warn(
          `[PromptGenerator] Response truncated due to token limit: ` +
            `max_tokens=${this.maxTokens}, ` +
            `completion_tokens=${response.usage?.completion_tokens || 0}, ` +
            `content_length=${generatedPrompt?.length || 0}`
        );

        // 如果 content 为空但 completion_tokens > 0，说明可能是 API 问题
        if (!generatedPrompt && (response.usage?.completion_tokens || 0) > 0) {
          throw new Error(
            `Response was truncated at token limit (${this.maxTokens}), but content is empty. ` +
              `This may indicate an API issue. Please try reducing prompt length or increasing max_tokens.`
          );
        }

        // 如果有部分内容，至少返回它
        if (generatedPrompt) {
          console.warn(
            `[PromptGenerator] Returning truncated response (${generatedPrompt.length} chars). ` +
              `Consider increasing max_tokens or reducing input prompt length.`
          );
        }
      }

      if (!generatedPrompt) {
        console.error(
          `[PromptGenerator] Empty response detected: ` +
            `response=${JSON.stringify(response)}, ` +
            `choices[0]=${JSON.stringify(choice)}, ` +
            `message=${JSON.stringify(choice?.message)}, ` +
            `finish_reason=${choice?.finish_reason}`
        );
        throw new Error(
          `LLM returned empty response. ` +
            `Finish reason: ${choice?.finish_reason || "unknown"}, ` +
            `Completion tokens: ${response.usage?.completion_tokens || 0}`
        );
      }

      const processingTime = Date.now() - startTime;
      console.log(
        `[PromptGenerator] Prompt generated successfully in ${processingTime}ms, ` +
          `tokens: ${response.usage?.total_tokens || "N/A"}, ` +
          `prompt_length=${generatedPrompt.length}`
      );

      return {
        prompt: generatedPrompt,
        processingTime,
        model: response.model || this.model,
      };
    } catch (error) {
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
   * 构建 User Prompt
   */
  private buildUserPrompt(data: PortraitAnalysisData): string {
    const parts: string[] = [];

    parts.push(
      `我有一份对 GitHub 用户 ${data.username} 的分析数据，包含分析、凝视、洞察、画像四部分内容，请认真阅读这份数据，并利用你的知识库检索与该用户有相似之处的电影角色，并基于相关信息填充给出的prompt 文本模板，最终将填充了信息的prompt输出。`
    );

    parts.push(`\n-------------\n`);

    // 最终画像
    if (data.finalText) {
      parts.push(`【最终画像】`);
      parts.push(data.finalText);
      parts.push(`\n`);
    }

    // 凝视
    if (data.portraitText) {
      parts.push(`【凝视】`);
      parts.push(data.portraitText);
      parts.push(`\n`);
    }

    // 洞察
    if (data.insightText) {
      parts.push(`【洞察】`);
      parts.push(data.insightText);
      parts.push(`\n`);
    }

    // 分析
    const analyzerText = this.formatAnalyzerOutput(data.analyzerOutput);
    if (analyzerText) {
      parts.push(`【分析】`);
      parts.push(analyzerText);
      parts.push(`\n`);
    }

    parts.push(`--------------\n`);

    // Prompt 模板
    parts.push(`【prompt 模板】`);
    parts.push(`请为电影《xxx》中的著名角色【yyy】设计一张高品质的3D 竖版海报，需要先检索影视剧/小说信息和著名的片段场景。

首先，请利用你的知识库检索这个电影的内容，找出一个包含目标角色的最具代表性的名场面或核心地点。在画面中央，将这个场景构建为一个精致的轴侧视角3D微缩模型。风格要采用梦工厂动画那种细腻、柔和的渲染风格。你需要还原当时的建筑细节、人物动态以及环境氛围，无论是暴风雨还是宁静的午后，都要自然地融合在模型的光影里。

关于背景，不要使用简单的纯白底。请在模型周围营造一种带有淡淡水墨晕染和流动光雾的虚空环境，色调雅致，让画面看起来有呼吸感和纵深感，衬托出中央模型的珍贵。

最后是底部的排版，请生成中文文字。居中写上角色最广为人知的称谓， 并用冒号拼接字符"${data.username}"，字体要有与原著风格匹配的设计感。在称谓下方，自动检索并排版一句原著中关于该角色的经典描写或台词，字体使用优雅的衬线体。整体布局要像一个高级的博物馆藏品铭牌那样精致平衡。

【重要提示】请只输出填充后的prompt文本，输出到"精致平衡。"结束即可，不要包含任何示例或额外的说明文字。`);

    return parts.join("\n");
  }

  /**
   * 格式化分析输出
   */
  private formatAnalyzerOutput(
    analyzerOutput?: string | AnalysisItem[]
  ): string {
    if (!analyzerOutput) {
      return "";
    }

    let items: AnalysisItem[] | null = null;

    if (typeof analyzerOutput === "string") {
      try {
        const parsed = JSON.parse(analyzerOutput);
        // Ensure parsed result is an array
        if (Array.isArray(parsed)) {
          items = parsed;
        } else {
          // If not an array, return the original string
          return analyzerOutput;
        }
      } catch {
        return analyzerOutput;
      }
    } else {
      // If it's already an array, use it directly
      if (Array.isArray(analyzerOutput)) {
        items = analyzerOutput;
      } else {
        return "";
      }
    }

    // Safety check: ensure items is an array before mapping
    if (!items || !Array.isArray(items)) {
      return "";
    }

    // Filter out null/undefined items and format
    return items
      .filter((item) => item && typeof item === "object" && item.name && item.value)
      .map((item) => `${item.name}: ${item.value}`)
      .join("\n");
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
