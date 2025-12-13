/**
 * @deprecated LEGACY CODE - Will be completely rewritten in PRD-05 (AI Brief)
 *
 * WARNING: This file uses process.env which is NOT available in Cloudflare Workers runtime.
 * DO NOT USE for new development. See PRD-00 Infrastructure Standards.
 * TODO(PRD-05): Replace with new AI provider system using c.env dependency injection
 */

/**
 * GitHub数据扩展分析器
 * 主分析器类，协调数据预处理器、算法分析器、LLM分析器和结果融合器
 *
 * 职责：
 * - 集成所有分析组件
 * - 协调完整的分析流程
 * - 格式化分析结果和元数据
 * - 处理分析错误和异常情况
 *
 * 设计原则：
 * - 流程协调：统一管理分析流程
 * - 错误处理：简化的错误处理机制
 * - 性能优化：数据复用和批量处理
 * - 结果标准化：提供统一的输出格式
 */

import type {
  GitHubExtendedData,
  ExpansionAnalysisResult,
  ProjectTypeResult,
  TechStackResult,
  LLMAnalysisResult,
  ProcessedAnalysisData,
  AnalysisErrorType,
  GitHubDataExpansionAnalyzer as IGitHubDataExpansionAnalyzer,
} from "@/types";

import { AnalysisError } from "@/types";

import { DataPreprocessor } from "./DataPreprocessor";
import { AlgorithmAnalyzers } from "./AlgorithmAnalyzers";
import { LLMAnalyzers } from "./LLMAnalyzers";
import { ResultFuser } from "./ResultFuser";
import type { AIGatewayClient } from "@/lib/ai/core/clients/AIGatewayClient";

/**
 * 分析配置
 */
interface AnalysisConfig {
  /** 是否启用LLM分析 */
  enableLLM: boolean;
  /** LLM调用超时时间（毫秒） */
  llmTimeout: number;
  /** 分析版本 */
  version: string;
}

/**
 * GitHub数据扩展分析器实现
 */
