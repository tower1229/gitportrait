/**
 * LLM Analyzers
 *
 * 实现 2 项 LLM 分析器
 * 需要调用 LLM 进行分析
 */

import type { UserData, GitHubExtendedData } from "@/shared/types/core";
import type { ILLMClient } from "../../llm-clients/clients/types";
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
export function buildPersonalityAnalysisPrompt(readmeContent: string): string {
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

${readmeContent}`;
}

/**
 * 构建人格分析第二阶段 prompt（人格收敛）
 */
export function buildPersonalityConvergencePrompt(clues: string[]): string {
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

${clues.join("\n")}`;
}

/**
 * 构建 tech stack 分析 prompt
 */
export function buildTechStackPrompt(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const techStack = extendedData.techStackAnalysis;
  const languageStats = userData.languageStats;

  const techInfo: string[] = [];

  if (techStack) {
    // 使用 primaryStack 和 supportingTools 结构
    if (techStack.primaryStack && techStack.primaryStack.length > 0) {
      const primaryNames = techStack.primaryStack.map((item) => item.name);
      techInfo.push(`Primary Stack: ${primaryNames.join(", ")}`);
    }
    if (techStack.supportingTools && techStack.supportingTools.length > 0) {
      const toolNames = techStack.supportingTools.map((item) => item.name);
      techInfo.push(`Supporting Tools: ${toolNames.join(", ")}`);
    }
  }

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
      .filter((line) => line.length > 0 && !line.match(/^[\[\],\s]*$/));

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
 * 解析人格分析第二阶段响应（人格收敛）
 */
export function parsePersonalityConvergenceResponse(
  llmResponse: string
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

    let overall = parsed.overall;
    if (overall.length > 25) {
      overall = overall.substring(0, 25) + "...";
    }

    return {
      traits: traits.slice(0, 4), // 最多 4 条
      overall,
    };
  } catch (error) {
    console.error("Failed to parse personality convergence response:", error);
    return {
      traits: [],
      overall: "分析失败",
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
  client: ILLMClient
): Promise<{
  result: PersonalityAnalysisResult;
  metadata: {
    readmeCount: number;
    clueCount: number;
  };
}> {
  // 提取 README
  const readmes = extractTopReadmes(extendedData);

  if (readmes.length === 0) {
    return {
      result: {
        traits: [],
        overall: "数据不足,无法分析",
      },
      metadata: {
        readmeCount: 0,
        clueCount: 0,
      },
    };
  }

  // 第一阶段：线索提取（使用 Claude 3.5 Sonnet）
  // 并行处理所有 README，提高执行效率
  const cluePromises = readmes.map(async (readme) => {
    try {
      const prompt = buildPersonalityAnalysisPrompt(readme);
      const response = await client.chat({
        messages: [{ role: "user", content: prompt }],
        model: "anthropic/claude-3.5-sonnet",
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
    return {
      result: {
        traits: [],
        overall: "数据不足,无法分析",
      },
      metadata: {
        readmeCount: readmes.length,
        clueCount: 0,
      },
    };
  }

  // 第二阶段：人格收敛（使用 GPT-4.1）
  try {
    const convergencePrompt = buildPersonalityConvergencePrompt(clues);
    const convergenceResponse = await client.chat({
      messages: [{ role: "user", content: convergencePrompt }],
      model: "openai/gpt-4.1",
      temperature: 0.5,
      max_tokens: 500,
    });

    const result = parsePersonalityConvergenceResponse(
      convergenceResponse.choices[0]?.message?.content || ""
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
    return {
      result: {
        traits: [],
        overall: "分析失败",
      },
      metadata: {
        readmeCount: readmes.length,
        clueCount: clues.length,
      },
    };
  }
}
