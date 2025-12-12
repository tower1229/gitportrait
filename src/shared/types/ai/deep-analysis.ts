/**
 * AI 深度分析模块类型定义
 *
 * 基于双步骤 LLM 分析架构：
 * 1. 洞见分析 (InsightAnalyzer) - 模式识别和特征提取
 * 2. 凝视分析 (GazeAnalyzer) - 深度画像生成
 *
 * 设计原则：
 * - 类型安全优先：严格的 TypeScript 类型定义
 * - 约定大于配置：提供合理的默认值
 * - 尽早报错退出：明确的必需字段和验证
 * - 兼容性优先：与现有 ModuleOutput 接口兼容
 *
 * 版本：V1.0 - AI 类型系统整合
 * 状态：深度分析类型定义
 */

import type { ModuleOutput, ProgressCallback } from "./core";

// =================================================================
// 核心深度分析结果类型
// =================================================================

/**
 * 深度分析结果接口
 * 包含洞见和画像两个分析步骤的完整结果
 */
export interface DeepAnalysisResult {
  /** 洞见分析结果 - 模式识别和特征提取的文本 */
  insight: string;

  /** 用户画像文本 - 最终的深度分析描述 */
  portrait: string;

  /** 整体置信度 (0-1) - 综合洞见和画像的置信度 */
  confidence: number;

  /** 分析过程的详细元数据 */
  metadata: {
    /** 洞见分析处理时间（毫秒） */
    insightProcessingTime: number;

    /** 画像分析处理时间（毫秒） */
    portraitProcessingTime: number;

    /** 总处理时间（毫秒） */
    totalProcessingTime: number;

    /** 洞见分析置信度 (0-1) */
    insightConfidence: number;

    /** 画像分析置信度 (0-1) */
    portraitConfidence: number;

    /** 输入分析项数量 */
    analysisItemsCount: number;

    /** 使用的 LLM 模型 */
    llmModel: string;

    /** 模板版本信息 */
    templateVersions: {
      insight: string;
      gaze: string;
    };

    /** 成本监控信息 */
    costMetrics?: {
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      estimatedCost: number;
      costBreakdown: {
        inputCost: number;
        outputCost: number;
      };
    };
  };
}

/**
 * 深度分析输出接口
 * 兼容现有的 ModuleOutput 结构
 */
export interface DeepAnalysisOutput extends ModuleOutput {
  content: DeepAnalysisResult;
}

// =================================================================
// 分析器接口定义
// =================================================================

/**
 * 洞见分析器接口
 * 负责模式识别和特征提取
 */
export interface InsightAnalyzer {
  /**
   * 执行洞见分析
   * @param analysisItems 分析项数组，来自 AnalyzerOutput
   * @param onProgress 进度回调函数
   * @returns 洞见分析结果
   */
  analyze(analysisItems: any[], onProgress?: ProgressCallback): Promise<string>;
}

/**
 * 凝视分析器接口
 * 负责深度画像生成
 */
export interface GazeAnalyzer {
  /**
   * 执行凝视分析
   * @param insight 洞见分析结果
   * @param analysisItems 原始分析项
   * @param onProgress 进度回调函数
   * @returns 用户画像文本
   */
  analyze(
    insight: string,
    analysisItems: any[],
    onProgress?: ProgressCallback
  ): Promise<string>;
}

// =================================================================
// 进度和错误类型
// =================================================================

/**
 * 深度分析阶段枚举
 */
export type DeepAnalysisStage = "insight" | "gaze" | "complete";

/**
 * 深度分析进度回调
 */
export interface DeepAnalysisProgressCallback {
  (stage: DeepAnalysisStage, progress: number, message: string): void;
}

/**
 * 深度分析错误类型
 */
export type DeepAnalysisErrorType =
  | "insight_failed"
  | "gaze_failed"
  | "validation_failed"
  | "timeout"
  | "api_error"
  | "unknown";

/**
 * 深度分析错误接口
 */
export interface DeepAnalysisError {
  type: DeepAnalysisErrorType;
  message: string;
  stage: DeepAnalysisStage;
  timestamp: number;
  details?: any;
}

/**
 * 创建深度分析错误的工具函数类型
 */
