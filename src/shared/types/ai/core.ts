/**
 * AI 系统核心类型定义
 *
 * 包含：
 * - AI 生成请求类型
 * - 进度回调类型
 * - 通用 AI 接口类型
 *
 * 版本：V1.0 - AI 类型系统整合
 * 状态：核心类型定义
 */

// 直接导入类型，避免循环依赖
import type { UserData } from "../core";
import type { GitHubExtendedData } from "../core";

// =================================================================
// 分析器输入类型
// =================================================================

/**
 * 分析器输入接口
 * 包含分析器执行所需的所有输入数据
 */
export interface AnalyzerInput {
  /** 基础用户数据 */
  userData: UserData;
  /** GitHub 扩展数据 */
  extendedData: GitHubExtendedData;
  /** 分析配置（可选） */
  config?: {
    includeItems?: string[];
    excludeItems?: string[];
    enableLLM?: boolean;
    llmTimeout?: number;
  };
}

// =================================================================
// 基础类型定义
// =================================================================

/**
 * 分析项结果接口
 * 对应 analyzer-map.json 中的分析项结构
 */
export interface AnalysisItem {
  /** 分析项名称，对应 analyzer-map.json 中的 key */
  name: string;
  /** 分析结果值，来自 analyzer-map.json 中的 values 数组 */
  value: string;
  /** 数据源描述 */
  source: string;
  /** 是否使用了 LLM 分析 */
  usedLLM: boolean;
  /** 原始数据（用于调试和验证） */
  rawData?: any;
  /** 分析过程元数据 */
  metadata?: {
    /** 处理时间（毫秒） */
    processingTime: number;
    /** 数据完整性评分 (0-1) */
    dataCompleteness: number;
    /** 错误信息（如果有） */
    error?: string;
    /** 额外元数据字段（用于特定分析项） */
    [key: string]: unknown;
  };
}

// =================================================================
// AI 生成请求类型
// =================================================================

/**
 * AI 生成请求接口
 * 用于 AI 描述生成系统的主要输入
 */
export interface GenerationRequest {
  /** GitHub 用户基础数据 */
  githubData: UserData;
  /** GitHub 扩展数据 */
  githubExtendedData: GitHubExtendedData;
  /** 生成选项 */
  options?: GenerationOptions;
}

/**
 * AI 生成选项
 */
export interface GenerationOptions {
  /** 强制刷新数据 */
  forceRefresh?: boolean;
  /** 快速模式 */
  quickMode?: boolean;
  /** 启用优化 */
  optimizationEnabled?: boolean;
  /** 启用质量评估 */
  enableQualityAssessment?: boolean;
}

// =================================================================
// 进度回调类型
// =================================================================

/**
 * 重载的进度回调函数类型
 * 支持传统的字符串格式和新的自描述数据格式
 */
export interface ProgressCallback {
  // 传统格式：字符串内容
  (message: string, chunk: string, isComplete: boolean, stage: string): void;

  // 新格式：支持自描述数据
  (
    message: string,
    data: any, // 自描述数据，类型由具体实现定义
    isComplete: boolean,
    stage: string
  ): void;
}

// =================================================================
// 通用 AI 接口类型
// =================================================================

/**
 * 基础模块输出接口
 * 所有 AI 模块的标准输出格式
 */
export interface ModuleOutput {
  status: "success" | "error" | "partial";
  content: any;
  error_details?: string;
  processing_time?: number;
  confidence?: number;
  metadata?: Record<string, any>;
}

/**
 * 模块类型枚举
 */
export type ModuleType = "analyzer" | "deep-analysis" | "writer" | "critic";

/**
 * 模块执行结果
 */
export interface ModuleExecutionResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  processingTime: number;
  timestamp: number;
  metadata?: {
    tokensUsed?: number;
    apiCalls?: number;
    cacheHit?: boolean;
    confidence?: number;
  };
}

/**
 * AI 生成结果接口
 * 包含最终文本和元数据信息
 */
export interface GenerationResult {
  finalText: string;
  metadata: {
    strategy: string;
    iterations: number;
    executionTime: number;
    moduleHealth: Record<string, boolean>;
  };
  debugInfo?: {
    analyzerOutput: any;
    deepAnalysisOutput: any;
    writerOutput: any;
    criticOutput: any;
  };
}

/**
 * 兼容的写作器输出接口
 * 保持与现有业务代码的兼容性，同时支持调试平台需求
 */
export interface WriterOutput extends ModuleOutput {
  content: {
    generatedText: string;
    usedTemplate: string;
    iterations?: number;
    qualityScore?: number;
  };
  // 兼容调试平台的字段
  sections?: {
    introduction: string;
    highlights: string;
    analysis: string;
    conclusion: string;
  };
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    wordCount?: number;
    processingTime?: number;
    summary?: {
      successCount: number;
      totalCount: number;
      dataQuality: "excellent" | "good" | "fair" | "poor";
    };
    writerModuleVersion?: string;
    templateBased?: boolean;
    templatePath?: string;
    llmModel?: string;
  };
}

/**
 * 兼容的评论器输出接口
 * 保持与现有业务代码的兼容性，同时支持调试平台需求
 */
export interface CriticOutput extends ModuleOutput {
  content: {
    optimizedText: string;
  };
  // 兼容调试平台的字段
  score?: number;
  feedback?: string[];
  suggestions?: string[];
  approved?: boolean;
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    processingTime?: number;
    module?: string;
    optimizationMode?: string;
    version?: string;
  };
}

/**
 * 兼容的分析器输出接口
 * 保持与现有业务代码的兼容性，同时支持调试平台需求
 */
export interface AnalyzerOutput extends ModuleOutput {
  content: AnalysisItem[];
  // 兼容调试平台的字段
  results?: AnalysisItem[];
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    errors?: string[];
    summary?: {
      successCount: number;
      totalCount: number;
      dataQuality: "excellent" | "good" | "fair" | "poor";
    };
  };
}

// =================================================================
// 质量评估类型
// =================================================================

/**
 * 质量维度评估
 */
export interface QualityDimensions {
  humor: number;
  compliance: number;
  originality: number;
  naturalness: number;
  relevance: number;
}

/**
 * 指标分析结果
 */
export interface MetricAnalysis {
  metric: string;
  value: number;
  valence:
    | "highly_positive"
    | "positive"
    | "neutral"
    | "negative"
    | "highly_negative";
  analysis: string;
  talkingPoint?: string;
  confidence?: number;
  contextualWeight?: number;
  patternRelevance?: number;
}
