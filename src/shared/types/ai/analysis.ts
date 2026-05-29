/**
 * AI Analysis 类型定义
 *
 * 独立的 AI 分析模块类型系统，用于 4-stage 分析流水线：
 * 1. Analyzer - 多维结构化分析
 * 2. Insight - 洞见分析：基于多维分析结果识别模式
 * 3. Gaze - 凝视分析：基于洞见生成深度人物画像
 * 4. Writer - 机灵鬼角色文案生成
 *
 * 设计原则：
 * - 类型安全优先：严格的 TypeScript 类型定义
 * - 独立模块：与 AI Portrait Draw 完全分离
 * - 兼容性：复用公共基础类型
 *
 * 版本：V1.0 - AI 分析独立类型系统
 */

import type { ModuleOutput, AnalysisItem, AnalyzerInput } from "./core";
import type { UserData, GitHubExtendedData } from "../core";

// =================================================================
// 分析状态和阶段类型
// =================================================================

/**
 * AI 分析状态（四阶段独立 HTTP 触发）
 */
export type AnalysisStatus =
  | "idle"
  | "done"
  | "failed"
  // Stage 1
  | "generating_analyzer"
  | "ready_insight"
  // Stage 2
  | "generating_insight"
  | "ready_gaze"
  // Stage 3
  | "generating_gaze"
  | "ready_writer"
  // Stage 4
  | "generating_writer"
  // Legacy statuses (read-only compat)
  | "generating"
  | "analyzer"
  | "insight"
  | "gaze"
  | "writer";

/**
 * AI 分析阶段
 */
export type AnalysisStage = "analyzer" | "insight" | "gaze" | "writer";

/** Failed stage identifier (same as AnalysisStage) */
export type AnalysisFailedStage = AnalysisStage;

/** Legacy in-progress status values (pre four-stage split) */
export const LEGACY_ANALYSIS_IN_PROGRESS_STATUSES = [
  "generating",
  "analyzer",
  "insight",
  "gaze",
  "writer",
] as const;

/** Current in-progress status values */
export const ANALYSIS_IN_PROGRESS_STATUSES = [
  "generating_analyzer",
  "ready_insight",
  "generating_insight",
  "ready_gaze",
  "generating_gaze",
  "ready_writer",
  "generating_writer",
  ...LEGACY_ANALYSIS_IN_PROGRESS_STATUSES,
] as const;

export type AnalysisInProgressStatus =
  (typeof ANALYSIS_IN_PROGRESS_STATUSES)[number];

/**
 * Whether analysis is still in progress (including ready_* waiting for continue)
 */
export function isAnalysisInProgress(status: AnalysisStatus): boolean {
  return (ANALYSIS_IN_PROGRESS_STATUSES as readonly string[]).includes(status);
}

/**
 * Map status (+ optional stage) to UI progress percentage
 */
export function getAnalysisProgress(
  status: AnalysisStatus,
  stage?: AnalysisStage
): number {
  switch (status) {
    case "generating_analyzer":
    case "analyzer":
      return 12;
    case "ready_insight":
      return 25;
    case "generating_insight":
    case "insight":
      return 37;
    case "ready_gaze":
      return 50;
    case "generating_gaze":
    case "gaze":
      return 62;
    case "ready_writer":
      return 75;
    case "generating_writer":
    case "writer":
      return 87;
    case "generating":
      return stage ? getAnalysisProgress(stage as AnalysisStatus, stage) : 0;
    case "done":
      return 100;
    default:
      if (stage) {
        switch (stage) {
          case "analyzer":
            return 25;
          case "insight":
            return 50;
          case "gaze":
            return 75;
          case "writer":
            return 90;
        }
      }
      return 0;
  }
}

/**
 * Derive active stage for UI from status
 */
export function getAnalysisStageFromStatus(
  status: AnalysisStatus,
  stage?: AnalysisStage
): AnalysisStage | undefined {
  switch (status) {
    case "generating_analyzer":
    case "ready_insight":
      return "analyzer";
    case "generating_insight":
    case "ready_gaze":
      return "insight";
    case "generating_gaze":
    case "ready_writer":
      return "gaze";
    case "generating_writer":
      return "writer";
    case "generating":
    case "analyzer":
    case "insight":
    case "gaze":
    case "writer":
      return stage ?? (status === "generating" ? undefined : (status as AnalysisStage));
    default:
      return stage;
  }
}

