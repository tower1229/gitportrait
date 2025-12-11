/**
 * 分析功能管理模块
 * 专门负责 GitHub 扩展数据的分析处理
 */

import { GitHubDataExpansionAnalyzer } from "@/lib/ai/analyzers/GitHubDataExpansionAnalyzer";
import { AIGatewayClient } from "@/lib/ai/core/clients/AIGatewayClient";
import type { GitHubExtendedData, ExpansionAnalysisResult } from "@/types";

/**
 * 分析管理器类
 * 负责初始化和管理 GitHub 数据分析器
 */
export class AnalysisManager {
  private analyzer: GitHubDataExpansionAnalyzer | null = null;

  constructor() {
    this.initializeAnalyzer();
  }

  /**
   * 初始化分析器
   */
  private initializeAnalyzer(): void {
    try {
      const aiClient = new AIGatewayClient();
      this.analyzer = new GitHubDataExpansionAnalyzer(aiClient);
      console.log(
        "✅ [Extended Service] GitHub Data Expansion Analyzer initialized with AI Gateway"
      );
    } catch (error) {
      console.error(
        "❌ [Extended Service] Failed to initialize analyzer:",
        error
      );
      this.analyzer = null;
    }
  }

  /**
   * 运行数据分析
   * 如果分析器可用，对扩展数据进行项目类型和技术栈分析
   */
  async runAnalysis(
    extendedData: GitHubExtendedData
  ): Promise<ExpansionAnalysisResult | null> {
    if (!this.analyzer) {
      console.log("ℹ️ [Analysis] Analyzer not available, skipping analysis");
      return null;
    }

    try {
      console.log("🚀 [Analysis] Starting GitHub data expansion analysis");
      const startTime = Date.now();

      const result = await this.analyzer.analyze(extendedData);

      const processingTime = Date.now() - startTime;
      console.log(`✅ [Analysis] Analysis completed in ${processingTime}ms`);
      console.log(`📊 [Analysis] Results:`, {
        projectType: result.projectType.primaryType,
        projectTypeConfidence: result.projectType.confidence,
        techStackCount: result.techStack.primaryStack.length,
        techStackConfidence: result.techStack.confidence,
        llmUsed: result.metadata.llmUsed,
      });

      return result;
    } catch (error) {
      console.error("❌ [Analysis] Analysis failed:", error);
      // 分析失败不影响数据保存，返回null
      return null;
    }
  }

  /**
   * 检查分析器是否可用
   */
  isAnalyzerAvailable(): boolean {
    return this.analyzer !== null;
  }

  /**
   * 重新初始化分析器
   */
  reinitializeAnalyzer(): void {
    this.analyzer = null;
    this.initializeAnalyzer();
  }
}
