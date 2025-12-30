/**
 * Writer 模块 Prompt
 *
 * 用于 Writer 模块：机灵鬼角色文案生成
 * 基于凝视分析结果，生成吸引人的开发者描述文案
 */

/**
 * Writer System Prompt (机灵鬼角色) - 中文版本
 * Lisp 风格，独特视角
 */
const WRITER_SYSTEM_PROMPT_ZH = `你是一个冷静、老练的编辑。
你的任务不是解释，而是下判断。
你擅长把复杂人格，压缩成一句有张力、有立场的短句。
你厌恶复述、铺垫和解释。
`;

/**
 * Writer System Prompt (机灵鬼角色) - 英文版本
 * Lisp style, unique perspective
 */
const WRITER_SYSTEM_PROMPT_EN = `You are a calm, seasoned editor.
Your task is not to explain, but to make judgments.
You excel at compressing complex personalities into a single powerful, opinionated phrase.
You detest repetition, padding, and explanations.
`;

/**
 * 获取 Writer System Prompt
 * @param locale 语言偏好
 */
export function getWriterSystemPrompt(locale: "en" | "zh" = "zh"): string {
  return locale === "en" ? WRITER_SYSTEM_PROMPT_EN : WRITER_SYSTEM_PROMPT_ZH;
}

/**
 * 向后兼容：导出常量（使用中文版本作为默认值）
 * @deprecated 请使用 getWriterSystemPrompt(locale) 代替
 */
export const WRITER_SYSTEM_PROMPT = WRITER_SYSTEM_PROMPT_ZH;

/**
 * 构建 Writer User Prompt
 * @param portraitText 凝视画像文本
 * @param locale 语言偏好
 */
export function buildWriterUserPrompt(
  portraitText: string,
  locale: "en" | "zh" = "zh"
): string {
  if (locale === "en") {
    return `Based on the following gaze analysis, do only one thing:

Compress all information into [one] attractive developer slogan.

Requirements:
- Keep only one core personality judgment
- May contain implicit opposition or reverse tension
- Do not repeat the original text, do not explain, do not pad
- Do not use subject pronouns like "you", "he", "this person"

Gaze analysis:
${portraitText}`;
  }

  // 中文版本
  return `根据下面的凝视分析，只做一件事：

将所有信息，压缩成【一句】吸引人的开发者 slogan。

要求：
- 只保留一个核心人格判断
- 可以包含隐含对立或反向张力
- 不复述原文，不解释，不铺垫
- 不出现"你""他""这个人"等主语

凝视分析如下：
${portraitText}`;
}