export class GitHubDataExpansionAnalyzer
  implements IGitHubDataExpansionAnalyzer
{
  private dataPreprocessor: DataPreprocessor;
  private algorithmAnalyzers: AlgorithmAnalyzers;
  private llmAnalyzers: LLMAnalyzers | null;
  private resultFuser: ResultFuser;
  private config: AnalysisConfig;

  constructor(aiClient?: AIGatewayClient) {
    // 初始化组件
    this.dataPreprocessor = new DataPreprocessor();
    this.algorithmAnalyzers = new AlgorithmAnalyzers();
    this.llmAnalyzers = aiClient ? new LLMAnalyzers(aiClient) : null;
    this.resultFuser = new ResultFuser();

    // 配置
    this.config = {
      enableLLM: !!aiClient,
      llmTimeout: parseInt(process.env.LLM_TIMEOUT || "30000"),
      version: "1.0.0",
    };
  }

  /**
   * 分析GitHub扩展数据
   * 主要分析流程入口
   */
  async analyze(
    extendedData: GitHubExtendedData
  ): Promise<ExpansionAnalysisResult> {
    const startTime = Date.now();

    try {
      // 1. 数据预处理
      const processedData = this.preprocessData(extendedData);

      // 2. 算法分析
      const algorithmResults = this.performAlgorithmAnalysis(processedData);

      // 3. LLM分析（如果启用）
      const llmResults = await this.performLLMAnalysis(processedData);

      // 4. 结果融合
      const fusedResults = this.fuseResults(algorithmResults, llmResults);

      // 5. 生成元数据
      const metadata = this.generateMetadata(
        startTime,
        processedData,
        !!llmResults && llmResults.confidence > 0
      );

      return {
        projectType: fusedResults.projectType,
        techStack: fusedResults.techStack,
        metadata,
      };
    } catch (error) {
      // 简化的错误处理：直接抛出分析错误
      throw this.handleAnalysisError(error, "Main analysis flow");
    }
  }

  // ==================== 私有方法 ====================

  /**
   * 数据预处理
   * 统一处理和准备分析所需的数据
   */
  private preprocessData(
    extendedData: GitHubExtendedData
  ): ProcessedAnalysisData {
    try {
      return this.dataPreprocessor.preprocessForAnalysis(extendedData);
    } catch (error) {
      throw this.handleAnalysisError(error, "Data preprocessing");
    }
  }

  /**
   * 执行算法分析
   * 使用算法分析器进行项目类型和技术栈分析
   */
  private performAlgorithmAnalysis(data: ProcessedAnalysisData): {
    projectType: ProjectTypeResult;
    techStack: TechStackResult;
  } {
    try {
      const projectType = this.algorithmAnalyzers.analyzeProjectType(data);
      const techStack = this.algorithmAnalyzers.analyzeTechStack(data);

      return { projectType, techStack };
    } catch (error) {
      throw this.handleAnalysisError(error, "Algorithm analysis");
    }
  }

  /**
   * 执行LLM分析
   * 使用LLM分析器进行README内容的语义分析
   */
  private async performLLMAnalysis(
    data: ProcessedAnalysisData
  ): Promise<LLMAnalysisResult | null> {
    // 如果LLM未启用或不可用，返回null
    if (!this.config.enableLLM || !this.llmAnalyzers) {
      return null;
    }

    // 如果没有README内容，跳过LLM分析
    if (!data.readmeContent || data.readmeContent.trim().length === 0) {
      return null;
    }

    try {
      // 使用技术栈LLM分析器进行README分析
      const result = await Promise.race([
        this.llmAnalyzers.techStack.analyzeReadmeContent(data.readmeContent),
        this.createTimeoutPromise(this.config.llmTimeout),
      ]);

      return result;
    } catch (error) {
      console.error("LLM analysis failed:", error);
      // LLM分析失败时返回null，不影响整体流程
      return null;
    }
  }

  /**
   * 创建超时Promise
   */
  private createTimeoutPromise(timeout: number): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`LLM analysis timeout after ${timeout}ms`));
      }, timeout);
    });
  }

  /**
   * 融合分析结果
   * 使用结果融合器融合算法和LLM分析结果
   */
  private fuseResults(
    algorithmResults: {
      projectType: ProjectTypeResult;
      techStack: TechStackResult;
    },
    llmResults: LLMAnalysisResult | null
  ): {
    projectType: ProjectTypeResult;
    techStack: TechStackResult;
  } {
    try {
      // 如果没有LLM结果，直接返回算法结果
      if (!llmResults) {
        return algorithmResults;
      }

      // 融合项目类型结果
      const fusedProjectType = this.resultFuser.fuseProjectTypeResults(
        algorithmResults.projectType,
        llmResults
      );

      // 融合技术栈结果
      const fusedTechStack = this.resultFuser.fuseTechStackResults(
        algorithmResults.techStack,
        llmResults
      );

      return {
        projectType: fusedProjectType,
        techStack: fusedTechStack,
      };
    } catch (error) {
      console.error("Result fusion failed:", error);
      // 融合失败时返回算法结果
      return algorithmResults;
    }
  }

  /**
   * 生成分析元数据
   * 创建分析过程的元信息
   */
  private generateMetadata(
    startTime: number,
    processedData: ProcessedAnalysisData,
    llmUsed: boolean
  ): ExpansionAnalysisResult["metadata"] {
    const processingTime = Date.now() - startTime;

    // 计算数据质量评分
    const dataQuality = this.calculateDataQuality(processedData);

    return {
      processingTime,
      dataQuality,
      llmUsed,
    };
  }

  /**
   * 计算数据质量评分
   * 基于数据完整性和可用性评估数据质量
   */
  private calculateDataQuality(data: ProcessedAnalysisData): number {
    let score = 0;
    let maxScore = 0;

    // README内容质量 (权重: 30%)
    maxScore += 0.3;
    if (data.readmeContent && data.readmeContent.trim().length > 100) {
      score += 0.3;
    } else if (data.readmeContent && data.readmeContent.trim().length > 0) {
      score += 0.15;
    }

    // 技术栈文件质量 (权重: 40%)
    maxScore += 0.4;
    if (data.techStackFiles.length > 0) {
      const validFiles = data.techStackFiles.filter(
        (file) => file.content && file.content.trim().length > 0
      );
      const fileQuality = Math.min(validFiles.length / 5, 1); // 5个文件为满分
      score += 0.4 * fileQuality;
    }

    // 仓库数据质量 (权重: 20%)
    maxScore += 0.2;
    if (data.repositoryData.length > 0) {
      const repoQuality = Math.min(data.repositoryData.length / 10, 1); // 10个仓库为满分
      score += 0.2 * repoQuality;
    }

    // 语言统计质量 (权重: 10%)
    maxScore += 0.1;
    const languageCount = Object.keys(data.languageStats).length;
    if (languageCount > 0) {
      const languageQuality = Math.min(languageCount / 5, 1); // 5种语言为满分
      score += 0.1 * languageQuality;
    }

    return maxScore > 0 ? Math.min(score / maxScore, 1) : 0;
  }

  /**
   * 处理分析错误
   * 统一的错误处理机制
   */
  private handleAnalysisError(error: any, context: string): AnalysisError {
    if (error instanceof AnalysisError) {
      return error;
    }

    // 根据错误类型分类
    let errorType: AnalysisErrorType = "parsing_error";

    if (
      error.message?.includes("insufficient") ||
      error.message?.includes("missing")
    ) {
      errorType = "data_insufficient";
    } else if (
      error.message?.includes("LLM") ||
      error.message?.includes("timeout")
    ) {
      errorType = "llm_error";
    }

    const errorMessage = error instanceof Error ? error.message : String(error);

    return new (class extends Error {
      readonly type: AnalysisErrorType;
      readonly context: any;

      constructor(message: string, type: AnalysisErrorType, context: any) {
        super(message);
        this.name = "AnalysisError";
        this.type = type;
        this.context = context;
      }
    })(`${context}: ${errorMessage}`, errorType, {
      context,
      originalError: error,
    });
  }

  /**
   * 健康检查
   * 检查所有组件的可用性
   */
  healthCheck(): boolean {
    try {
      // 检查必需组件
      if (!this.dataPreprocessor.healthCheck()) return false;
      if (!this.algorithmAnalyzers.healthCheck()) return false;
      if (!this.resultFuser) return false;

      // 检查LLM组件（如果启用）
      if (this.config.enableLLM && this.llmAnalyzers) {
        if (!this.llmAnalyzers.healthCheck()) return false;
      }

      return true;
    } catch {
      return false;
    }
  }

  /**
   * 获取分析器配置
   */
  getConfig(): AnalysisConfig {
    return { ...this.config };
  }

  /**
   * 更新分析器配置
   */
  updateConfig(newConfig: Partial<AnalysisConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }
}
