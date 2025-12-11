/**
 * LLM分析器
 * 使用LLM进行README内容的语义分析和提交情感分析
 *
 * 职责：
 * - README内容的项目类型语义分析
 * - README内容的技术栈语义补充
 * - commit_sentiment 提交消息情感风格分析
 * - LLM调用的错误处理和超时控制
 *
 * 设计原则：
 * - 专注语义理解：仅处理算法难以理解的语义内容
 * - 错误容忍：LLM失败不影响整体分析流程
 * - 超时控制：避免LLM调用阻塞系统
 */

import type { LLMAnalysisResult, ProjectType, TechStackItem } from "@/types";
import type { AIGatewayClient } from "@/lib/ai/core/clients/AIGatewayClient";
import type {
  AnalyzerInput,
  AnalysisItemName,
  AnalysisItem,
  AnalyzerFunction,
} from "@/types";

/**
 * LLM分析器类
 */
export class LLMAnalyzers {
  constructor(private aiClient: AIGatewayClient) {}

  /**
   * 技术栈LLM分析器
   */
  techStack = {
    /**
     * 分析README内容
     * 提取项目类型和技术栈信息
     */
    analyzeReadmeContent: async (
      readmeContent: string
    ): Promise<LLMAnalysisResult> => {
      try {
        // 项目类型分析
        const projectTypeHints = await this.analyzeProjectTypeFromReadme(
          readmeContent
        );

        // 技术栈分析
        const techStackHints = await this.analyzeTechStackFromReadme(
          readmeContent
        );

        // 计算整体置信度
        const confidence = this.calculateOverallConfidence(
          projectTypeHints.confidence,
          techStackHints.confidence
        );

        return {
          projectTypeHints,
          techStackHints,
          confidence,
        };
      } catch (error) {
        console.error("LLM README analysis failed:", error);
        return this.getDefaultLLMResult();
      }
    },
  };

  /**
   * 从README分析项目类型
   */
  private async analyzeProjectTypeFromReadme(
    readmeContent: string
  ): Promise<LLMAnalysisResult["projectTypeHints"]> {
    try {
      const prompt = this.buildProjectTypePrompt(readmeContent);
      const response = await this.aiClient.chat({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        max_tokens: 500,
        response_format: { type: "json_object" },
      });

      const content = response.choices[0]?.message?.content || "";
      return this.parseProjectTypeResponse(content);
    } catch (error) {
      console.error("Project type LLM analysis failed:", error);
      return {
        suggestedType: "experimental",
        confidence: 0,
        reasoning: "LLM analysis failed",
      };
    }
  }

  /**
   * 从README分析技术栈
   */
  private async analyzeTechStackFromReadme(
    readmeContent: string
  ): Promise<LLMAnalysisResult["techStackHints"]> {
    try {
      const prompt = this.buildTechStackPrompt(readmeContent);
      const response = await this.aiClient.chat({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        max_tokens: 800,
        response_format: { type: "json_object" },
      });

      const content = response.choices[0]?.message?.content || "";
      return this.parseTechStackResponse(content);
    } catch (error) {
      console.error("Tech stack LLM analysis failed:", error);
      return {
        identifiedStack: [],
        confidence: 0,
        reasoning: "LLM analysis failed",
      };
    }
  }

  /**
   * 构建项目类型分析提示
   */
  private buildProjectTypePrompt(readmeContent: string): string {
    return `请分析以下README内容，判断项目类型。

README内容：
${readmeContent.substring(0, 2000)}

请从以下类型中选择最合适的项目类型：
- web_application: Web应用程序
- mobile_application: 移动应用程序
- desktop_application: 桌面应用程序
- library_framework: 库或框架
- cli_tool: 命令行工具
- api_service: API服务
- data_science: 数据科学项目
- machine_learning: 机器学习项目
- game_development: 游戏开发
- blockchain: 区块链项目
- iot_embedded: 物联网/嵌入式
- devops_infrastructure: DevOps/基础设施
- documentation: 文档项目
- educational: 教育项目
- experimental: 实验性项目

请以JSON格式回复：
{
  "projectType": "选择的项目类型",
  "confidence": 0.8,
  "reasoning": "选择理由"
}`;
  }

  /**
   * 构建技术栈分析提示
   */
  private buildTechStackPrompt(readmeContent: string): string {
    return `请分析以下README内容，识别项目使用的技术栈。

README内容：
${readmeContent.substring(0, 2000)}

请识别以下类别的技术栈：
- programming_language: 编程语言
- web_framework: Web框架
- mobile_framework: 移动框架
- database: 数据库
- cloud_service: 云服务
- build_tool: 构建工具
- testing_framework: 测试框架
- deployment_tool: 部署工具
- ui_library: UI库
- state_management: 状态管理
- authentication: 认证
- api_framework: API框架

请以JSON格式回复：
{
  "techStack": [
    {
      "name": "技术名称",
      "category": "技术分类",
      "importance": "primary|secondary|supporting",
      "confidence": 0.8
    }
  ],
  "confidence": 0.8,
  "reasoning": "识别理由"
}`;
  }

