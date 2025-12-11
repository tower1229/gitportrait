/**
 * 技术栈LLM分析器
 * 专门处理README内容的技术栈和项目类型分析
 */

import type { TechStackItem, ProjectType, LLMAnalysisResult } from "@/types";
import { AIGatewayClient } from "@/lib/ai/core/clients/AIGatewayClient";

export class TechStackLLMAnalyzer {
  private aiClient: AIGatewayClient;

  constructor(aiClient: AIGatewayClient) {
    this.aiClient = aiClient;
  }

  /**
   * 分析README内容中的技术栈信息
   */
  async analyzeTechStackFromReadme(
    readmeContent: string
  ): Promise<TechStackItem[]> {
    if (!readmeContent || readmeContent.trim().length < 100) {
      return [];
    }

    try {
      const prompt = this.buildTechStackAnalysisPrompt(readmeContent);

      const response = await this.aiClient.chat({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_tokens: 500,
      });

      const content = response.choices[0]?.message?.content || "";
      return this.parseTechStackResponse(content);
    } catch (error) {
      console.error("LLM tech stack analysis failed:", error);
      return [];
    }
  }

  /**
   * 分析README内容中的项目类型信息
   */
  async analyzeProjectTypeFromReadme(
    readmeContent: string
  ): Promise<{ type: ProjectType; confidence: number }[]> {
    if (!readmeContent || readmeContent.trim().length < 100) {
      return [];
    }

    try {
      const prompt = this.buildProjectTypeAnalysisPrompt(readmeContent);

      const response = await this.aiClient.chat({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_tokens: 300,
      });

      const content = response.choices[0]?.message?.content || "";
      return this.parseProjectTypeResponse(content);
    } catch (error) {
      console.error("LLM project type analysis failed:", error);
      return [];
    }
  }

  /**
   * 分析README内容
   * 统一的分析接口，返回项目类型和技术栈的综合分析结果
   */
  async analyzeReadmeContent(
    readmeContent: string
  ): Promise<LLMAnalysisResult> {
    if (!readmeContent || readmeContent.trim().length < 100) {
      return this.getEmptyAnalysisResult();
    }

    try {
      // 并行执行项目类型和技术栈分析
      const [projectTypes, techStackItems] = await Promise.all([
        this.analyzeProjectTypeFromReadme(readmeContent),
        this.analyzeTechStackFromReadme(readmeContent),
      ]);

      // 选择最佳的项目类型建议
      const bestProjectType =
        projectTypes.length > 0
          ? projectTypes[0]
          : { type: "experimental" as ProjectType, confidence: 0.3 };

      // 计算整体置信度
      const overallConfidence = this.calculateOverallConfidence(
        bestProjectType.confidence,
        techStackItems
      );

      return {
        projectTypeHints: {
          suggestedType: bestProjectType.type,
          confidence: bestProjectType.confidence,
          reasoning: `Based on README analysis, identified as ${
            bestProjectType.type
          } with ${Math.round(bestProjectType.confidence * 100)}% confidence`,
        },
        techStackHints: {
          identifiedStack: techStackItems,
          confidence: techStackItems.length > 0 ? 0.7 : 0.3,
          reasoning: `Identified ${techStackItems.length} technologies from README content`,
        },
        confidence: overallConfidence,
      };
    } catch (error) {
      console.error("README content analysis failed:", error);
      return this.getEmptyAnalysisResult();
    }
  }

  // ==================== 私有方法 ====================

  private buildTechStackAnalysisPrompt(readmeContent: string): string {
    return `请分析以下README内容，识别其中提到的技术栈、框架、库和工具。

README内容：
${readmeContent.slice(0, 2000)}

请识别以下类型的技术：
1. 编程语言 (如: JavaScript, Python, Rust, Go等)
2. Web框架 (如: React, Vue, Django, Express等)
3. 移动框架 (如: React Native, Flutter等)
4. 数据库 (如: MySQL, MongoDB, Redis等)
5. 云服务 (如: AWS, Azure, Docker等)
6. 构建工具 (如: Webpack, Vite, Gradle等)
7. 测试框架 (如: Jest, Pytest, JUnit等)

请以JSON格式返回，每个技术包含name、category、importance三个字段：
- name: 技术名称
- category: 类别 (programming_language, web_framework, mobile_framework, database, cloud_service, build_tool, testing_framework, ui_library, api_framework)
- importance: 重要性 (primary, secondary, supporting)

示例格式：
[
  {"name": "React", "category": "web_framework", "importance": "primary"},
  {"name": "TypeScript", "category": "programming_language", "importance": "primary"}
]

只返回JSON数组，不要添加其他解释。`;
  }

  private buildProjectTypeAnalysisPrompt(readmeContent: string): string {
    return `请分析以下README内容，判断这个项目最可能的类型。

README内容：
${readmeContent.slice(0, 1500)}

请从以下项目类型中选择最合适的1-3个：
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

请以JSON格式返回，包含type和confidence字段：
[
  {"type": "web_application", "confidence": 0.9},
  {"type": "library_framework", "confidence": 0.6}
]

只返回JSON数组，不要添加其他解释。`;
  }

  private parseTechStackResponse(response: string): TechStackItem[] {
    try {
      const cleanResponse = response.trim();
      const jsonMatch = cleanResponse.match(/\[[\s\S]*\]/);

      if (!jsonMatch) {
        return [];
      }

      const parsed = JSON.parse(jsonMatch[0]);

      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed
        .filter(
          (item) =>
            item &&
            typeof item.name === "string" &&
            typeof item.category === "string" &&
            typeof item.importance === "string"
        )
        .map((item) => ({
          name: item.name,
          category: item.category,
          importance: item.importance,
          confidence: 0.7, // LLM分析的置信度
        }))
        .slice(0, 15);
    } catch (error) {
      console.error("Failed to parse tech stack response:", error);
      return [];
    }
  }

  private parseProjectTypeResponse(
    response: string
  ): { type: ProjectType; confidence: number }[] {
    try {
      const cleanResponse = response.trim();
      const jsonMatch = cleanResponse.match(/\[[\s\S]*\]/);

      if (!jsonMatch) {
        return [];
      }

      const parsed = JSON.parse(jsonMatch[0]);

      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed
        .filter(
          (item) =>
            item &&
            typeof item.type === "string" &&
            typeof item.confidence === "number"
        )
        .map((item) => ({
          type: item.type as ProjectType,
          confidence: Math.min(Math.max(item.confidence, 0), 1),
        }))
        .slice(0, 3); // 最多3个类型
    } catch (error) {
      console.error("Failed to parse project type response:", error);
      return [];
    }
  }

  /**
   * 获取空的分析结果
   */
  private getEmptyAnalysisResult(): LLMAnalysisResult {
    return {
      projectTypeHints: {
        suggestedType: "experimental",
        confidence: 0.3,
        reasoning: "Insufficient README content for analysis",
      },
      techStackHints: {
        identifiedStack: [],
        confidence: 0.3,
        reasoning: "No technologies identified from README",
      },
      confidence: 0.3,
    };
  }

  /**
   * 计算整体置信度
   */
  private calculateOverallConfidence(
    projectTypeConfidence: number,
    techStackItems: TechStackItem[]
  ): number {
    const techStackConfidence =
      techStackItems.length > 0
        ? techStackItems.reduce((sum, item) => sum + item.confidence, 0) /
          techStackItems.length
        : 0.3;

    // 项目类型和技术栈的加权平均
    return projectTypeConfidence * 0.4 + techStackConfidence * 0.6;
  }
}
