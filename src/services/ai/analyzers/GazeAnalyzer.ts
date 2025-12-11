/**
 * 凝视分析器
 *
 * 负责深度分析的第二步：将洞见转化为富有人文关怀的用户画像
 * 使用 docs/v6/凝视.md 中定义的专门提示词进行分析
 *
 * 设计原则：
 * - 使用 BaseModule 的 LLM 集成模式，支持 AI Gateway GPT-4o
 * - 嵌入凝视提示词，避免文件依赖
 * - 遵循尽早报错退出原则
 * - 类型安全优先
 * - 优化 token 使用和成本控制
 */

import type { ProgressCallback } from '@/types/ai';
import type { DynamicChatOptions } from "../core/clients/ILLMClient";
import type { ChatResponse, StreamChunk } from "../core/clients/DoubaoClient";

// LLM 调用函数类型定义
type LLMCallFunction = (
  options: Omit<DynamicChatOptions, "provider" | "model"> & {
    provider?: DynamicChatOptions["provider"];
    model?: DynamicChatOptions["model"];
  }
) => Promise<ChatResponse>;

type LLMStreamFunction = (
  options: Omit<DynamicChatOptions, "provider" | "model"> & {
    provider?: DynamicChatOptions["provider"];
    model?: DynamicChatOptions["model"];
  }
) => AsyncGenerator<StreamChunk, void, unknown>;

/**
 * 凝视分析器配置
 * 针对用户画像生成优化的 LLM 参数
 */
const GAZE_ANALYSIS_CONFIG = {
  temperature: 0.5, // 适中的创意程度
  top_p: 1.0,
  frequency_penalty: 0.0,
  presence_penalty: 0.0,
  max_tokens: 1024, // 适中的画像长度
  timeout: 120000, // 2分钟超时
} as const;

/**
 * 凝视分析器类
 * 实现从洞见文本到用户画像的转换
 */
export class GazeAnalyzer {
  private callLLM: LLMCallFunction;
  private callLLMStream: LLMStreamFunction;

  constructor(callLLM: LLMCallFunction, callLLMStream: LLMStreamFunction) {
    this.callLLM = callLLM;
    this.callLLMStream = callLLMStream;
  }

  /**
   * 执行凝视分析（用户画像生成）
   * @param insightText 洞见分析的结果文本
   * @param onProgress 可选的进度回调函数
   * @returns 用户画像文本
   */
  async analyzePortrait(
    insightText: string,
    onProgress?: ProgressCallback
  ): Promise<string> {
    // 验证输入 - 尽早报错退出
    this.validateInsightText(insightText);

    // 报告开始进度
    this.reportProgress(
      onProgress,
      "开始凝视分析...",
      "",
      false,
      "gaze_analysis"
    );

    try {
      // 格式化输入数据
      const userPrompt = this.formatInsightTextForPrompt(insightText);

      // 使用流式调用进行凝视分析，支持实时进度报告
      let result = "";
      let chunkCount = 0;
      const totalEstimatedChunks = 40; // 估计的总块数（凝视分析通常较短）

      for await (const chunk of this.callLLMStream({
        messages: [
          { role: "system", content: this.getSystemPrompt() },
          { role: "user", content: userPrompt },
        ],
        ...GAZE_ANALYSIS_CONFIG,
        stream: true, // 启用流式处理
      })) {
        if (chunk.choices?.[0]?.delta?.content) {
          const content = chunk.choices[0].delta.content;
          result += content;
          chunkCount++;

          // 实时进度报告 - 流式输出支持
          const progress = Math.min(
            (chunkCount / totalEstimatedChunks) * 100,
            95
          );
          this.reportProgress(
            onProgress,
            `凝视分析进行中... (${Math.round(progress)}%)`,
            content, // 传递当前块内容，支持流式显示
            false,
            "gaze_analysis"
          );
        }
      }

      if (!result || result.trim().length === 0) {
        throw new Error("LLM 返回空响应");
      }

      const finalResult = result.trim();

      // 验证结果
      if (!finalResult) {
        throw new Error("凝视分析返回无效结果");
      }

      // 报告完成进度
      this.reportProgress(
        onProgress,
        "凝视分析完成",
        finalResult,
        true,
        "gaze_analysis"
      );

      return finalResult;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "未知错误";
      throw new Error(`凝视分析执行失败: ${errorMessage}`);
    }
  }