  /**
   * 解析项目类型响应
   */
  private parseProjectTypeResponse(
    response: string
  ): LLMAnalysisResult["projectTypeHints"] {
    try {
      const parsed = JSON.parse(response);
      return {
        suggestedType: parsed.projectType as ProjectType,
        confidence: Math.min(Math.max(parsed.confidence || 0, 0), 1),
        reasoning: parsed.reasoning || "No reasoning provided",
      };
    } catch (error) {
      console.error("Failed to parse project type response:", error);
      return {
        suggestedType: "experimental",
        confidence: 0,
        reasoning: "Failed to parse LLM response",
      };
    }
  }

  /**
   * 解析技术栈响应
   */
  private parseTechStackResponse(
    response: string
  ): LLMAnalysisResult["techStackHints"] {
    try {
      const parsed = JSON.parse(response);
      const techStack: TechStackItem[] = (parsed.techStack || []).map(
        (item: any) => ({
          name: item.name || "",
          category: item.category || "programming_language",
          importance: item.importance || "secondary",
          confidence: Math.min(Math.max(item.confidence || 0, 0), 1),
        })
      );

      return {
        identifiedStack: techStack,
        confidence: Math.min(Math.max(parsed.confidence || 0, 0), 1),
        reasoning: parsed.reasoning || "No reasoning provided",
      };
    } catch (error) {
      console.error("Failed to parse tech stack response:", error);
      return {
        identifiedStack: [],
        confidence: 0,
        reasoning: "Failed to parse LLM response",
      };
    }
  }

  /**
   * 计算整体置信度
   */
  private calculateOverallConfidence(
    projectTypeConfidence: number,
    techStackConfidence: number
  ): number {
    // 使用加权平均，项目类型权重30%，技术栈权重15%（与融合权重一致）
    return projectTypeConfidence * 0.3 + techStackConfidence * 0.15;
  }

  /**
   * 获取默认LLM结果
   */
  private getDefaultLLMResult(): LLMAnalysisResult {
    return {
      projectTypeHints: {
        suggestedType: "experimental",
        confidence: 0,
        reasoning: "LLM analysis not available",
      },
      techStackHints: {
        identifiedStack: [],
        confidence: 0,
        reasoning: "LLM analysis not available",
      },
      confidence: 0,
    };
  }

  /**
   * 获取LLM分析器（兼容AnalyzerFactory接口）
   */
  getAnalyzer(itemName: string): AnalyzerFunction {
    const analyzers: Record<string, AnalyzerFunction> = {
      commit_sentiment: this.analyzeCommitSentiment.bind(this),
      tech_stack_list: this.analyzeTechStackList.bind(this),
    };

    const analyzer = analyzers[itemName];
    if (!analyzer) {
      throw new Error(
        `LLM analyzer does not support analysis item: ${itemName}. Supported items: ${Object.keys(
          analyzers
        ).join(", ")}`
      );
    }

    return analyzer;
  }

  /**
   * 健康检查
   */
  healthCheck(): boolean {
    return !!this.aiClient;
  }

  /**
   * 技术栈列表筛选分析器
   * 使用 LLM 筛选出主要的流行技术栈，过滤附属性质或重复的技术
   *
   * 设计原则：
   * - 尽早报错：任何失败都直接抛出错误，不做降级处理
   * - 单一职责：专门负责技术栈筛选
   * - 类型安全：严格的参数和返回值验证
   */
  private async analyzeTechStackList(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();

    // 参数校验在函数开头 (尽早报错原则)
    if (!input.extendedData.techStackAnalysis) {
      throw new Error(
        "技术栈分析结果不存在。" +
          "原因：数据获取阶段未完成技术栈分析。" +
          "解决方案：检查 GitHubExtendedData 获取和分析流程"
      );
    }

    const techStackAnalysis = input.extendedData.techStackAnalysis;

    // 验证数据完整性
    if (!techStackAnalysis.primaryStack && !techStackAnalysis.supportingTools) {
      throw new Error("技术栈分析结果不完整：缺少技术栈数据");
    }

    // 提取并排序技术栈
    const rawTechStack = this.extractAndSortTechStack(techStackAnalysis);

    if (rawTechStack.length === 0) {
      return this.createAnalysisItem(
        itemName,
        JSON.stringify([]),
        "extendedData.techStackAnalysis",
        false,
        startTime,
        1.0
      );
    }

    // 使用 LLM 筛选技术栈
    const filteredTechStack = await this.filterTechStackWithLLM(rawTechStack);

    return this.createAnalysisItem(
      itemName,
      filteredTechStack.join(","),
      "extendedData.techStackAnalysis + LLM筛选",
      true,
      startTime,
      techStackAnalysis.confidence
    );
  }

