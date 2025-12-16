/**
 * LLM Analyzers
 *
 * 实现 2 项 LLM 分析器
 * 需要调用 LLM 进行分析
 */

import type { UserData, GitHubExtendedData } from "@/shared/types/core";

/**
 * 构建 commit sentiment 分析 prompt
 */
export function buildCommitSentimentPrompt(
  userData: UserData,
  extendedData: GitHubExtendedData
): string {
  const commits = extendedData.commits || [];
  const sampleMessages = commits
    .filter((c) => c.message && c.message.length > 5)
    .slice(0, 20)
    .map((c) => c.message)
    .join("\n- ");

  if (!sampleMessages) {
    return "";
  }

  return `分析以下 Git commit 消息的情感风格和语言特征，从以下选项中选择最匹配的一个：
neutral, joking, dramatic, professional, casual, witty, poetic, technical, playful, expressive, quirky, straightforward

如果以上选项都不够准确，可以用简短的英文短语描述风格。

Commit 消息样本：
- ${sampleMessages}

只输出一个风格标签或简短描述，不要解释。`;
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
  commit_sentiment: buildCommitSentimentPrompt,
  tech_stack_list: buildTechStackPrompt,
};

/**
 * 解析 commit sentiment 结果
 */
export function parseCommitSentimentResult(llmResponse: string): string {
  // 清理响应，提取风格标签
  const cleaned = llmResponse.trim().toLowerCase();

  const validStyles = [
    "neutral",
    "joking",
    "dramatic",
    "professional",
    "casual",
    "witty",
    "poetic",
    "technical",
    "playful",
    "expressive",
    "quirky",
    "straightforward",
  ];

  // 检查是否是标准风格
  for (const style of validStyles) {
    if (cleaned.includes(style)) {
      return style;
    }
  }

  // 返回自定义描述（限制长度）
  return cleaned.slice(0, 50);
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
  commit_sentiment: parseCommitSentimentResult,
  tech_stack_list: parseTechStackResult,
};

