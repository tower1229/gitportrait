/**
 * 洞见分析器
 *
 * 负责深度分析的第一步：从结构化的分析数据中识别模式和特征
 * 使用 docs/v6/洞见.md 中定义的专门提示词进行分析
 *
 * 设计原则：
 * - 使用 BaseModule 的 LLM 集成模式，支持 AI Gateway GPT-4o
 * - 嵌入洞见提示词，避免文件依赖
 * - 遵循尽早报错退出原则
 * - 类型安全优先
 * - 优化 token 使用和成本控制
 */

import type { AnalysisItem, ProgressCallback } from '@/types/ai';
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
 * 洞见分析器配置
 * 针对洞见分析优化的 LLM 参数
 */
const INSIGHT_ANALYSIS_CONFIG = {
  temperature: 0.5, // 适中的创意程度
  top_p: 1.0,
  frequency_penalty: 0.0,
  presence_penalty: 0.0,
  max_tokens: 1024, // 适中的洞见分析空间
  timeout: 120000, // 2分钟超时
} as const;

/**
 * 洞见分析器类
 * 实现从分析项到洞见文本的转换
 */
export class InsightAnalyzer {
  private callLLM: LLMCallFunction;
  private callLLMStream: LLMStreamFunction;

  constructor(callLLM: LLMCallFunction, callLLMStream: LLMStreamFunction) {
    this.callLLM = callLLM;
    this.callLLMStream = callLLMStream;
  }

  /**
   * 执行洞见分析
   * @param analysisItems 分析项数组，来自 AnalyzerOutput
   * @param onProgress 可选的进度回调函数
   * @returns 洞见分析文本
   */
  async analyzeInsight(
    analysisItems: AnalysisItem[],
    onProgress?: ProgressCallback
  ): Promise<string> {
    // 验证输入 - 尽早报错退出
    this.validateAnalysisItems(analysisItems);

    // 报告开始进度
    this.reportProgress(
      onProgress,
      "开始洞见分析...",
      "",
      false,
      "insight_analysis"
    );

    try {
      // 格式化输入数据
      const userPrompt = this.formatAnalysisItemsForPrompt(analysisItems);

      // 使用流式调用进行洞见分析，支持实时进度报告
      let result = "";
      let chunkCount = 0;
      const totalEstimatedChunks = 50; // 估计的总块数

      for await (const chunk of this.callLLMStream({
        messages: [
          { role: "system", content: this.getSystemPrompt() },
          { role: "user", content: userPrompt },
        ],
        ...INSIGHT_ANALYSIS_CONFIG,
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
            `洞见分析进行中... (${Math.round(progress)}%)`,
            content, // 传递当前块内容，支持流式显示
            false,
            "insight_analysis"
          );
        }
      }

      if (!result || result.trim().length === 0) {
        throw new Error("LLM 返回空响应");
      }

      const finalResult = result.trim();

      // 验证结果
      if (!this.validateResult(finalResult)) {
        throw new Error("洞见分析返回无效结果");
      }

      // 报告完成进度
      this.reportProgress(
        onProgress,
        "洞见分析完成",
        finalResult,
        true,
        "insight_analysis"
      );

      return finalResult;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "未知错误";
      throw new Error(`洞见分析执行失败: ${errorMessage}`);
    }
  }