/**
 * Whether frontend should call POST /continue
 */
export function analysisStatusRequiresContinue(
  status: AnalysisStatus
): boolean {
  return (
    status === "ready_insight" ||
    status === "ready_gaze" ||
    status === "ready_writer"
  );
}

// =================================================================
// 分析结果类型
// =================================================================

/**
 * AI 分析结果
 * 包含 4-stage 流水线的完整输出
 */
export interface AnalysisResult {
  /** 多维结构化分析结果 */
  analyzerOutput: AnalysisItem[];
  /** 洞见分析文本 */
  insightText: string;
  /** 凝视画像文本 */
  portraitText: string;
  /** Writer 生成的原始文案 */
  writerText: string;
  /** 最终文案（与 writerText 相同，无 Critic 阶段） */
  finalText: string;
  /** Pipeline 版本标识 */
  pipelineVersion: string;
  /** 总处理时间（毫秒） */
  processingTime: number;
  /** 分析使用的数据版本标签 */
  analysisDataVersion?: string | null;
}

// =================================================================
// Analyzer 模块类型
// =================================================================

/**
 * Analyzer 输出
 */
export interface AnalysisAnalyzerOutput extends ModuleOutput {
  status: "success" | "error" | "partial";
  /** 多维分析结果 */
  content: AnalysisItem[];
  /** 元数据 */
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    errors?: string[];
    itemTimings?: Partial<Record<string, number>>;
    summary?: {
      successCount: number;
      totalCount: number;
      dataQuality: "excellent" | "good" | "fair" | "poor";
    };
  };
}

// =================================================================
// DeepAnalysis 模块类型
// =================================================================

/**
 * DeepAnalysis 输出
 */
export interface AnalysisDeepAnalysisOutput extends ModuleOutput {
  status: "success" | "error";
  /** 洞见 + 凝视内容 */
  content: {
    insight: string;
    portrait: string;
  };
  /** 元数据 */
  metadata: {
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
  };
}

// =================================================================
// Writer 模块类型
// =================================================================

/**
 * Writer 输出
 */
export interface AnalysisWriterOutput extends ModuleOutput {
  status: "success" | "error";
  /** 文案内容 */
  content: {
    generatedText: string;
    usedTemplate: string;
    iterations?: number;
    tagline?: string;
    why?: string[];
    locale?: "en" | "zh";
  };
  /** 元数据 */
  metadata: {
    totalProcessingTime: number;
    dataVersion: string;
    llmCallCount: number;
    timestamp: number;
    usedTemplate: string;
    templateBased: boolean;
    templatePath?: string;
    llmModel: string;
    writerModuleVersion?: string;
  };
}

// =================================================================
// Pipeline 配置类型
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

/**
 * Analysis Analyzer 配置
 */
export interface AnalysisAnalyzerConfig {
  includeItems?: AnalysisItemName[];
  excludeItems?: AnalysisItemName[];
  enableLLM?: boolean;
  llmTimeout?: number;
}

/**
 * Analysis LLM 配置
 */
