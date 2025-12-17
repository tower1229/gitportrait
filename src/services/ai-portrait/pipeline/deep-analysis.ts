/**
 * ProTrait DeepAnalysis Module
 *
 * 第二阶段：深度分析
 * - 洞见分析（Insight）：基于 12 项分析结果识别模式
 * - 凝视分析（Gaze）：基于洞见生成人物画像
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import { ProTraitBaseModule } from "./base-module";
import type {
  ProTraitDeepAnalysisOutput,
  ProTraitDeepAnalysisMetadata,
  DeepAnalysisInput,
} from "./types";
import {
  INSIGHT_SYSTEM_PROMPT,
  buildInsightUserPrompt,
  GAZE_SYSTEM_PROMPT,
  buildGazeUserPrompt,
} from "../prompts";

/**
 * ProTrait DeepAnalysis Module
 *
 * 执行双步骤深度分析：
 * 1. 洞见分析 - 从 12 项分析数据中发现模式和特征
 * 2. 凝视分析 - 基于洞见生成深度人物画像
 */
export class ProTraitDeepAnalysisModule extends ProTraitBaseModule<
  DeepAnalysisInput,
  ProTraitDeepAnalysisOutput
> {
  constructor(client: ILLMClient) {
    super("ProTrait DeepAnalysis", "deepAnalysis", client);
  }

  protected async process(
    input: DeepAnalysisInput
  ): Promise<ProTraitDeepAnalysisOutput> {
    const startTime = Date.now();
    const { analyzerOutput } = input;

    // 验证输入
    if (!analyzerOutput.content || analyzerOutput.content.length === 0) {
      throw new Error("No analyzer output available for deep analysis");
    }

    this.reportProgress(5, "Starting insight analysis...");

    // Step 1: 洞见分析
    const insightStartTime = Date.now();
    const insightText = await this.runInsightAnalysis(analyzerOutput.content);
    const insightProcessingTime = Date.now() - insightStartTime;

    this.reportProgress(50, "Starting gaze analysis...");

    // Step 2: 凝视分析
    const gazeStartTime = Date.now();
    const portraitText = await this.runGazeAnalysis(insightText);
    const gazeProcessingTime = Date.now() - gazeStartTime;

    this.reportProgress(90, "Finalizing deep analysis...");

    // 计算置信度
    const insightConfidence = this.calculateConfidence(insightText);
    const portraitConfidence = this.calculateConfidence(portraitText);
    const overallConfidence = (insightConfidence + portraitConfidence) / 2;

    const metadata: ProTraitDeepAnalysisMetadata = {
      insightProcessingTime,
      portraitProcessingTime: gazeProcessingTime,
      totalProcessingTime: Date.now() - startTime,
      insightConfidence,
      portraitConfidence,
      analysisItemsCount: analyzerOutput.content.length,
      llmModel: "gpt-4o",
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
   */
  private async runInsightAnalysis(analysisItems: any[]): Promise<string> {
    const userPrompt = buildInsightUserPrompt(analysisItems);

    const response = await this.callLLMForText({
      messages: [
        { role: "system", content: INSIGHT_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.5,
      max_tokens: 1024,
    });

    // 验证输出
    if (!response || response.length < 100) {
      throw new Error("Insight analysis produced insufficient output");
    }

    return response;
  }

  /**
   * 执行凝视分析
   */
  private async runGazeAnalysis(insightText: string): Promise<string> {
    const userPrompt = buildGazeUserPrompt(insightText);

    const response = await this.callLLMForText({
      messages: [
        { role: "system", content: GAZE_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.5,
      max_tokens: 1024,
    });

    // 验证输出
    if (!response || response.length < 100) {
      throw new Error("Gaze analysis produced insufficient output");
    }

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