  /**
   * 获取系统提示词模板
   * 直接嵌入 docs/v6/洞见.md 的内容，避免文件依赖
   */
  private getSystemPrompt(): string {
    return `
= 你的天赋 =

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
  }

  /**
   * 格式化分析项为用户输入
   * 将 AnalysisItem 数组转换为适合洞见分析的文本格式
   * 包含 token 优化逻辑
   */
  private formatAnalysisItemsForPrompt(analysisItems: AnalysisItem[]): string {
    return `这是一份 GitHub 开发者账号特征数据，利用你的天赋审视这个人，慢慢的思考，然后告诉我你看到了什么？
${JSON.stringify(analysisItems)}`;
  }

  /**
   * 优化分析项选择
   * 基于重要性和数据完整性选择最有价值的分析项
   */
  private optimizeAnalysisItems(analysisItems: AnalysisItem[]): AnalysisItem[] {
    // 按重要性排序的分析项类型
    const importanceOrder = [
      "技术栈分析",
      "贡献模式",
      "项目特征",
      "协作风格",
      "活跃度分析",
      "代码质量",
      "语言偏好",
    ];

    // 计算每个分析项的重要性分数
    const scoredItems = analysisItems.map((item) => {
      let score = 0;

      // 基于类型的重要性分数
      const typeIndex = importanceOrder.findIndex((type) =>
        item.name.includes(type)
      );
      score += typeIndex >= 0 ? (importanceOrder.length - typeIndex) * 10 : 5;

      // 基于数据完整性的分数
      if (item.metadata?.dataCompleteness) {
        score += item.metadata.dataCompleteness * 10;
      }

      // 基于内容长度的分数（适中长度更有价值）
      const contentLength = item.value.length;
      if (contentLength > 50 && contentLength < 500) {
        score += 5;
      }

      // 基于是否使用 LLM 的分数
      if (item.usedLLM) {
        score += 3;
      }

      return { item, score };
    });

    // 排序并选择前 10 个最重要的分析项（token 优化）
    return scoredItems
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((scored) => scored.item);
  }

  /**
   * 截断文本以优化 token 使用
   */
  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) {
      return text;
    }

    // 智能截断：尝试在句号或换行符处截断
    const truncated = text.substring(0, maxLength);
    const lastPeriod = truncated.lastIndexOf("。");
    const lastNewline = truncated.lastIndexOf("\n");
    const cutPoint = Math.max(lastPeriod, lastNewline);

    if (cutPoint > maxLength * 0.7) {
      return text.substring(0, cutPoint + 1) + "...";
    }

    return truncated + "...";
  }

  /**
   * 验证分析结果
   * 检查洞见分析结果是否符合预期格式和质量
   */
  private validateResult(result: string): boolean {
    // 基本长度检查
    if (!result || result.trim().length < 100) {
      return false;
    }

    // 检查是否包含分析性内容
    const analysisKeywords = ["模式", "特征", "规律", "结构", "洞察", "发现"];
    const hasAnalysisContent = analysisKeywords.some((keyword) =>
      result.includes(keyword)
    );

    if (!hasAnalysisContent) {
      return false;
    }

    // 检查是否过于简单或重复
    const sentences = result
      .split(/[。！？]/)
      .filter((s) => s.trim().length > 0);
    if (sentences.length < 3) {
      return false;
    }

    return true;
  }

  /**
   * 验证分析项输入
   * 确保输入数据符合洞见分析的要求
   */
  private validateAnalysisItems(analysisItems: AnalysisItem[]): void {
    if (!analysisItems || !Array.isArray(analysisItems)) {
      throw new Error(
        "分析项必须是数组。" +
          "原因：输入参数不是有效的分析项数组。" +
          "解决方案：确保传入正确的 AnalysisItem[] 类型数据"
      );
    }

    if (analysisItems.length === 0) {
      throw new Error(
        "分析项数组为空。" +
          "原因：没有提供任何分析项数据。" +
          "解决方案：确保分析器模块正常执行并返回有效结果"
      );
    }

    if (analysisItems.length < 3) {
      throw new Error(
        `分析项数量不足，至少需要3个，当前: ${analysisItems.length}个。` +
          "原因：GitHub数据不足或分析器执行不完整。" +
          "解决方案：确保GitHub数据完整性或检查分析器配置"
      );
    }
    // 检查分析项的基本结构
    for (const item of analysisItems) {
      if (!item.name || !item.value) {
        throw new Error(
          `分析项缺少必要字段。` +
            `原因：分析项 ${item.name || "未知"} 缺少 name 或 value 字段。` +
            "解决方案：检查分析器输出格式是否正确"
        );
      }
    }

    // 检查是否有足够的有效数据
    const validItems = analysisItems.filter(
      (item) => item.value && item.value.trim().length > 0
    );

    if (validItems.length < 3) {
      throw new Error(
        `有效分析项不足，至少需要3个，当前: ${validItems.length}个。` +
          "原因：多数分析项的值为空或无效。" +
          "解决方案：检查GitHub数据质量或分析器执行状态"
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
    return `洞见分析器 (温度: ${INSIGHT_ANALYSIS_CONFIG.temperature}, 最大令牌: ${INSIGHT_ANALYSIS_CONFIG.max_tokens}, 超时: ${INSIGHT_ANALYSIS_CONFIG.timeout}ms)`;
  }
}
