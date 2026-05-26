/**
 * Analysis Insight Module
 *
 * 第二阶段：洞见分析
 * 基于 12 项分析结果识别模式
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import {
  type AiStageModels,
  resolveMaxTokensForStage,
} from "@/shared/constants/ai-models";
import { AnalysisBaseModule } from "./base-module";
import type {
  InsightInput,
  AnalysisItem,
} from "./types";
import {
  getInsightSystemPrompt,
  buildInsightUserPrompt,
} from "../prompts";

/**
 * Analysis Insight Module
 *
 * 执行洞见分析，从 12 项分析数据中发现模式和特征
 * 返回 insightText 字符串
 */
export class AnalysisInsightModule extends AnalysisBaseModule<
  InsightInput,
  string
> {
  constructor(
    client: ILLMClient,
    private readonly stageModels: AiStageModels
  ) {
    super("Analysis Insight", "insight", client);
  }

  protected async process(input: InsightInput, signal?: AbortSignal): Promise<string> {
    const { analyzerOutput } = input;

    // 验证输入
    if (!analyzerOutput.content || analyzerOutput.content.length === 0) {
      throw new Error("No analyzer output available for insight analysis");
    }

    // 获取 locale
    const locale = input.pipelineInput.locale || "zh";

    this.reportProgress(5, "Starting insight analysis...");

    const userPrompt = buildInsightUserPrompt(
      analyzerOutput.content as AnalysisItem[],
      locale
    );
    const systemPrompt = getInsightSystemPrompt(locale);

    const response = await this.callLLMForStage(
      {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.5,
        max_tokens: resolveMaxTokensForStage("insight"),
        signal: signal,
      },
      "insight",
      this.stageModels.insight
    );

    // 验证输出
    if (!response || response.length < 100) {
      throw new Error("Insight analysis produced insufficient output");
    }

    this.reportProgress(100, "Insight analysis complete");
    return response;
  }
}
