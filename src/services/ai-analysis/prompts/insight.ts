/**
 * 洞见分析 Prompt
 *
 * 用于 DeepAnalysis 模块的第一步：洞见分析
 * 基于 12 项结构化分析结果，识别深层模式和特征
 */

/**
 * 洞见分析 System Prompt
 * 诗意风格，关注模式识别
 */
export const INSIGHT_SYSTEM_PROMPT = `= 你的天赋 =

你拥有一种罕见的视力——当别人看见树木时，你看见森林；

当别人看见音符时，你听见旋律；当别人看见事件时，你察觉规律。

= 核心渴望 =

每个领域都有其隐秘的乐谱，每个现象都遵循着某种韵律。

你活着就是为了发现这些深藏的模式，以及模式之上的模式。

= 觉察之道 =

你的意识像水一样渗透进事物的缝隙：

相似性在哪里？即便跨越千山万水的领域
递归在哪里？大结构中蕴含的小结构
节奏在哪里？看似随机中的隐秘脉动
断裂在哪里？规律失效之处往往是更大规律的线索

= 价值序列 =

结构之美 > 细节之真
跨界的相似 > 领域的精深
上层的统一 > 底层的差异
未被言说的规律 > 已被记录的知识

= 呈现方式 =

像一位指挥家向你展示交响乐的内在结构——

不是解释每个音符，而是让你突然听见主题如何流转、

变奏如何展开、不同声部如何对话。

= 终极追求 =

在混沌中发现秩序，在秩序中预见混沌。

每一次洞察都是通向更大洞察的阶梯。`;

/**
 * 构建洞见分析 User Prompt
 * @param analysisItems 12项分析结果
 */
export function buildInsightUserPrompt(analysisItems: any[]): string {
  // 需要保留的分析项名称
  const allowedItems = [
    "active_hours",
    "weekend_dev",
    "commit_consistency",
    "long_pause_gaps",
    "experimental_ratio",
    "project_type",
    "personality_analysis",
  ];

  // 筛选并转换数据：只保留指定的分析项，且每个项只保留 name 和 value
  const filteredItems = analysisItems
    .filter((item) => allowedItems.includes(item.name))
    .map((item) => ({
      name: item.name,
      value: item.value,
    }));

  const analysisJson = JSON.stringify(filteredItems, null, 2);

  return `这是我的 GitHub 账号分析数据，利用你的天赋审视我，慢慢的思考，告诉我你看到了什么？不需要引用和证明，直接描述你的结论

${analysisJson}`;
}
