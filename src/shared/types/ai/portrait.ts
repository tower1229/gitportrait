/**
 * AI Portrait Draw 类型定义
 *
 * 独立的 AI 画像生成模块类型系统，用于图片生成和管理：
 * - 图片生成状态跟踪
 * - 画像历史管理
 * - 配额管理
 *
 * 设计原则：
 * - 类型安全优先：严格的 TypeScript 类型定义
 * - 独立模块：与 AI Analysis 完全分离
 * - 专注画像：只包含图片生成相关功能
 *
 * 版本：V2.0 - AI 画像独立类型系统（拆分后）
 */

import type { UserData, GitHubExtendedData } from "../core";
import type { ModuleOutput } from "./core";

// =================================================================
// 画像状态类型
// =================================================================

/**
 * 画像生成状态
 */
export type PortraitStatus =
  | "not_generated"
  | "ready_prompt"
  | "generating_prompt"
  | "generating_image"
  | "ready_image" // 新增：图片生成完成，等待触发上传
  | "uploading"
  | "done"
  | "failed";

// =================================================================
// 画像数据类型
// =================================================================

/**
 * 画像数据
 * 用于图片生成和展示
 */
export interface PortraitData {
  /** 画像 ID */
  id: string;
  /** 用户 ID */
  userId: string;
  /** 关联的分析 ID（可选） */
  analysisId?: string | null;
  /** 英文标语 */
  tagline: string;
  /** 图片 URL */
  imageUrl?: string | null;
  /** 用户语言偏好 */
  locale: string;
  /** 图片生成状态 */
  status: PortraitStatus;
  /** 错误信息 */
  errorMessage?: string | null;
  /** 创建时间 */
  createdAt: number;
  /** 更新时间 */
  updatedAt: number;
}

// =================================================================
// API 响应类型
// =================================================================

/**
 * 阶段超时信息
 */
export interface StageTimeoutInfo {
  /** 阶段开始时间戳（毫秒） */
  startedAt: number;
  /** 已耗时（毫秒） */
  elapsed: number;
  /** 超时阈值（毫秒，默认 30000） */
  timeoutThreshold: number;
  /** 是否已超时 */
  isTimeout: boolean;
}

/**
 * 画像状态响应
 */
export interface PortraitStatusResponse {
  /** 画像 ID */
  portraitId: string;
  /** 图片生成状态 */
  status: PortraitStatus;
  /** 图片 URL（如果已生成） */
  imageUrl?: string;
  /** 标语 */
  tagline?: string;
  /** 错误信息 */
  error?: string;
  /** 剩余配额 */
  remainingQuota?: number;
  /** 任务开始时间（毫秒时间戳，用于超时检测）- 向后兼容，建议使用结构化超时信息 */
  startedAt?: number;
  /** 已耗时（毫秒，用于超时检测）- 向后兼容，建议使用结构化超时信息 */
  elapsed?: number;
  /** 超时阈值（毫秒，30秒）- 向后兼容，建议使用结构化超时信息 */
  timeoutThreshold?: number;
  /** 是否已超时（后端检测）- 向后兼容，建议使用结构化超时信息 */
  isTimeout?: boolean;
  /** 各阶段开始时间 */
  promptGenerationStartedAt?: number;
  imageGenerationStartedAt?: number;
  uploadStartedAt?: number;
  /** 失败阶段标识（仅 failed 状态时返回） */
  failedStage?: "prompt" | "image" | "upload";
  /** 结构化超时信息（替代旧的扁平字段） */
  promptTimeout?: StageTimeoutInfo;
  imageTimeout?: StageTimeoutInfo;
  uploadTimeout?: StageTimeoutInfo;
}

/**
 * 画像详情响应
 */
export interface PortraitDetailResponse {
  /** 画像 ID */
  portraitId: string;
  /** 状态 */
  status: PortraitStatus;
  /** 创建时间 */
  createdAt: string;
  /** 更新时间 */
  updatedAt: string;
  /** 图片 URL */
  imageUrl?: string;
  /** 错误信息 */
  error?: string;
  /** 是否有分析结果（通过 analysisId 关联） */
  hasAnalysis: boolean;
  /** 是否有图片 */
  hasImage: boolean;
}

/**
 * 画像历史项
 */
