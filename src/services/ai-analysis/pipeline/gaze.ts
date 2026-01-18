/**
 * Analysis Gaze Module
 *
 * 第三阶段：凝视分析
 * 基于洞见生成人物画像
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import { PortraitBaseModule } from "./base-module";
import type {
  GazeInput,
} from "./types";
import {
  getGazeSystemPrompt,
  buildGazeUserPrompt,
} from "../prompts";

/**
 * Analysis Gaze Module
 *
 * 执行凝视分析，基于洞见生成深度人物画像
 * 返回 portraitText 字符串
 */
export class PortraitGazeModule extends PortraitBaseModule<
  GazeInput,
  string
> {
  constructor(client: ILLMClient) {
    super("Portrait Gaze", "gaze", client);
  }

  protected async process(input: GazeInput, signal?: AbortSignal): Promise<string> {
    const { insightText } = input;

    // 验证输入
    if (!insightText || insightText.length < 100) {
      throw new Error("No valid insight text available for gaze analysis");
    }

    // 获取 locale
    const locale = input.pipelineInput.locale || "zh";

    this.reportProgress(5, "Starting gaze analysis...");

    const userPrompt = buildGazeUserPrompt(insightText, locale);
    const systemPrompt = getGazeSystemPrompt(locale);

    const response = await this.callLLMForTextWithModel(
      {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.5,
        max_tokens: 1024,
        signal: signal,
      },
      "openai/gpt-4o"
    );

    // 验证输出
    if (!response || response.length < 100) {
      throw new Error("Gaze analysis produced insufficient output");
    }

    this.reportProgress(100, "Gaze analysis complete");
    return response;
  }
}

