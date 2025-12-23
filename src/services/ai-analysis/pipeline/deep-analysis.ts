/**
 * Analysis DeepAnalysis Module
 *
 * 包含两个独立阶段：
 * - 洞见分析（Insight）：基于 12 项分析结果识别模式
 * - 凝视分析（Gaze）：基于洞见生成人物画像
 *
 * 注意：此模块内部执行两个阶段，但分别报告为 "insight" 和 "gaze" 阶段
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import { PortraitBaseModule } from "./base-module";
import type {
  PortraitDeepAnalysisOutput,
  PortraitDeepAnalysisMetadata,
  DeepAnalysisInput,
} from "./types";
import {
  INSIGHT_SYSTEM_PROMPT,
  buildInsightUserPrompt,
  GAZE_SYSTEM_PROMPT,
  buildGazeUserPrompt,
} from "../prompts";

/**
 * Analysis DeepAnalysis Module
 *
 * 执行双步骤深度分析，分别报告为独立阶段：
 * 1. 洞见分析（insight 阶段）- 从 12 项分析数据中发现模式和特征
 * 2. 凝视分析（gaze 阶段）- 基于洞见生成深度人物画像
 */
export class PortraitDeepAnalysisModule extends PortraitBaseModule<
  DeepAnalysisInput,
  PortraitDeepAnalysisOutput
> {
  constructor(client: ILLMClient) {
    // 使用 "insight" 作为默认阶段，但实际会通过 reportProgressWithStage 报告不同阶段
    super("Portrait DeepAnalysis", "insight", client);
  }

  protected async process(
    input: DeepAnalysisInput
  ): Promise<PortraitDeepAnalysisOutput> {
    const startTime = Date.now();
    const { analyzerOutput } = input;

    // 验证输入
    if (!analyzerOutput.content || analyzerOutput.content.length === 0) {
      throw new Error("No analyzer output available for deep analysis");
    }

    // Step 1: 洞见分析（报告为 insight 阶段）
    const insightStartTime = Date.now();
    const insightText = await this.runInsightAnalysis(analyzerOutput.content);
    const insightProcessingTime = Date.now() - insightStartTime;

    // Step 2: 凝视分析（报告为 gaze 阶段）
    const gazeStartTime = Date.now();
    const portraitText = await this.runGazeAnalysis(insightText);
    const gazeProcessingTime = Date.now() - gazeStartTime;

    // 计算置信度
    const insightConfidence = this.calculateConfidence(insightText);
    const portraitConfidence = this.calculateConfidence(portraitText);
    const overallConfidence = (insightConfidence + portraitConfidence) / 2;

    const metadata: PortraitDeepAnalysisMetadata = {
      insightProcessingTime,
      portraitProcessingTime: gazeProcessingTime,
      totalProcessingTime: Date.now() - startTime,
      insightConfidence,
      portraitConfidence,
      analysisItemsCount: analyzerOutput.content.length,
      llmModel: "openai/gpt-4o",
    };

    return {
      status: "success",
      content: {
        insight: insightText,
        portrait: portraitText,
      },
      confidence: overallConfidence,
      metadata,
    };
  }

  /**
   * 执行洞见分析
   * 报告为 "insight" 阶段
   */
  private async runInsightAnalysis(analysisItems: any[]): Promise<string> {
    this.reportProgressWithStage("insight", 5, "Starting insight analysis...");

    const userPrompt = buildInsightUserPrompt(analysisItems);

    const response = await this.callLLMForTextWithModel(
      {
        messages: [
          { role: "system", content: INSIGHT_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.5,
        max_tokens: 1024,
      },
      "openai/gpt-4o"
    );

    // 验证输出
    if (!response || response.length < 100) {
      throw new Error("Insight analysis produced insufficient output");
    }

    this.reportProgressWithStage("insight", 100, "Insight analysis complete");
    return response;
  }

  /**
   * 执行凝视分析
   * 报告为 "gaze" 阶段
   */
  private async runGazeAnalysis(insightText: string): Promise<string> {
    this.reportProgressWithStage("gaze", 5, "Starting gaze analysis...");

    const userPrompt = buildGazeUserPrompt(insightText);

    const response = await this.callLLMForTextWithModel(
      {
        messages: [
          { role: "system", content: GAZE_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.5,
        max_tokens: 1024,
      },
      "openai/gpt-4o"
    );

    // 验证输出
    if (!response || response.length < 100) {
      throw new Error("Gaze analysis produced insufficient output");
    }

    this.reportProgressWithStage("gaze", 100, "Gaze analysis complete");
    return response;
  }

  /**
   * 计算置信度
   * 基于输出长度和内容质量
   */
  private calculateConfidence(text: string): number {
    if (!text) return 0;

    // 基于长度的基础分数
    const length = text.length;
    let score = 0;

    if (length >= 500) score = 0.8;
    else if (length >= 300) score = 0.6;
    else if (length >= 100) score = 0.4;
    else score = 0.2;

    // 基于内容特征的加分
    // 检查是否包含分析性词汇
    const analyticalWords = [
      "模式",
      "特征",
      "倾向",
      "风格",
      "pattern",
      "trait",
      "style",
      "tendency",
    ];
    const hasAnalyticalContent = analyticalWords.some((word) =>
      text.toLowerCase().includes(word)
    );
    if (hasAnalyticalContent) score += 0.1;

    // 检查结构化程度（段落数）
    const paragraphs = text.split(/\n\n+/).filter((p) => p.trim().length > 20);
    if (paragraphs.length >= 3) score += 0.1;

    return Math.min(1, score);
  }
}
