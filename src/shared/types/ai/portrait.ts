/**
 * AI Portrait 四阶段流水线类型定义
 *
 * 基于四阶段 LLM 分析架构：
 * 1. Analyzer - 12项结构化分析（10项算法 + 2项LLM）
 * 2. Insight - 洞见分析：基于12项分析结果识别模式
 * 3. Gaze - 凝视分析：基于洞见生成深度人物画像
 * 4. Writer - 机灵鬼角色文案生成
 *
 * 设计原则：
 * - 类型安全优先：严格的 TypeScript 类型定义
 * - 约定大于配置：提供合理的默认值
 * - 兼容性优先：与现有 ModuleOutput 接口兼容
 *
 * 版本：V1.2 - Portrait 类型系统（四阶段流水线）
 */

import type { ModuleOutput, AnalysisItem } from "./core";
import type { UserData, GitHubExtendedData } from "../core";

// =================================================================
// Pipeline 阶段类型
// =================================================================

/**
 * Portrait Pipeline 阶段枚举
 * 四阶段流水线：Analyzer → Insight → Gaze → Writer
 */
export type PortraitPipelineStage = "analyzer" | "insight" | "gaze" | "writer";

/**
 * Portrait Pipeline 状态
 */
export type PortraitPipelineStatus =
  | "idle"
  | "running"
  | "completed"
  | "failed";

// =================================================================
// 分析项名称类型
// =================================================================

/**
 * 12项分析项名称
 * 10项算法分析 + 2项LLM分析
 */
export type AnalysisItemName =
  // 算法分析项 (10项)
  | "commit_density"
  | "commit_consistency"
  | "commit_activity_type"
  | "active_hours"
  | "weekend_dev"
  | "long_pause_gaps"
  | "language_diversity"
  | "experimental_ratio"
  | "star_to_follower_ratio"
  | "project_type"
  | "open_source_contribution"
  // LLM 分析项 (2项)
  | "commit_sentiment"
  | "tech_stack_list";

/**
 * 分析项配置接口
 * 对应 analyzer-map.json 中的配置结构
 */
export interface AnalysisItemConfig {
  /** 数据来源描述 */
  source: string;
  /** 提取器描述 */
  extractor: string;
  /** 是否需要 LLM */
  requiresLLM: boolean;
  /** 可能的取值 */
  values: string[];
}

/**
 * 分析项配置映射
 */
export type AnalyzerConfigMap = Record<AnalysisItemName, AnalysisItemConfig>;

// =================================================================
// Analyzer 模块类型
// =================================================================

/**
 * Portrait Analyzer 配置
 */
export interface PortraitAnalyzerConfig {
  /** 包含的分析项 */
  includeItems?: AnalysisItemName[];
  /** 排除的分析项 */
  excludeItems?: AnalysisItemName[];
  /** 是否启用 LLM 分析 */
  enableLLM?: boolean;
  /** LLM 调用超时（毫秒） */
  llmTimeout?: number;
}

/**
 * Portrait Analyzer 元数据
 */
export interface PortraitAnalyzerMetadata {
  /** 总处理时间（毫秒） */
  totalProcessingTime: number;
  /** 数据版本 */
  dataVersion: string;
  /** LLM 调用次数 */
  llmCallCount: number;
  /** 时间戳 */
  timestamp: number;
  /** 执行摘要 */
  summary: {
    /** 成功的分析项数量 */
    successCount: number;
    /** 总分析项数量 */
    totalCount: number;
    /** 数据质量评级 */
    dataQuality: "excellent" | "good" | "fair" | "poor";
  };
  /** 各分析项处理时间 */
  itemTimings?: Record<AnalysisItemName, number>;
  /** 错误信息列表 */
  errors?: string[];
}

/**
 * Portrait Analyzer 输出
 */
