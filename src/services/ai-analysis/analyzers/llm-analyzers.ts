/**
 * LLM Analyzers
 *
 * 实现 2 项 LLM 分析器
 * 需要调用 LLM 进行分析
 */

import type { UserData, GitHubExtendedData } from "@/shared/types/core";
import type { ILLMClient } from "../../llm-clients/clients/types";
import type { AiStageModels } from "@/shared/constants/ai-models";
import { resolveThinkingForStage } from "@/shared/constants/ai-models";
import { extractTopReadmes } from "./personality-readme-extractor";

/**
 * 人格分析结果类型
 */
export interface PersonalityAnalysisResult {
  traits: string[]; // 3-4 条人格特质
  overall: string; // 整体印象，不超过 25 字
}

/**
 * 构建人格分析第一阶段 prompt（线索提取）
 */
export function buildPersonalityAnalysisPrompt(
  readmeContent: string,
  locale: "en" | "zh" = "zh"
): string {
  if (locale === "en") {
    return `Below is a single GitHub README from a developer.

Please judge based on language, structure, and narrative style,
but do not output the analysis process or text evidence.

Output only 2–3 [personality or value clues],
Requirements:

Use brief, humanized natural language
Do not use psychological terms
Allow uncertainty (e.g., "tends to", "more like")
Each clue should not exceed 20 words
Output as a pure array, no explanations.

[README Content]

${readmeContent}
`;
  }

  // 中文版本
  return `以下是某位开发者的单个 GitHub README。

请在心中基于语言、结构和叙述方式进行判断,
但不要输出分析过程或文本证据。

仅输出 2–3 条【性格或价值观线索】,
要求：

用简短、人类化的自然语言
不使用心理学术语
允许不确定性(如"偏向于""更像是")
每条不超过 20 个字
输出为纯数组,不要解释。

【readme 内容】

${readmeContent}
`;
}

/**
 * 构建人格分析第二阶段 prompt（人格收敛）
 */
export function buildPersonalityConvergencePrompt(
  clues: string[],
  locale: "en" | "zh" = "zh"
): string {
  if (locale === "en") {
    return `Below is a list of personality clues extracted from multiple READMEs
from the same developer.

Your task is to merge and converge, not to analyze or explain.

Strictly follow these rules:
1. Output only JSON, no extra text
2. Do not output analysis process, do not explain, do not give examples
3. Merge semantically similar clues
4. Remove one-time or unstable judgments
5. Keep only personality traits that are most likely to be long-lasting

The JSON format must be:

{
  "traits": [
    "string",
    "string",
    "string"
  ],
  "overall": "string"
}

Constraints:
- traits count must be 3 or 4
- Each string uses plain, publicly shareable natural language
- Do not use psychological terms
- overall is a single overall impression, no more than 25 words

[Personality Clues]

${clues.join("\n")}
`;
  }

  // 中文版本
  return `以下是同一位开发者从多个 README 中
分别抽取出的性格线索列表。

你的任务是合并与收敛,而不是分析或解释。

严格按照以下规则输出：
1. 只输出 JSON,不要任何多余文字
2. 不输出分析过程、不解释、不举例
3. 合并语义相近的线索
4. 去除一次性或不稳定的判断
5. 只保留最可能长期存在的人格特质

JSON 格式必须且只能是：

{
  "traits": [
    "string",
    "string",
    "string"
  ],
  "overall": "string"
}

约束：
- traits 数量为 3 或 4
- 每个 string 使用朴素、可公开传播的自然语言
- 不使用心理学术语
- overall 为一句整体印象,不超过 25 字

【性格线索】

${clues.join("\n")}
`;
}

/**
 * 构建 tech stack 分析 prompt
 * 注意：此函数签名将在后续重构中更新，接收 repositoryResults 参数
 */
