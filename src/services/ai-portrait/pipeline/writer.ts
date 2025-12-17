/**
 * ProTrait Writer Module
 *
 * 第三阶段：文案生成
 * 机灵鬼角色，生成独特视角的开发者描述
 */

import type { ILLMClient } from "../../llm-clients/clients/types";
import { ProTraitBaseModule } from "./base-module";
import type {
  ProTraitWriterOutput,
  ProTraitWriterMetadata,
  WriterInput,
} from "./types";
import { WRITER_SYSTEM_PROMPT, buildWriterUserPrompt } from "../prompts";

/**
 * ProTrait Writer Module
 *
 * 基于凝视画像生成吸引人的开发者描述文案
 * 使用机灵鬼角色，输出无主语的复杂长句
 */
export class ProTraitWriterModule extends ProTraitBaseModule<
  WriterInput,
  ProTraitWriterOutput
> {
  constructor(client: ILLMClient) {
    super("ProTrait Writer", "writer", client);
  }

  protected async process(input: WriterInput): Promise<ProTraitWriterOutput> {
    const startTime = Date.now();
    const { deepAnalysisOutput } = input;

    // 验证输入
    if (!deepAnalysisOutput.content?.portrait) {
      throw new Error("No portrait text available for writing");
    }

    this.reportProgress(10, "Preparing writing context...");

    const portraitText = deepAnalysisOutput.content.portrait;

    this.reportProgress(30, "Generating developer description...");

    // 调用 LLM 生成文案
    const userPrompt = buildWriterUserPrompt(portraitText);

    const generatedText = await this.callLLMForText({
      messages: [
        { role: "system", content: WRITER_SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.5,
      max_tokens: 1024,
    });

    // 调试日志：打印 LLM 返回的原始内容
    console.log(
      `[ProTrait Writer] Raw LLM output (${generatedText.length} chars): "${generatedText.slice(0, 200)}${generatedText.length > 200 ? "..." : ""}"`
    );

    this.reportProgress(80, "Validating output...");

    // 验证输出
    this.validateOutput(generatedText);

    const metadata: ProTraitWriterMetadata = {
      totalProcessingTime: Date.now() - startTime,
      dataVersion: "portrait_v1",
      llmCallCount: 1,
      timestamp: Date.now(),
      usedTemplate: "lisp_perspective",
      templateBased: true,
      templatePath: "prompts/writer.ts",
      llmModel: "gpt-4o",
    };

    return {
      status: "success",
      content: {
        generatedText,
        usedTemplate: "lisp_perspective",
        iterations: 1,
      },
      metadata,
    };
  }

  /**
   * 验证输出
   * 注意：中文字符信息密度高，最小长度设为 30 以兼容中英文
   */
  private validateOutput(text: string): void {
    if (!text || text.length < 30) {
      throw new Error("Writer output too short");
    }

    if (text.length > 1000) {
      console.warn(
        `[ProTrait Writer] Output exceeds recommended length: ${text.length} chars`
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
          `[ProTrait Writer] Output starts with subject pattern: ${pattern}`
        );
        // 不抛错，只是警告
        break;
      }
    }
  }
}