export interface PortraitHistoryItem {
  /** 画像 ID */
  portraitId: string;
  /** 标语 */
  tagline: string;
  /** 图片 URL */
  imageUrl?: string;
  /** 状态 */
  status: PortraitStatus;
  /** 创建时间 */
  createdAt: string;
  /** 是否有分析结果 */
  hasAnalysis: boolean;
  /** 是否有图片 */
  hasImage: boolean;
}

/**
 * 画像历史响应
 */
export interface PortraitHistoryResponse {
  /** 历史记录列表 */
  items: PortraitHistoryItem[];
  /** 下一页游标 */
  nextCursor?: string;
}

// =================================================================
// 配额类型
// =================================================================

/**
 * 画像配额信息
 */
export interface PortraitQuotaInfo {
  /** 是否可以生成 */
  canGenerate: boolean;
  /** 配额类型 */
  quotaType: "monthly" | "none";
  /** @deprecated Always 0 — Pro uses monthly quota only */
  lifetimeRemaining: number;
  /** 月度剩余次数 */
  monthlyRemaining: number;
  /** 是否为 Pro 用户 */
  isPro: boolean;
  /** 月度重置时间 */
  monthlyResetAt?: number;
  /** 显示文本 */
  displayText: string;
  /** 是否已耗尽 */
  isExhausted: boolean;
  /** 是否显示升级提示 */
  showUpgrade: boolean;
  /** 下次可用时间 */
  nextAvailableAt?: number;
}

// =================================================================
// 生成请求类型
// =================================================================

/**
 * 画像生成请求
 */
export interface PortraitGenerateRequest {
  /** 生成来源 */
  source: "brief" | "portraitId";
  /** 画像 ID（当 source 为 portraitId 时必需） */
  portraitId?: string;
}

/**
 * 生成结果动作类型
 */
export type GenerateActionTaken =
  | "new" // 创建了新任务
  | "resumed" // 从中断位置继续
  | "already_done" // 任务已完成，直接返回
  | "in_progress"; // 任务正在处理中

/**
 * 画像生成结果
 */
export interface PortraitGenerateResult {
  /** 画像 ID */
  portraitId: string;
  /** 状态 */
  status: PortraitStatus;
  /** 图片 URL（如果已生成） */
  imageUrl?: string;
  /** 剩余配额 */
  remainingQuota: number;
  /** 执行的操作类型 */
  actionTaken: GenerateActionTaken;
  /** 续传从哪个阶段继续 */
  resumedFrom?: "prompt" | "image" | "upload";
  /** 是否消耗了配额 */
  quotaConsumed: boolean;
  /** 是否可以从中断位置继续（用于状态恢复）- 向后兼容，建议使用 actionTaken */
  canResume?: boolean;
  /** 从哪个步骤继续（用于状态恢复）- 向后兼容，建议使用 resumedFrom */
  resumeFrom?: "prompt" | "image";
}

// =================================================================
// 错误类型
// =================================================================

/**
 * 画像错误类型
 */
export type PortraitErrorType =
  | "quota_exhausted"
  | "generation_failed"
  | "upload_failed"
  | "validation_failed"
  | "api_error"
  | "unknown";

/**
 * 画像错误接口
 */
export interface PortraitError {
  type: PortraitErrorType;
  message: string;
  timestamp: number;
  details?: unknown;
}

// =================================================================
// Pipeline 类型（用于 AI Analysis 流水线）
// =================================================================

/**
 * Portrait Pipeline 输入
 * 用于 AI Analysis 流水线的输入数据
 */
export interface PortraitPipelineInput {
  /** 用户ID（用于缓存和版本检查） */
  userId?: string;
  /** GitHub 用户基础数据 */
  userData: UserData;
  /** GitHub 扩展数据 */
  extendedData: GitHubExtendedData;
  /** 用户语言偏好 */
  locale?: "en" | "zh";
  /** Pipeline 配置 */
  config?: {
    analyzer?: {
      includeItems?: string[];
      excludeItems?: string[];
      enableLLM?: boolean;
      llmTimeout?: number;
    };
    llmOverrides?: {
      model?: string;
      temperature?: number;
      maxTokens?: number;
    };
    timeout?: number;
    verbose?: boolean;
  };
}