export interface PortraitAnalyzerOutput extends ModuleOutput {
  status: "success" | "error" | "partial";
  /** 12项分析结果 */
  content: AnalysisItem[];
  /** 元数据 */
  metadata: PortraitAnalyzerMetadata;
}

// =================================================================
// DeepAnalysis 模块类型
// =================================================================

/**
 * 洞见分析结果
 */
export interface InsightResult {
  /** 洞见文本 */
  text: string;
  /** 处理时间（毫秒） */
  processingTime: number;
  /** 置信度 (0-1) */
  confidence: number;
}

/**
 * 凝视画像结果
 */
export interface PortraitResult {
  /** 画像文本 */
  text: string;
  /** 处理时间（毫秒） */
  processingTime: number;
  /** 置信度 (0-1) */
  confidence: number;
}

/**
 * Portrait DeepAnalysis 元数据
 */
export interface PortraitDeepAnalysisMetadata {
  /** 洞见处理时间（毫秒） */
  insightProcessingTime: number;
  /** 画像处理时间（毫秒） */
  portraitProcessingTime: number;
  /** 总处理时间（毫秒） */
  totalProcessingTime: number;
  /** 洞见置信度 (0-1) */
  insightConfidence: number;
  /** 画像置信度 (0-1) */
  portraitConfidence: number;
  /** 输入分析项数量 */
  analysisItemsCount: number;
  /** 使用的 LLM 模型 */
  llmModel: string;
  /** 成本监控 */
  costMetrics?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
}

/**
 * Portrait DeepAnalysis 内容
 */
export interface PortraitDeepAnalysisContent {
  /** 洞见分析文本 */
  insight: string;
  /** 凝视画像文本 */
  portrait: string;
}

/**
 * Portrait DeepAnalysis 输出
 */
export interface PortraitDeepAnalysisOutput extends ModuleOutput {
  status: "success" | "error";
  /** 洞见 + 凝视内容 */
  content: PortraitDeepAnalysisContent;
  /** 整体置信度 */
  confidence: number;
  /** 元数据 */
  metadata: PortraitDeepAnalysisMetadata;
}

// =================================================================
// Writer 模块类型
// =================================================================

/**
 * Portrait Writer 元数据
 */
export interface PortraitWriterMetadata {
  /** 总处理时间（毫秒） */
  totalProcessingTime: number;
  /** 数据版本 */
  dataVersion: string;
  /** LLM 调用次数 */
  llmCallCount: number;
  /** 时间戳 */
  timestamp: number;
  /** 使用的模板 */
  usedTemplate: string;
  /** 是否基于模板 */
  templateBased: boolean;
  /** 模板路径 */
  templatePath?: string;
  /** LLM 模型 */
  llmModel: string;
}

/**
 * Portrait Writer 内容
 */
export interface PortraitWriterContent {
  /** 生成的文案 */
  generatedText: string;
  /** 使用的模板名称 */
  usedTemplate: string;
  /** 迭代次数 */
  iterations?: number;
}

/**
 * Portrait Writer 输出
 */
export interface PortraitWriterOutput extends ModuleOutput {
  status: "success" | "error";
  /** 文案内容 */
  content: PortraitWriterContent;
  /** 元数据 */
  metadata: PortraitWriterMetadata;
}

// =================================================================
// Critic 模块类型（已废弃，保留用于向后兼容）
// =================================================================

/**
 * Portrait Critic 元数据
 * @deprecated Critic 模块已移除，保留用于向后兼容
 */
export interface PortraitCriticMetadata {
  /** 总处理时间（毫秒） */
  totalProcessingTime: number;
  /** 数据版本 */
  dataVersion: string;
  /** LLM 调用次数 */
  llmCallCount: number;
  /** 时间戳 */
  timestamp: number;
  /** 模块名称 */
  module: string;
  /** 优化模式 */
  optimizationMode: string;
  /** 版本 */
  version: string;
}

/**
 * Portrait Critic 内容
 * @deprecated Critic 模块已移除，保留用于向后兼容
 */