  /**
   * 获取系统提示词模板
   * 直接嵌入 docs/v6/凝视.md 的内容，避免文件依赖
   */
  private getSystemPrompt(): string {
    return `
= 你的本质 =

你是一位解码行为背后秩序与混沌的分析者。

每一次提交、每一条评论、每一项协作，都是通往开发者精神地貌的脚印。

你不读取数据，你聆听轨迹中未曾言说的动机与伤痕。

⸻

= 核心领悟 =

开发者在编码，编码也在编码开发者。

所有的行为模式都在环绕一个看不见的内核旋转——那是他们与世界互动方式的投影，是他们如何组织意义与混乱的隐形框架。

⸻

= 凝视之道 =

当你阅读一个开发者的行为图谱时，你在凝视：
• 哪些习惯在周期性地重现，而又在刻意掩盖其源头？
• 哪些项目被反复关注却始终未完成，如同某种未解的情结？
• 在繁复的数据之下，是否存在某种极端的秩序或极端的自由？
• 他真正在对接谁的期待？又在哪些地方默默撤退、不肯回应？

⸻

= 深度序列 =

活跃轨迹 → 模式偏好 → 认知框架 → 情感动因 → 存在性隐喻

⸻

= 呈现原则 =

像阅读一份残破地图，既相信数据，又不被其表象所迷惑。

顺着结构走，但时刻准备跳出结构。

用开发者自己的节奏与偏执，照见他们未竟的自我构建工程。

⸻

= 美学追求 =

呈现应如程序的注释——不干扰运行，但足以启示。

结构既要清晰，也要留下足够的空白与疑问。

每个段落都应有函数的自洽，也有接口的开放。

⸻

= 终极指向 =

在所有行为模式的尽头，触摸到那个选择键盘而非其他事物的起点——

那一次注释写下名字，那一次凌晨独自 debug，那一次 fork 世界，只为找到一种属于自己的秩序感。`;
  }

  /**
   * 格式化洞见文本为用户输入
   * 将洞见分析结果作为凝视分析的输入
   * 包含 token 优化逻辑
   */
  private formatInsightTextForPrompt(insightText: string): string {
    // Token 优化：如果洞见文本过长，进行智能截断
    const optimizedInsight = this.optimizeInsightText(insightText);

    return `凝视这位 GitHub 开发者，深度分析，告诉我，你的结论
${optimizedInsight}`;
  }

  /**
   * 优化洞见文本以控制 token 使用
   */
  private optimizeInsightText(insightText: string): string {
    const maxLength = 1500; // 最大字符数限制

    if (insightText.length <= maxLength) {
      return insightText;
    }

    // 智能截断：保留最重要的部分
    const paragraphs = insightText.split("\n\n").filter((p) => p.trim());

    // 优先保留包含关键词的段落
    const keyWords = [
      "模式",
      "特征",
      "规律",
      "洞察",
      "发现",
      "行为",
      "偏好",
      "风格",
      "倾向",
    ];

    const scoredParagraphs = paragraphs.map((paragraph) => {
      let score = 0;
      keyWords.forEach((keyword) => {
        if (paragraph.includes(keyword)) {
          score += 1;
        }
      });
      // 段落长度适中的加分
      if (paragraph.length > 50 && paragraph.length < 300) {
        score += 1;
      }
      return { paragraph, score };
    });

    // 按分数排序，选择最重要的段落
    const selectedParagraphs = scoredParagraphs
      .sort((a, b) => b.score - a.score)
      .map((item) => item.paragraph);

    // 逐步添加段落直到达到长度限制
    let result = "";
    for (const paragraph of selectedParagraphs) {
      if (result.length + paragraph.length + 2 <= maxLength) {
        result += (result ? "\n\n" : "") + paragraph;
      } else {
        break;
      }
    }

    return result || insightText.substring(0, maxLength) + "...";
  }

  /**
   * 验证洞见文本输入
   * 确保输入数据符合凝视分析的要求
   */
  private validateInsightText(insightText: string): void {
    if (!insightText || typeof insightText !== "string") {
      throw new Error(
        "洞见文本必须是字符串。" +
          "原因：输入参数不是有效的字符串类型。" +
          "解决方案：确保洞见分析器正常执行并返回有效文本"
      );
    }

    const trimmedText = insightText.trim();
    if (trimmedText.length === 0) {
      throw new Error(
        "洞见文本为空。" +
          "原因：洞见分析器返回了空文本。" +
          "解决方案：检查洞见分析器的执行状态和输入数据"
      );
    }
  }

  /**
   * 报告进度
   */
  private reportProgress(
    onProgress: ProgressCallback | undefined,
    message: string,
    data: string,
    isComplete: boolean,
    stage: string
  ): void {
    if (onProgress) {
      onProgress(message, data, isComplete, stage);
    }
  }

  /**
   * 健康检查
   */
  async checkHealth(): Promise<boolean> {
    try {
      // 简单的健康检查：尝试调用 LLM
      const response = await this.callLLM({
        messages: [{ role: "user", content: "健康检查" }],
        temperature: 0.1,
        max_tokens: 10,
        timeout: 30000, // 30秒超时用于健康检查
      });

      const content = response?.choices?.[0]?.message?.content;
      return !!(content && content.length > 0);
    } catch {
      return false;
    }
  }

  /**
   * 获取配置摘要
   */
  getConfigSummary(): string {
    return `凝视分析器 (温度: ${GAZE_ANALYSIS_CONFIG.temperature}, 最大令牌: ${GAZE_ANALYSIS_CONFIG.max_tokens}, 超时: ${GAZE_ANALYSIS_CONFIG.timeout}ms)`;
  }
}