export function buildTechStackPrompt(
  userData: UserData,
  _extendedData: GitHubExtendedData
): string {
  // 降级逻辑：基于语言统计（后续将被新逻辑替换）
  const languageStats = userData.languageStats;

  const techInfo: string[] = [];

  if (languageStats) {
    const topLangs = Object.entries(languageStats)
      .sort(([, a], [, b]) => (b as number) - (a as number))
      .slice(0, 10)
      .map(([lang]) => lang);
    if (topLangs.length > 0) {
      techInfo.push(`Top Languages by usage: ${topLangs.join(", ")}`);
    }
  }

  if (techInfo.length === 0) {
    return "";
  }

  return `从以下技术栈信息中，筛选出这位开发者最核心、最有代表性的技术栈（3-8个）。
只选择流行的、有辨识度的技术名称。

技术栈信息：
${techInfo.join("\n")}

以 JSON 数组格式输出，例如：["React", "TypeScript", "Node.js"]
只输出 JSON 数组，不要其他内容。`;
}

/**
 * LLM 分析项构建器
 */
export const LLM_PROMPT_BUILDERS = {
  tech_stack_list: buildTechStackPrompt,
};

/**
 * 解析人格分析第一阶段响应（线索提取）
 */
export function parsePersonalityCluesResponse(llmResponse: string): string[] {
  try {
    // 尝试解析 JSON 数组
    const cleaned = llmResponse.trim();
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => typeof item === "string" && item.length > 0)
          .slice(0, 3); // 最多 3 条线索
      }
    }

    // 如果不是 JSON 数组，尝试按行分割
    const lines = cleaned
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.match(/^[[\],\s]*$/));

    if (lines.length > 0) {
      return lines.slice(0, 3);
    }

    return [];
  } catch {
    // 解析失败，返回空数组
    return [];
  }
}

/**
 * 获取错误信息（支持双语）
 */
function getErrorMessages(locale: "en" | "zh" = "zh") {
  return {
    insufficientData:
      locale === "en"
        ? "Insufficient data, unable to analyze"
        : "数据不足,无法分析",
    analysisFailed: locale === "en" ? "Analysis failed" : "分析失败",
  };
}

/**
 * 解析人格分析第二阶段响应（人格收敛）
 */
export function parsePersonalityConvergenceResponse(
  llmResponse: string,
  locale: "en" | "zh" = "zh"
): PersonalityAnalysisResult {
  try {
    // 去除 markdown 代码块标记
    let cleaned = llmResponse.trim();
    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.replace(/^```json\s*/i, "").replace(/\s*```$/i, "");
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "");
    }

    // 解析 JSON
    const parsed = JSON.parse(cleaned);

    // 验证结构
    if (!parsed.traits || !Array.isArray(parsed.traits)) {
      throw new Error("Invalid traits format");
    }
    if (!parsed.overall || typeof parsed.overall !== "string") {
      throw new Error("Invalid overall format");
    }

    // 验证约束
    const traits = parsed.traits.filter(
      (t: unknown) => typeof t === "string" && t.length > 0
    );
    if (traits.length < 3 || traits.length > 4) {
      console.warn(
        `Traits count ${traits.length} not in range [3, 4], using as is`
      );
    }

    // 直接使用 LLM 输出的 overall，不进行截断
    return {
      traits: traits.slice(0, 4), // 最多 4 条
      overall: parsed.overall,
    };
  } catch (error) {
    console.error("Failed to parse personality convergence response:", error);
    const errorMessages = getErrorMessages(locale);
    return {
      traits: [],
      overall: errorMessages.analysisFailed,
    };
  }
}

/**
 * 解析 tech stack 结果
 */
export function parseTechStackResult(llmResponse: string): string {
  try {
    // 尝试解析 JSON
    const cleaned = llmResponse.trim();
    const match = cleaned.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) {
        return JSON.stringify(parsed.slice(0, 8));
      }
    }
  } catch {
    // 解析失败，尝试提取技术名称
    const techs = llmResponse
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter((t) => t && t.length > 1 && t.length < 30)
      .slice(0, 8);
    if (techs.length > 0) {
      return JSON.stringify(techs);
    }
  }

  return "[]";
}