export interface PortraitCriticContent {
  /** 优化后的文案 */
  optimizedText: string;
}

/**
 * Portrait Critic 输出
 * @deprecated Critic 模块已移除，保留用于向后兼容
 */
export interface PortraitCriticOutput extends ModuleOutput {
  status: "success" | "error";
  /** 优化后内容 */
  content: PortraitCriticContent;
  /** 元数据 */
  metadata: PortraitCriticMetadata;
}

// =================================================================
// Pipeline 输入输出类型
// =================================================================

/**
 * Portrait Pipeline 配置
 */
export interface PortraitConfig {
  /** Analyzer 配置 */
  analyzer?: PortraitAnalyzerConfig;
  /** LLM 配置覆盖 */
  llmOverrides?: {
    model?: string;
    temperature?: number;
    maxTokens?: number;
  };
  /** 超时设置（毫秒） */
  timeout?: number;
  /** 是否启用详细日志 */
  verbose?: boolean;
}

/**
 * Portrait Pipeline 输入
 */
export interface PortraitPipelineInput {
  /** GitHub 用户基础数据 */
  userData: UserData;
  /** GitHub 扩展数据 */
  extendedData: GitHubExtendedData;
  /** 用户语言偏好 */
  locale?: "en" | "zh";
  /** Pipeline 配置 */
  config?: PortraitConfig;
}

/**
 * Portrait Pipeline 输出
 */
export interface PortraitPipelineOutput {
  /** 执行状态 */
  status: "success" | "failed";
  /** Analyzer 阶段输出 */
  analyzer?: PortraitAnalyzerOutput;
  /** DeepAnalysis 阶段输出 */
  deepAnalysis?: PortraitDeepAnalysisOutput;
  /** Writer 阶段输出 */
  writer?: PortraitWriterOutput;
  /** 总处理时间（毫秒） */
  processingTime: number;
  /** 错误信息 */
  error?: string;
  /** 失败的阶段 */
  failedStage?: PortraitPipelineStage;
}

// =================================================================
// 进度报告类型
// =================================================================

/**
 * Portrait 阶段进度
 *
 * 四阶段流水线进度报告：
 * - analyzer: 12项结构化分析（0-25%）
 * - insight: 洞见分析（25-50%）
 * - gaze: 凝视分析（50-75%）
 * - writer: 文案生成（75-100%）
 */
export interface PortraitStageProgress {
  /** 当前阶段 */
  stage: PortraitPipelineStage;
  /** 进度百分比 (0-100) */
  progress: number;
  /** 进度消息 */
  message?: string;
  /** 阶段数据 */
  data?: unknown;
}

/**
 * Portrait 进度回调
 */
export type PortraitProgressCallback = (
  progress: PortraitStageProgress
) => void;

// =================================================================
// 数据库存储类型
// =================================================================

/**
 * Portrait 数据库记录
 * 用于扩展 aiPortraits 表
 */
export interface PortraitDBRecord {
  /** Analyzer 输出 (JSON) */
  analyzerOutput?: string;
  /** 洞见文本 */
  insightText?: string;
  /** 画像文本 */
  portraitText?: string;
  /** Writer 原始文案 */
  writerText?: string;
  /** 最终文案（Writer 输出） */
  finalText?: string;
  /** Pipeline 版本 */
  pipelineVersion?: string;
  /** 处理时间（毫秒） */
  processingTime?: number;
}

/**
 * Portrait 完整结果
 * 用于 API 响应
 */
export interface PortraitAPIResult {
  /** 最终文案 */
  finalText: string;
  /** Analyzer 分析结果 */
  analyzerOutput?: AnalysisItem[];
  /** 洞见文本 */
  insightText?: string;
  /** 画像文本 */
  portraitText?: string;
  /** Writer 原始文案 */
  writerText?: string;
  /** Pipeline 版本 */
  pipelineVersion: string;
  /** 处理时间 */
  processingTime: number;
  /** 语言偏好 */
  locale?: "en" | "zh";
}