export interface AnalysisLLMConfig {
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

/**
 * 默认 Analysis LLM 配置
 */
export const DEFAULT_ANALYSIS_LLM_CONFIG: AnalysisLLMConfig = {
  model: "gpt-4o-mini",
  temperature: 0.7,
  maxTokens: 2000,
};

/**
 * Analysis Pipeline 配置
 */
export interface AnalysisConfig {
  analyzer?: AnalysisAnalyzerConfig;
  llmOverrides?: AnalysisLLMConfig;
  timeout?: number;
  verbose?: boolean;
}

// =================================================================
// Pipeline 输入输出类型
// =================================================================

/**
 * Analysis Pipeline 输入
 */
export interface AnalysisPipelineInput {
  /** 用户ID（用于缓存和版本检查） */
  userId?: string;
  /** GitHub 用户基础数据 */
  userData: UserData;
  /** GitHub 扩展数据 */
  extendedData: GitHubExtendedData;
  /** 用户语言偏好 */
  locale?: "en" | "zh";
  /** Pipeline 配置 */
  config?: AnalysisConfig;
}

/**
 * Analysis Pipeline 输出
 */
export interface AnalysisPipelineOutput {
  /** 执行状态 */
  status: "success" | "failed";
  /** Analyzer 阶段输出 */
  analyzer?: AnalysisAnalyzerOutput;
  /** DeepAnalysis 阶段输出 */
  deepAnalysis?: AnalysisDeepAnalysisOutput;
  /** Writer 阶段输出 */
  writer?: AnalysisWriterOutput;
  /** 总处理时间（毫秒） */
  processingTime: number;
  /** 错误信息 */
  error?: string;
  /** 失败的阶段 */
  failedStage?: AnalysisStage;
}

// =================================================================
// 进度报告类型
// =================================================================

/**
 * Analysis 阶段进度
 *
 * 四阶段流水线进度报告：
 * - analyzer: 多维结构化分析（0-25%）
 * - insight: 洞见分析（25-50%）
 * - gaze: 凝视分析（50-75%）
 * - writer: 文案生成（75-100%）
 */
export interface AnalysisStageProgress {
  /** 当前阶段 */
  stage: AnalysisStage;
  /** 进度百分比 (0-100) */
  progress: number;
  /** 进度消息 */
  message?: string;
  /** 阶段数据 */
  data?: unknown;
}

/**
 * Analysis 进度回调
 */
export type AnalysisProgressCallback = (
  progress: AnalysisStageProgress
) => void;

// =================================================================
// API 响应类型
// =================================================================

/**
 * Analysis 状态响应
 */
export interface AnalysisStatusResponse {
  /** 分析状态 */
  status: AnalysisStatus;
  /** 当前生成阶段（仅在 generating 时返回） */
  stage?: AnalysisStage;
  /** Analysis ID */
  analysisId?: string;
  /** 最终文案（如果已完成） */
  finalText?: string;
  /** 错误信息 */
  error?: string;
  /** 是否可以重新生成 */
  canRegenerate: boolean;
  /** 分析使用的数据版本标签 */
  analysisDataVersion?: string | null;
  /** 当前数据版本 */
  currentDataVersion?: string | null;
  /** 进度百分比 (0-100) */
  progress?: number;
  /** Frontend should call POST /continue when set */
  actionRequired?: "continue";
  /** Analyzer output uses legacy line-metric keys or lacks commit-output keys */
  analyzerStale?: boolean;
}

/**
 * Analysis 详情响应
 */
export interface AnalysisDetailResponse {
  /** Analysis ID */
  id: string;
  /** 状态 */
  status: AnalysisStatus;
  /** 完整结果 */
  result: AnalysisResult | null;
  /** 错误信息 */
  error?: string;
  /** 创建时间 */
  createdAt: number;
  /** 更新时间 */
  updatedAt: number;
}

/**
 * Analysis 历史项
 */
export interface AnalysisHistoryItem {
  /** Analysis ID */
  id: string;
  /** 状态 */
  status: AnalysisStatus;
  /** 最终文案（预览） */
  finalTextPreview?: string;
  /** Pipeline 版本 */
  pipelineVersion?: string;
  /** 分析使用的数据版本标签 */
  analysisDataVersion?: string | null;
  /** 创建时间 */
  createdAt: number;
  /** 更新时间 */
  updatedAt: number;
}

/**
 * Analysis 历史响应
 */
export interface AnalysisHistoryResponse {
  /** 历史记录列表 */
  items: AnalysisHistoryItem[];
  /** 下一页游标 */
  nextCursor?: string;
}

// =================================================================
// 错误类型
// =================================================================

/**
 * Analysis 错误类型
 */
export type AnalysisErrorType =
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
 * Analysis 错误接口
 */
export interface AnalysisError {
  type: AnalysisErrorType;
  message: string;
  stage: AnalysisStage;
  timestamp: number;
  details?: unknown;
}

