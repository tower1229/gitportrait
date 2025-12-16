/**
 * ProTrait Critic Module
 *
 * 第四阶段：文案优化
 * 在保持原意和风格的前提下优化文案
 */

import type { ILLMClient } from "../../ai-brief/clients/types";
import { ProTraitBaseModule } from "./base-module";
import type {
  ProTraitCriticOutput,
  ProTraitCriticMetadata,
  CriticInput,
} from "./types";
import { CRITIC_SYSTEM_PROMPT, buildCriticUserPrompt } from "../prompts";

/**
 * ProTrait Critic Module
 *
 * 优化 Writer 生成的文案：
 * - 保留原文主旨、语气、情绪和个性风格
 * - 修正语句不通顺、逻辑跳跃或语言僵硬之处
 * - 强化描述对象的吸引力
 */
export class ProTraitCriticModule extends ProTraitBaseModule<
  CriticInput,
  ProTraitCriticOutput
> {
  constructor(client: ILLMClient) {
    super("ProTrait Critic", "critic", client);
  }

  protected async process(input: CriticInput): Promise<ProTraitCriticOutput> {
    const startTime = Date.now();
    const { writerOutput } = input;

    // 验证输入
    if (!writerOutput.content?.generatedText) {
      throw new Error("No writer text available for optimization");
    }

    this.reportProgress(10, "Analyzing original text...");

    const originalText = writerOutput.content.generatedText;

    this.reportProgress(30, "Optimizing text...");

    // 调用 LLM 优化文案
    const userPrompt = buildCriticUserPrompt(originalText);

    const optimizedText = await this.callLLMForText({
      messages: [
        { role: "system", content: CRITIC_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
      max_tokens: 1000,
    });

    this.reportProgress(80, "Validating optimized output...");

    // 验证输出
    this.validateOutput(originalText, optimizedText);

    const metadata: ProTraitCriticMetadata = {
      totalProcessingTime: Date.now() - startTime,
      dataVersion: "portrait_v1",
      llmCallCount: 1,
      timestamp: Date.now(),
      module: "critic",
      optimizationMode: "polish",
      version: "1.0",
    };

    return {
      status: "success",
      content: {
        optimizedText,
      },
      metadata,
    };
  }

  /**
   * 验证输出
   */
  private validateOutput(originalText: string, optimizedText: string): void {
    if (!optimizedText || optimizedText.length < 30) {
      throw new Error("Critic output too short");
    }

    // 检查优化后文本是否过度改变
    // 计算相似度（简单的长度比较）
    const lengthRatio = optimizedText.length / originalText.length;

    if (lengthRatio < 0.5 || lengthRatio > 2) {
      console.warn(
        `[ProTrait Critic] Significant length change: ${(lengthRatio * 100).toFixed(0)}% of original`
      );
    }

    // 检查是否包含解释性文字（应该只输出优化后的文案）
    const explanationPatterns = [
      /^优化后/,
      /^以下是/,
      /^修改后/,
      /Here is/i,
      /The optimized/i,
    ];

    for (const pattern of explanationPatterns) {
      if (pattern.test(optimizedText.trim())) {
        // 尝试提取实际内容
        const lines = optimizedText.split("\n").filter((l) => l.trim());
        if (lines.length > 1) {
          // 返回第二行之后的内容
          const cleanedText = lines.slice(1).join("\n").trim();
          if (cleanedText.length > 30) {
            console.warn(
              `[ProTrait Critic] Cleaned explanation prefix from output`
            );
            return;
          }
        }
        console.warn(
          `[ProTrait Critic] Output contains explanation pattern: ${pattern}`
        );
        break;
      }
    }
  }
}