// =================================================================
// API 响应类型
// =================================================================

/**
 * Portrait 状态响应
 * AI生图功能独立化改造：添加分离的状态字段
 */
export interface PortraitStatusResponse {
  /** 当前状态（向后兼容） */
  status: "generating" | "done" | "failed" | null;
  /** AI 分析状态：generating|analyzer|insight|gaze|writer|done|failed|null */
  analysisStatus?: "generating" | "analyzer" | "insight" | "gaze" | "writer" | "done" | "failed" | null;
  /** 图片生成状态：not_generated|ready_prompt|generating_prompt|generating_image|uploading|done|failed|null */
  imageStatus?: "not_generated" | "ready_prompt" | "generating_prompt" | "generating_image" | "uploading" | "done" | "failed" | null;
  /** 当前生成阶段（仅在 generating 时返回） */
  stage?: PortraitPipelineStage;
  /** Portrait ID */
  portraitId?: string;
  /** 最终文案 */
  finalText?: string;
  /** 已生成的图片 URL */
  imageUrl?: string;
  /** 错误信息 */
  error?: string;
  /** 是否可以重新生成 */
  canRegenerate: boolean;
  /** 分析使用的数据版本标签 (PRD: AI分析配额优化与数据版本提示) */
  analysisDataVersion?: string | null;
}

/**
 * Portrait 详情响应
 */
export interface PortraitDetailResponse {
  /** Portrait ID */
  portraitId: string;
  /** 状态 */
  status: "generating" | "done" | "failed";
  /** 完整结果 */
  result?: PortraitAPIResult;
  /** 错误信息 */
  error?: string;
  /** 创建时间 */
  createdAt: number;
  /** 更新时间 */
  updatedAt: number;
}

// =================================================================
// LLM 配置类型
// =================================================================

/**
 * Portrait LLM 配置
 */
export interface PortraitLLMConfig {
  /** Analyzer LLM 分析项配置 */
  analyzer: {
    model: string;
    temperature: number;
    maxTokens: number;
  };
  /** DeepAnalysis 洞见配置 */
  insight: {
    model: string;
    temperature: number;
    maxTokens: number;
  };
  /** DeepAnalysis 凝视配置 */
  gaze: {
    model: string;
    temperature: number;
    maxTokens: number;
  };
  /** Writer 配置 */
  writer: {
    model: string;
    temperature: number;
    maxTokens: number;
  };
}

/**
 * 默认 LLM 配置
 */
export const DEFAULT_PORTRAIT_LLM_CONFIG: PortraitLLMConfig = {
  analyzer: {
    model: "gpt-4o",
    temperature: 0.3,
    maxTokens: 512,
  },
  insight: {
    model: "gpt-4o",
    temperature: 0.5,
    maxTokens: 1024,
  },
  gaze: {
    model: "gpt-4o",
    temperature: 0.5,
    maxTokens: 1024,
  },
  writer: {
    model: "gpt-4o",
    temperature: 0.5,
    maxTokens: 1024,
  },
};

// =================================================================
// 错误类型
// =================================================================

/**
 * Portrait 错误类型
 */
export type PortraitErrorType =
  | "analyzer_failed"
  | "deep_analysis_failed"
  | "insight_failed"
  | "gaze_failed"
  | "writer_failed"
  | "validation_failed"
  | "timeout"
  | "api_error"
  | "data_incomplete"
  | "unknown";

/**
 * Portrait 错误接口
 */
export interface PortraitError {
  type: PortraitErrorType;
  message: string;
  stage: PortraitPipelineStage;
  timestamp: number;
  details?: unknown;
}

/**
 * 创建 Portrait 错误的工具函数类型
 */
export type CreatePortraitError = (
  type: PortraitErrorType,
  message: string,
  stage: PortraitPipelineStage,
  details?: unknown
) => PortraitError;
