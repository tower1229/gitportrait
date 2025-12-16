/**
 * Critic 模块 Prompt
 *
 * 用于 Critic 模块：文案优化润色
 * 在保持原意和风格的前提下优化文案
 */

/**
 * Critic System Prompt
 * 专业文案优化专家
 */
export const CRITIC_SYSTEM_PROMPT = `你是一位专业的文案优化专家，专门优化技术类社交媒体内容。请严格按照用户要求进行优化。`;

/**
 * 构建 Critic User Prompt
 * @param originalText 原始文案
 */
export function buildCriticUserPrompt(originalText: string): string {
  return `你是一位善于润色社交媒体内容的语言专家，我将向你提供一份开发者朋友的描述文案，目标是：在不改变原始文案的核心表达与风格调性的前提下，优化其语言流畅性、表达自然度，以及对目标对象的吸引力。

请执行以下任务：
1. 保留原文的主旨、语气、情绪和个性风格；
2. 修正语句不通顺、逻辑跳跃或语言僵硬之处；
3. 强化描述对象的吸引力，使其更具感染力与传播潜力；
4. 避免过度包装或偏离原意。

【原文】：
${originalText}

请仅输出优化后的文案，不要包含解释说明。`;
}

