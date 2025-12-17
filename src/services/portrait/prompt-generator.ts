/**
 * Portrait Prompt Generator
 *
 * 基于 AI Portrait 分析数据动态生成高质量生图 Prompt。
 *
 * Flow:
 * 1. 输入 AI 分析数据（finalText, portraitText, insightText, analyzerOutput）
 * 2. 调用快速响应 LLM（GPT-4o-mini）构造结构化生图 prompt
 * 3. 输出符合 Gemini 生图模型要求的 prompt
 */

import type { ILLMClient, ChatMessage, AIBriefConfig } from "../llm-clients/clients";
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
  /** 模型（默认 gpt-4o-mini） */
  model?: string;
  /** Temperature（默认 0.7） */
  temperature?: number;
  /** Max tokens（默认 1024） */
  maxTokens?: number;
}

// =================================================================
// Constants
// =================================================================

const DEFAULT_MODEL = "gpt-4o-mini";
const DEFAULT_TEMPERATURE = 0.7;
const DEFAULT_MAX_TOKENS = 1024;

/**
 * System Prompt - 指导 LLM 生成高质量生图 prompt
 */
const SYSTEM_PROMPT = `你是一位专业的 AI 绘图 Prompt 工程师，擅长将开发者画像描述转化为高品质的 3D 海报生成指令。

你的任务是根据开发者的 AI 分析数据，生成一份结构化的生图 Prompt。

## 输出格式要求

直接输出生图 Prompt，不要有任何前缀说明或 markdown 格式。Prompt 必须包含以下结构：

1. **主题描述**：为这位开发者设计一张高品质的 3D 微缩场景海报
2. **场景构思**：根据开发者特质构思一个最能体现其核心特征的场景（可以是：工作室、实验室、代码空间、数字世界等）
3. **视觉风格**：
   - 轴侧视角（isometric）3D 微缩模型
   - 梦工厂动画风格，细腻、柔和的渲染
   - 还原场景细节、人物动态、环境氛围
4. **背景处理**：淡淡水墨晕染 + 流动光雾的虚空环境，色调雅致，有呼吸感和纵深感
5. **底部排版**：
   - 居中写上开发者 ID（用户名）
   - 下方一句代表性的特征描述或座右铭

## 注意事项

- 根据开发者的技术栈、编程风格、活跃模式等特征来构思场景
- 场景要有创意，能体现开发者的个性
- 保持 Prompt 简洁但信息完整，约 200-400 字
- 使用中文输出`;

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
  async generate(data: PortraitAnalysisData): Promise<PromptGenerationResult> {
    const startTime = Date.now();
    console.log(`[PromptGenerator] Starting prompt generation for user: ${data.username}`);

    // 构建 User Prompt
    const userPrompt = this.buildUserPrompt(data);

    // 调用 LLM
    const messages: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ];

    try {
      const response = await LLMClientFactory.executeWithFallback(
        this.config.llmConfig,
        async (client: ILLMClient) => {
          return client.chat({
            messages,
            model: this.model,
            temperature: this.temperature,
            max_tokens: this.maxTokens,
          });
        }
      );

      const generatedPrompt = response.choices[0]?.message?.content?.trim();
      if (!generatedPrompt) {
        throw new Error("LLM returned empty response");
      }

      const processingTime = Date.now() - startTime;
      console.log(
        `[PromptGenerator] Prompt generated successfully in ${processingTime}ms, ` +
        `tokens: ${response.usage?.total_tokens || "N/A"}`
      );

      return {
        prompt: generatedPrompt,
        processingTime,
        model: response.model || this.model,
      };
    } catch (error) {
      console.error("[PromptGenerator] Failed to generate prompt:", error);

      if (error instanceof LLMClientError) {
        throw error;
      }

      throw new LLMClientError(
        `Prompt generation failed: ${error instanceof Error ? error.message : "Unknown error"}`,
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

    // 基本信息
    parts.push(`## 开发者信息`);
    parts.push(`- 用户名：${data.username}`);

    // AI 最终文案
    if (data.finalText) {
      parts.push(`\n## 开发者画像描述`);
      parts.push(data.finalText);
    }

    // 凝视画像（更详细的人物分析）
    if (data.portraitText) {
      parts.push(`\n## 深度画像分析`);
      parts.push(data.portraitText);
    }

    // 洞见分析（数据洞察）
    if (data.insightText) {
      parts.push(`\n## 数据洞见`);
      parts.push(data.insightText);
    }

    // 结构化分析项（提取关键特征）
    const keyFeatures = this.extractKeyFeatures(data.analyzerOutput);
    if (keyFeatures.length > 0) {
      parts.push(`\n## 关键特征`);
      parts.push(keyFeatures.join("\n"));
    }

    parts.push(`\n请根据以上信息，生成一份高品质的 3D 海报生图 Prompt。`);

    return parts.join("\n");
  }

  /**
   * 从分析结果中提取关键特征
   */
  private extractKeyFeatures(analyzerOutput?: string | AnalysisItem[]): string[] {
    if (!analyzerOutput) {
      return [];
    }

    let items: AnalysisItem[];

    if (typeof analyzerOutput === "string") {
      try {
        items = JSON.parse(analyzerOutput);
      } catch {
        return [];
      }
    } else {
      items = analyzerOutput;
    }

    if (!Array.isArray(items)) {
      return [];
    }

    // 提取关键特征
    const features: string[] = [];
    const keyNames = [
      "project_type",
      "tech_stack_list",
      "active_hours",
      "commit_activity_type",
      "language_diversity",
    ];

    for (const item of items) {
      if (keyNames.includes(item.name) && item.value) {
        const label = this.getFeatureLabel(item.name);
        features.push(`- ${label}：${item.value}`);
      }
    }

    return features;
  }

  /**
   * 获取特征标签
   */
  private getFeatureLabel(name: string): string {
    const labels: Record<string, string> = {
      project_type: "项目类型",
      tech_stack_list: "技术栈",
      active_hours: "活跃时段",
      commit_activity_type: "提交模式",
      language_diversity: "语言多样性",
    };
    return labels[name] || name;
  }
}

/**
 * 创建 Prompt Generator 实例
 */
export function createPromptGenerator(config: PromptGeneratorConfig): PortraitPromptGenerator {
  return new PortraitPromptGenerator(config);
}