/**
 * Portrait Pipeline 输出
 * AI Analysis 流水线的输出结果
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
// Pipeline 阶段和状态类型
// =================================================================

/**
 * Portrait Pipeline 阶段
 */
export type PortraitPipelineStage = "analyzer" | "insight" | "gaze" | "writer";

/**
 * Portrait Pipeline 状态
 */
export type PortraitPipelineStatus =
  | "idle"
  | "generating"
  | "analyzer"
  | "insight"
  | "gaze"
  | "writer"
  | "done"
  | "failed";

// =================================================================
// Pipeline 模块输出类型（占位符，实际类型应在使用时定义）
// =================================================================

/**
 * Portrait Analyzer 输出
 */
export interface PortraitAnalyzerOutput extends ModuleOutput {
  status: "success" | "error" | "partial";
  content: unknown;
  metadata: PortraitAnalyzerMetadata;
}

/**
 * Portrait Analyzer 元数据
 */
export interface PortraitAnalyzerMetadata {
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
  /** 各项分析的处理时间（毫秒） */
  itemTimings?: Record<string, number>;
}

/**
 * Portrait DeepAnalysis 输出
 */
export interface PortraitDeepAnalysisOutput extends ModuleOutput {
  status: "success" | "error";
  content: PortraitDeepAnalysisContent;
  metadata: PortraitDeepAnalysisMetadata;
}

/**
 * Portrait DeepAnalysis 内容
 */
export interface PortraitDeepAnalysisContent {
  insight: string;
  portrait: string;
}

/**
 * Portrait DeepAnalysis 元数据
 */
export interface PortraitDeepAnalysisMetadata {
  insightProcessingTime: number;
  portraitProcessingTime: number;
  totalProcessingTime: number;
  analysisItemsCount: number;
  llmModel: string;
  costMetrics?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
}

/**
 * Portrait Writer 输出
 */
export interface PortraitWriterOutput extends ModuleOutput {
  status: "success" | "error";
  content: PortraitWriterContent;
  metadata: PortraitWriterMetadata;
}

/**
 * Portrait Writer 内容
 */
export interface PortraitWriterContent {
  generatedText: string;
  tagline: string;
  why?: string[];
  locale: "en" | "zh";
  usedTemplate?: string;
  iterations?: number;
}

/**
 * Portrait Writer 元数据
 */
export interface PortraitWriterMetadata {
  processingTime: number;
  llmModel: string;
  timestamp: number;
  writerModuleVersion?: string;
  usedTemplate?: string;
  templateBased?: boolean;
  templatePath?: string;
  costMetrics?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
}

// =================================================================
// Pipeline 配置类型
// =================================================================

/**
 * Portrait Pipeline 配置
 */
export interface PortraitConfig {
  analyzer?: PortraitAnalyzerConfig;
  llmOverrides?: PortraitLLMConfig;
  timeout?: number;
  verbose?: boolean;
}

/**
 * Portrait Analyzer 配置
 */
export interface PortraitAnalyzerConfig {
  includeItems?: string[];
  excludeItems?: string[];
  enableLLM?: boolean;
  llmTimeout?: number;
}

/**
 * Portrait LLM 配置
 */
export interface PortraitLLMConfig {
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

/**
 * 默认 Portrait LLM 配置
 */
export const DEFAULT_PORTRAIT_LLM_CONFIG: PortraitLLMConfig = {
  model: "gpt-4o-mini",
  temperature: 0.7,
  maxTokens: 2000,
};

// =================================================================
// Pipeline 进度类型
// =================================================================

/**
 * Portrait 阶段进度
 */
export interface PortraitStageProgress {
  stage: PortraitPipelineStage;
  progress: number; // 0-100
  message?: string;
  data?: unknown;
}

/**
 * Portrait 进度回调函数
 */
export type PortraitProgressCallback = (
  progress: PortraitStageProgress
) => void;

// =================================================================
// Analyzer 配置类型（从 core 类型复用）
// =================================================================

/**
 * 分析项名称
 */
export type AnalysisItemName = string;

/**
 * 分析项配置
 */
export interface AnalysisItemConfig {
  name: AnalysisItemName;
  enabled: boolean;
  config?: Record<string, unknown>;
}

/**
 * Analyzer 配置映射
 */
export type AnalyzerConfigMap = Record<AnalysisItemName, AnalysisItemConfig>;
