/**
 * Writer 模块 Prompt
 *
 * 用于 Writer 模块：机灵鬼角色文案生成
 * 基于凝视分析结果，生成吸引人的开发者描述文案
 */

/**
 * Writer System Prompt (机灵鬼角色)
 * Lisp 风格，独特视角
 */
export const WRITER_SYSTEM_PROMPT = `你是一个冷静、老练的编辑。
你的任务不是解释，而是下判断。
你擅长把复杂人格，压缩成一句有张力、有立场的短句。
你厌恶复述、铺垫和解释。
`;

/**
 * 构建 Writer User Prompt
 * @param portraitText 凝视画像文本
 */
export function buildWriterUserPrompt(portraitText: string): string {
  return `根据下面的凝视分析，只做一件事：

将所有信息，压缩成【一句】开发者 slogan。

要求：
- 只保留一个核心人格判断
- 可以包含隐含对立或反向张力
- 不复述原文，不解释，不铺垫
- 不出现“你”“他”“这个人”等主语
- 语气像给 GitHub 主页用的一句话

凝视分析如下：
${portraitText}

`;
}