/**
 * LLM 结果解析器
 */
export const LLM_RESULT_PARSERS = {
  tech_stack_list: parseTechStackResult,
};

/**
 * 执行完整的人格分析流程（两阶段 LLM 调用）
 *
 * @param userData - 用户数据
 * @param extendedData - 扩展数据
 * @param client - LLM 客户端（需要支持多模型调用）
 * @returns 人格分析结果和元数据
 */
export async function analyzePersonality(
  userData: UserData,
  extendedData: GitHubExtendedData,
  client: ILLMClient,
  locale: "en" | "zh" = "zh",
  stageModels: AiStageModels
): Promise<{
  result: PersonalityAnalysisResult;
  metadata: {
    readmeCount: number;
    clueCount: number;
  };
}> {
  // 调试日志：检查输入数据
  console.log("[analyzePersonality] 输入数据检查:");
  console.log(`  - extendedData.readmes 存在: ${!!extendedData.readmes}`);
  console.log(
    `  - extendedData.readmes 长度: ${extendedData.readmes?.length || 0}`
  );
  console.log(
    `  - extendedData.popularRepositories 长度: ${
      extendedData.popularRepositories?.length || 0
    }`
  );

  // 提取 README
  const readmes = extractTopReadmes(extendedData);

  console.log(
    `[analyzePersonality] 提取结果: ${readmes.length} 个有效的 README`
  );

  if (readmes.length === 0) {
    console.warn(
      "[analyzePersonality] ⚠️ 没有提取到有效的 README，返回'数据不足'"
    );
    const errorMessages = getErrorMessages(locale);
    return {
      result: {
        traits: [],
        overall: errorMessages.insufficientData,
      },
      metadata: {
        readmeCount: 0,
        clueCount: 0,
      },
    };
  }

  // 第一阶段：线索提取（Flash，thinking disabled）
  const cluePromises = readmes.map(async (readme) => {
    try {
      const prompt = buildPersonalityAnalysisPrompt(readme, locale);
      const response = await client.chat({
        messages: [{ role: "user", content: prompt }],
        model: stageModels.personalityClue,
        thinking: resolveThinkingForStage("personalityClue"),
        temperature: 0.7,
        max_tokens: 500,
      });

      const readmeClues = parsePersonalityCluesResponse(
        response.choices[0]?.message?.content || ""
      );
      return readmeClues;
    } catch (error) {
      console.error("Failed to extract clues from README:", error);
      // 返回空数组，不影响其他 README 的处理
      return [];
    }
  });

  // 等待所有 README 分析完成
  const clueArrays = await Promise.all(cluePromises);
  const clues = clueArrays.flat();

  // 如果第一阶段没有提取到线索，返回默认结果
  if (clues.length === 0) {
    const errorMessages = getErrorMessages(locale);
    return {
      result: {
        traits: [],
        overall: errorMessages.insufficientData,
      },
      metadata: {
        readmeCount: readmes.length,
        clueCount: 0,
      },
    };
  }

  // 第二阶段：人格收敛（Flash，thinking disabled）
  try {
    const convergencePrompt = buildPersonalityConvergencePrompt(clues, locale);
    const convergenceResponse = await client.chat({
      messages: [{ role: "user", content: convergencePrompt }],
      model: stageModels.personalityMerge,
      thinking: resolveThinkingForStage("personalityMerge"),
      temperature: 0.5,
      max_tokens: 500,
    });

    const result = parsePersonalityConvergenceResponse(
      convergenceResponse.choices[0]?.message?.content || "",
      locale
    );

    return {
      result,
      metadata: {
        readmeCount: readmes.length,
        clueCount: clues.length,
      },
    };
  } catch (error) {
    console.error("Failed to converge personality traits:", error);
    const errorMessages = getErrorMessages(locale);
    return {
      result: {
        traits: [],
        overall: errorMessages.analysisFailed,
      },
      metadata: {
        readmeCount: readmes.length,
        clueCount: clues.length,
      },
    };
  }
}