  /**
   * 提取并排序技术栈
   */
  private extractAndSortTechStack(techStackAnalysis: any): string[] {
    const { primaryStack = [], supportingTools = [] } = techStackAnalysis;

    // 合并所有技术栈项目
    const allTechStack = [...primaryStack, ...supportingTools];

    if (allTechStack.length === 0) {
      return [];
    }

    // 按重要性和置信度排序
    const sortedStack = allTechStack.sort((a: any, b: any) => {
      const importanceOrder = { primary: 3, secondary: 2, supporting: 1 };
      const importanceDiff =
        (importanceOrder[b.importance as keyof typeof importanceOrder] || 1) -
        (importanceOrder[a.importance as keyof typeof importanceOrder] || 1);
      return importanceDiff !== 0
        ? importanceDiff
        : (b.confidence || 0) - (a.confidence || 0);
    });

    // 提取技术栈名称
    return sortedStack.map((item: any) => item.name).filter(Boolean);
  }

  /**
   * 使用 LLM 筛选技术栈
   * 遵循尽早报错原则：任何失败都直接抛出错误
   */
  private async filterTechStackWithLLM(
    rawTechStack: string[]
  ): Promise<string[]> {
    // 少量技术栈时直接返回
    if (rawTechStack.length <= 5) {
      return rawTechStack;
    }

    const prompt = this.buildTechStackFilterPrompt(rawTechStack);

    const response = await this.aiClient.chat({
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1, // 低温度确保一致性
      max_tokens: 1000,
      response_format: { type: "json_object" },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("LLM 返回内容为空");
    }

    const result = this.parseTechStackFilterResponse(content);
    return this.validateFilteredTechStack(result, rawTechStack);
  }

  /**
   * 构建技术栈筛选提示词
   */
  private buildTechStackFilterPrompt(rawTechStack: string[]): string {
    return `你是一个专业的技术栈分析专家。请分析以下技术栈列表，筛选出其中的流行框架或核心工具库。

原始技术栈列表：
${JSON.stringify(rawTechStack, null, 2)}

筛选规则：
1. **保留主流技术**：React、Vue、Angular、TypeScript、JavaScript、Python、Java、Go、Rust 等
2. **保留核心框架**：Express、Django、Spring Boot、Next.js、Nuxt.js 等
3. **保留重要工具**：Docker、Kubernetes、Redis、MongoDB、PostgreSQL 等
4. **过滤附属库**：去掉特定版本号、插件、扩展包等
5. **去重合并**：合并相似或重复的技术（如 react 和 React）
6. **限制数量**：最多返回 5 个最重要的技术栈

筛选目标：
- 突出项目的核心技术特征
- 便于开发者快速理解项目技术栈
- 适合在简历或项目展示中使用

请以JSON格式返回：
{
  "filteredStack": ["筛选后的技术栈数组"],
  "confidence": 0.9,
  "reasoning": "筛选理由说明"
}`;
  }

  /**
   * 解析技术栈筛选响应
   * 遵循尽早报错原则：解析失败直接抛出错误
   */
  private parseTechStackFilterResponse(response: string): string[] {
    const parsed = JSON.parse(response);

    if (!Array.isArray(parsed.filteredStack)) {
      throw new Error("LLM 响应格式错误：缺少 filteredStack 数组");
    }

    const filtered = parsed.filteredStack.filter(
      (item: any) => typeof item === "string" && item.trim().length > 0
    );

    if (filtered.length === 0) {
      throw new Error("LLM 响应中没有有效的技术栈项目");
    }

    return filtered;
  }

  /**
   * 验证筛选后的技术栈
   * 遵循尽早报错原则：验证失败直接抛出错误
   */
  private validateFilteredTechStack(
    filtered: string[],
    original: string[]
  ): string[] {
    // 基本验证
    if (!Array.isArray(filtered)) {
      throw new Error("LLM 返回的筛选结果不是数组格式");
    }

    if (filtered.length === 0) {
      throw new Error("LLM 筛选结果为空");
    }

    // 确保不超过原始数量
    if (filtered.length > original.length) {
      throw new Error(
        `LLM 筛选结果数量(${filtered.length})超过原始数量(${original.length})`
      );
    }

    // 限制最大数量
    if (filtered.length > 15) {
      return filtered.slice(0, 15);
    }

    return filtered;
  }

  /**
   * 提交情感分析器
   * 分析提交消息的情感风格和语言特征
   */
  private async analyzeCommitSentiment(
    input: AnalyzerInput,
    itemName: AnalysisItemName
  ): Promise<AnalysisItem> {
    const startTime = Date.now();

    try {
      // 从扩展数据中提取提交消息
      const commitMessages = this.extractCommitMessages(input.extendedData);

      if (commitMessages.length === 0) {
        return this.createAnalysisItem(
          itemName,
          "neutral",
          "No commit messages",
          false,
          startTime,
          0
        );
      }

      // 分析提交消息的情感风格
      const sentimentResult = await this.analyzeCommitMessageSentiment(
        commitMessages
      );

      return this.createAnalysisItem(
        itemName,
        sentimentResult.style,
        "commits.message",
        true,
        startTime,
        1.0
      );
    } catch (error) {
      console.error("Commit sentiment analysis failed:", error);
      return this.createAnalysisItem(
        itemName,
        "neutral",
        "commits.message",
        false,
        startTime,
        0,
        error
      );
    }
  }

  /**
   * 从扩展数据中提取提交消息
   */
  private extractCommitMessages(extendedData: any): string[] {
    const messages: string[] = [];

    try {
      // 从 repos 中提取提交消息
      if (extendedData?.repos && Array.isArray(extendedData.repos)) {
        for (const repo of extendedData.repos) {
          if (repo.commits && Array.isArray(repo.commits)) {
            for (const commit of repo.commits) {
              if (commit.message && typeof commit.message === "string") {
                messages.push(commit.message.trim());
              }
            }
          }
        }
      }

      // 从 events 中提取提交消息
      if (extendedData?.events && Array.isArray(extendedData.events)) {
        for (const event of extendedData.events) {
          if (event.type === "PushEvent" && event.payload?.commits) {
            for (const commit of event.payload.commits) {
              if (commit.message && typeof commit.message === "string") {
                messages.push(commit.message.trim());
              }
            }
          }
        }
      }
    } catch (error) {
      console.error("Failed to extract commit messages:", error);
    }

    // 去重并限制数量（取最近50条）
    return [...new Set(messages.filter((msg) => msg.length > 0))].slice(0, 50);
  }

  /**
   * 分析提交消息的情感风格
   */
  private async analyzeCommitMessageSentiment(messages: string[]): Promise<{
    style: string;
    confidence: number;
    reasoning: string;
  }> {
    try {
      const prompt = this.buildCommitSentimentPrompt(messages);
      const response = await this.aiClient.chat({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        max_tokens: 50,
      });

      const content = response.choices[0]?.message?.content || "";
      return this.parseCommitSentimentResponse(content);
    } catch (error) {
      console.error("LLM commit sentiment analysis failed:", error);
      return {
        style: "neutral",
        confidence: 0,
        reasoning: "LLM analysis failed",
      };
    }
  }

  /**
   * 构建提交情感分析提示
   */
  private buildCommitSentimentPrompt(messages: string[]): string {
    const sampleMessages = messages.slice(0, 20); // 限制到20条消息避免过长

    return `请分析以下提交消息的情感风格和语言特征：

提交消息样本：
${sampleMessages.map((msg, i) => `${i + 1}. ${msg}`).join("\n")}

请从以下风格中选择最符合的描述：
- neutral: 中性，常规的提交消息
- joking: 幽默风趣，包含玩笑或调侃
- dramatic: 戏剧化，夸张的表达
- professional: 专业严谨，商业化语言
- casual: 随意轻松，日常化表达
- witty: 机智幽默，巧妙的表达
- poetic: 诗意的，文艺化表达
- technical: 技术性强，专业术语密集
- playful: 顽皮的，充满趣味
- expressive: 富有表现力，情感丰富
- quirky: 古怪的，独特的风格
- straightforward: 直接明了，简洁清晰

如果以上都不匹配，可以用简短的英文描述自定义风格。

请直接返回选择的风格或自定义描述。`;
  }

  /**
   * 解析提交情感分析响应
   */
  private parseCommitSentimentResponse(response: string): {
    style: string;
    confidence: number;
    reasoning: string;
  } {
    try {
      const parsed = JSON.parse(response);
      return {
        style: parsed.style || "neutral",
        confidence: Math.min(Math.max(parsed.confidence || 0, 0), 1),
        reasoning: parsed.reasoning || "No reasoning provided",
      };
    } catch (error) {
      console.error("Failed to parse commit sentiment response:", error);
      return {
        style: "neutral",
        confidence: 0,
        reasoning: "Failed to parse LLM response",
      };
    }
  }

  /**
   * 创建分析项结果
   */
  private createAnalysisItem(
    name: string,
    value: string,
    source: string,
    usedLLM: boolean,
    startTime: number,
    dataCompleteness: number,
    error?: any
  ): AnalysisItem {
    return {
      name,
      value,
      source,
      usedLLM,
      metadata: {
        processingTime: Date.now() - startTime,
        dataCompleteness,
        error: error
          ? error instanceof Error
            ? error.message
            : String(error)
          : undefined,
      },
    };
  }
}
