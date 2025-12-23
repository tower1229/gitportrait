/**
 * Portrait Prompt Generator
 *
 * 基于 AI Portrait 分析数据动态生成高质量生图 Prompt。
 *
 * Flow:
 * 1. 输入 AI 分析数据（finalText, insightText, analyzerOutput）
 * 2. 调用 openai/gpt-5-nano 模型构造结构化生图 prompt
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
  async generate(
    data: PortraitAnalysisData,
    locale: "en" | "zh" = "zh"
  ): Promise<PromptGenerationResult> {
    const startTime = Date.now();
    console.log(
      `[PromptGenerator] Starting prompt generation, locale: ${locale}`
    );

    // 第一步：使用简化的 prompt 获取电影和角色信息（JSON 格式）
    const userPrompt = this.buildUserPrompt(data, locale);
    const messages: ChatMessage[] = [{ role: "user", content: userPrompt }];

    try {
      // 使用流式响应来获取完整内容
      let accumulatedContent = "";
      let finalUsage: TokenUsage | null = null;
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

      const rawContent = accumulatedContent.trim();

      if (!rawContent) {
        throw new Error(
          `LLM returned empty response. Finish reason: ${
            finalFinishReason || "unknown"
          }`
        );
      }

      // 解析 JSON 响应
      let movieRoleData: { movie: string; role: string };
      try {
        // 尝试提取 JSON（可能包含 markdown 代码块或其他格式）
        const jsonMatch = rawContent.match(
          /\{[\s\S]*"movie"[\s\S]*"role"[\s\S]*\}/
        );
        const jsonText = jsonMatch ? jsonMatch[0] : rawContent;
        movieRoleData = JSON.parse(jsonText);

        if (!movieRoleData.movie || !movieRoleData.role) {
          throw new Error(
            "JSON response missing required fields: movie or role"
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
  private buildUserPrompt(
    data: PortraitAnalysisData,
    locale: "en" | "zh" = "zh"
  ): string {
    const parts: string[] = [];

    parts.push(
      `分析下面这份对一个开发者的 GitHub 行为数据的洞察结果，利用你的知识库检索与该开发者有相似之处的影视剧/小说角色，并输出电影/小说名称、角色名称、一句原著中关于该角色的经典描写或台词，以json格式输出。`
    );

    parts.push(`\n-------------\n`);

    // 洞察
    if (data.insightText) {
      parts.push(`【洞察】`);
      parts.push(data.insightText);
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
    locale: "en" | "zh" = "zh"
  ): string {
    const textInstruction =
      locale === "zh" ? "请生成中文文字" : "Please generate text in English";

    return `请为影视剧/小说《${movie}》中的著名角色【${role}】设计一张高品质的3D 竖版海报，需要先检索影视剧/小说信息和著名的片段场景。

首先，请利用你的知识库检索这个电影的内容，找出一个包含目标角色的最具代表性的名场面或核心地点。在画面中央，将这个场景构建为一个精致的轴侧视角3D微缩模型。风格要采用梦工厂动画那种细腻、柔和的渲染风格。你需要还原当时的建筑细节、人物动态以及环境氛围，无论是暴风雨还是宁静的午后，都要自然地融合在模型的光影里。

关于背景，不要使用简单的纯白底。请在模型周围营造一种带有淡淡水墨晕染和流动光雾的虚空环境，色调雅致，让画面看起来有呼吸感和纵深感，衬托出中央模型的珍贵。

最后是底部的排版，${textInstruction}。居中写上角色最广为人知的称谓，字体要有与原著风格匹配的设计感。在称谓下方，自动检索并排版一句原著中关于该角色的经典描写或台词，字体使用优雅的衬线体。整体布局要像一个高级的博物馆藏品铭牌那样精致平衡。`;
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
      .filter(
        (item) => item && typeof item === "object" && item.name && item.value
      )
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
