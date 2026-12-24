/**
 * Analysis Writer Module
 *
 * 第三阶段：文案生成
 * 机灵鬼角色，生成独特视角的开发者描述
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import {
  type AiStageModels,
  resolveMaxTokensForStage,
} from "@/shared/constants/ai-models";
import { AnalysisBaseModule } from "./base-module";
import type {
  AnalysisWriterOutput,
  WriterInput,
} from "./types";
import { getWriterSystemPrompt, buildWriterUserPrompt } from "../prompts";

/**
 * Analysis Writer Module
 *
 * 基于凝视画像生成吸引人的开发者描述文案
 * 使用机灵鬼角色，输出无主语的复杂长句
 */
export class AnalysisWriterModule extends AnalysisBaseModule<
  WriterInput,
  AnalysisWriterOutput
> {
  constructor(
    client: ILLMClient,
    private readonly stageModels: AiStageModels
  ) {
    super("Analysis Writer", "writer", client);
  }

  protected async process(input: WriterInput, signal?: AbortSignal): Promise<AnalysisWriterOutput> {
    const startTime = Date.now();
    const { deepAnalysisOutput } = input;

    // 验证输入
    if (!deepAnalysisOutput.content?.portrait) {
      throw new Error("No portrait text available for writing");
    }

    this.reportProgress(10, "Preparing writing context...");

    const portraitText = deepAnalysisOutput.content.portrait;
    const locale = input.pipelineInput.locale || "zh";

    this.reportProgress(30, "Generating developer description...");

    // 调用 LLM 生成文案
    const userPrompt = buildWriterUserPrompt(portraitText, locale);
    const systemPrompt = getWriterSystemPrompt(locale);

    const generatedText = await this.callLLMForStage(
      {
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.5,
        max_tokens: resolveMaxTokensForStage("writer"),
        signal: signal,
      },
      "writer",
      this.stageModels.writer
    );

    // 调试日志：打印 LLM 返回的原始内容
    console.log(
      `[Analysis Writer] Raw LLM output (${
        generatedText.length
      } chars): "${generatedText.slice(0, 200)}${
        generatedText.length > 200 ? "..." : ""
      }"`
    );

    this.reportProgress(80, "Validating output...");

    // 验证输出
    this.validateOutput(generatedText);

    const metadata: AnalysisWriterOutput["metadata"] = {
      totalProcessingTime: Date.now() - startTime,
      dataVersion: "analysis_v1",
      llmCallCount: 1,
      timestamp: Date.now(),
      usedTemplate: "lisp_perspective",
      templateBased: true,
      templatePath: "prompts/writer.ts",
      llmModel: this.stageModels.writer,
    };

    return {
      status: "success",
      content: {
        generatedText,
        tagline: generatedText.slice(0, 50),
        locale,
        usedTemplate: "lisp_perspective",
        iterations: 1,
      },
      metadata,
    };
  }

  /**
   * 验证输出
   * 注意：最小长度设为 10 个字符
   */
  private validateOutput(text: string): void {
    if (!text || text.length < 10) {
      throw new Error("Writer output too short");
    }

    if (text.length > 1000) {
      console.warn(
        `[Analysis Writer] Output exceeds recommended length: ${text.length} chars`
      );
    }

    // 检查是否以主语开头（应该避免）
    const subjectPatterns = [
      /^他/,
      /^她/,
      /^该开发者/,
      /^这位/,
      /^This developer/i,
      /^He /i,
      /^She /i,
    ];

    for (const pattern of subjectPatterns) {
      if (pattern.test(text.trim())) {
        console.warn(
          `[Analysis Writer] Output starts with subject pattern: ${pattern}`
        );
        // 不抛错，只是警告
        break;
      }
    }
  }
}