export type CreateDeepAnalysisError = (
  type: DeepAnalysisErrorType,
  message: string,
  stage: DeepAnalysisStage,
  details?: any
) => DeepAnalysisError;

// =================================================================
// 配置类型
// =================================================================

/**
 * 深度分析配置接口
 */
export interface DeepAnalysisConfig {
  /** 洞见分析配置 */
  insight: InsightLLMConfig;
  /** 凝视分析配置 */
  gaze: GazeLLMConfig;
  /** 验证规则 */
  validation: ValidationRules;
  /** 超时设置（毫秒） */
  timeout: number;
  /** 重试次数 */
  maxRetries: number;
}

/**
 * 洞见分析 LLM 配置
 */
export interface InsightLLMConfig {
  /** 模型名称 */
  model: string;
  /** 最大输出 token 数 */
  maxOutputTokens: number;
  /** 温度设置 */
  temperature: number;
  /** 系统提示词 */
  systemPrompt: string;
  /** 用户提示词模板 */
  userPromptTemplate: string;
}

/**
 * 凝视分析 LLM 配置
 */
export interface GazeLLMConfig {
  /** 模型名称 */
  model: string;
  /** 最大输出 token 数 */
  maxOutputTokens: number;
  /** 温度设置 */
  temperature: number;
  /** 系统提示词 */
  systemPrompt: string;
  /** 用户提示词模板 */
  userPromptTemplate: string;
}

/**
 * 验证规则接口
 */
export interface ValidationRules {
  /** 最小洞见长度 */
  minInsightLength: number;
  /** 最大洞见长度 */
  maxInsightLength: number;
  /** 最小画像长度 */
  minPortraitLength: number;
  /** 最大画像长度 */
  maxPortraitLength: number;
  /** 最小分析项数量 */
  minAnalysisItems: number;
  /** 最大分析项数量 */
  maxAnalysisItems: number;
  /** 必需的关键词 */
  requiredKeywords: string[];
  /** 禁止的关键词 */
  forbiddenKeywords: string[];
}

// =================================================================
// 工具函数类型
// =================================================================

/**
 * 验证分析项的工具函数类型
 */
export type ValidateAnalysisItems = (items: any[]) => boolean;

/**
 * 格式化分析项用于提示词的工具函数类型
 */
export type FormatAnalysisItemsForPrompt = (items: any[]) => string;

// =================================================================
// 默认配置常量
// =================================================================

/**
 * 默认洞见分析配置
 */
export const DEFAULT_INSIGHT_CONFIG: InsightLLMConfig = {
  model: "claude-3-sonnet-20240229",
  maxOutputTokens: 1000,
  temperature: 0.7,
  systemPrompt: "你是一个专业的用户行为分析师，擅长从数据中识别模式和特征。",
  userPromptTemplate: "基于以下分析项，请提供洞见分析：{analysisItems}",
};

/**
 * 默认凝视分析配置
 */
export const DEFAULT_GAZE_CONFIG: GazeLLMConfig = {
  model: "claude-3-sonnet-20240229",
  maxOutputTokens: 1500,
  temperature: 0.8,
  systemPrompt: "你是一个专业的用户画像分析师，擅长生成生动有趣的用户描述。",
  userPromptTemplate: "基于洞见分析：{insight}，请生成用户画像。",
};

/**
 * 默认验证规则
 */
export const DEFAULT_VALIDATION_RULES: ValidationRules = {
  minInsightLength: 100,
  maxInsightLength: 800,
  minPortraitLength: 200,
  maxPortraitLength: 1200,
  minAnalysisItems: 1,
  maxAnalysisItems: 100,
  requiredKeywords: ["用户", "特征", "模式"],
  forbiddenKeywords: ["错误", "失败", "无效"],
};

/**
 * 默认深度分析配置
 */
export const DEFAULT_DEEP_ANALYSIS_CONFIG: DeepAnalysisConfig = {
  insight: DEFAULT_INSIGHT_CONFIG,
  gaze: DEFAULT_GAZE_CONFIG,
  validation: DEFAULT_VALIDATION_RULES,
  timeout: 30000,
  maxRetries: 3,
};
