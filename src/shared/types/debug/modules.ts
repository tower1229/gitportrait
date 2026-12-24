/**
 * 调试模块类型定义
 *
 * 本文件整合了原有的 debug-api.ts 和 analyzer.ts 中的所有类型定义，
 * 提供完整的调试平台和 AI 分析模块类型支持。
 *
 * 主要包含：
 * - 调试模块接口类型
 * - AI 分析器输出类型
 * - 模块执行配置类型
 * - 调试平台组件类型
 * - 分析结果数据结构
 *
 * 版本：V2.0 - 类型系统重构完成
 * 状态：已合并所有调试模块类型，统一调试系统接口
 */

import type { UserData } from "../core/user";
import type { GitHubExtendedData } from "../core/github";

// 导入 AI 类型系统中的类型，避免重复定义
import type {
  AnalyzerOutput,
  WriterOutput,
  CriticOutput,
  AnalysisItem,
  AnalyzerInput,
} from "../ai";

// 重新导出 AI 类型，以便其他模块可以从此处导入
export type {
  AnalyzerOutput,
  WriterOutput,
  CriticOutput,
  AnalysisItem,
  AnalyzerInput,
};

// 保留调试平台特有的类型
export interface DebugDeepAnalysisOutput {
  insights: string[];
  patterns: string[];
  recommendations: string[];
  metadata: {
    processingTime: number;
    timestamp: number;
  };
}

/**
 * Analyzer configuration interface
 */
export interface AnalyzerConfig {
  includeItems: string[];
  excludeItems: string[];
  enableLLM: boolean;
  llmTimeout: number;
}

/**
 * Complete analyzer mapping configuration
 */
export type AnalyzerMapConfig = Record<AnalysisItemName, AnalysisItemConfig>;

/**
 * Single analysis item configuration (corresponds to each item in analyzer-map.json)
 */
export interface AnalysisItemConfig {
  /** Data source description */
  source: string;
  /** Extractor description */
  extractor: string;
  /** Whether LLM is required */
  requiresLLM: boolean;
  /** Possible values list */
  values: string[];
  /** Analyzer name (if specific analyzer exists) */
  analyzer?: string;
}

/**
 * All supported analysis item names
 */
export type AnalysisItemName =
  | "commit_density"
  | "commit_consistency"
  | "commit_activity_type"
  | "personality_analysis"
  | "active_hours"
  | "weekend_dev"
  | "long_pause_gaps"
  | "language_diversity"
  | "experimental_ratio"
  | "star_to_follower_ratio"
  | "project_type"
  | "tech_stack_list"
  | "open_source_contribution"
  | "max_consecutive_days"
  | "top_repositories"
  | "longest_break"
  | "total_commit_output"
  | "weekly_commit_trend"
  | "monthly_commit_stats"
  | "busiest_day";

/**
 * Analysis item value types
 */
export type CommitDensityValue = "low" | "medium" | "high";
export type CommitConsistencyValue = "random" | "streak: x days" | "seasonal";
export type CommitLengthValue = "terse" | "verbose" | "poetic";
export type CommitSentimentValue = "neutral" | "joking" | "dramatic";
export type RepoNamingStyleValue = "thematic" | "random" | "poetic";
export type ActiveHoursValue = "earlybird" | "night_owl" | "insomniac";
export type WeekendDevValue = "yes" | "no" | "only_weekends";
export type LongPauseGapsValue = "no_gap" | "occasional" | "huge_gap";
export type LanguageDiversityValue = "mono" | "multi:3" | "multi:5" | "chaotic";
export type FrameworkFocusValue = "react_purist" | "rustacean" | "scatter";
export type ExperimentalRatioValue = "low" | "moderate" | "high";
export type OpenSourceContributionValue = string;
export type StarToFollowerRatioValue = "stealthy" | "popular" | "asymmetrical";
export type ProjectTypeValue =
  | "web_application"
  | "mobile_application"
  | "desktop_application"
  | "library_framework"
  | "cli_tool"
  | "api_service"
  | "data_science"
  | "machine_learning"
  | "game_development"
  | "blockchain"
  | "iot_embedded"
  | "devops_infrastructure"
  | "documentation"
  | "educational"
  | "experimental";

/**
 * All analysis item values union type
 */
export type AnalysisItemValue =
  | CommitDensityValue
  | CommitConsistencyValue
  | CommitLengthValue
  | CommitSentimentValue
  | RepoNamingStyleValue
  | ActiveHoursValue
  | WeekendDevValue
  | LongPauseGapsValue
  | LanguageDiversityValue
  | FrameworkFocusValue
  | ExperimentalRatioValue
  | StarToFollowerRatioValue
  | ProjectTypeValue;

// =================================================================
// Debug API Types (from debug-api.ts)
// =================================================================

/**
 * Supported module types
 */
// 使用 AI 系统中的统一模块类型定义
export type DebugSupportedModuleType = import("../ai").ModuleType;

// =================================================================
// Unified Request Structure (V2.0) - Solving API consistency issues
// =================================================================

/**
 * Unified execution options
 */
export interface UnifiedExecutionOptions {
  enableStreaming?: boolean;
  timeout?: number;
  retryCount?: number;
}

/**
 * Unified execution context
 */
export interface UnifiedExecutionContext {
  githubData: UserData;
  extendedData?: GitHubExtendedData; // Only required for Analyzer module
}

/**
 * Module input mapping
 */
export interface ModuleInputMap {
  analyzer: never;
  "deep-analysis": AnalyzerOutput;
  writer: {
    analyzerOutput: AnalyzerOutput;
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
  critic: {
    writerOutput: WriterOutput;
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
}

/**
 * Module configuration mapping
 */
export interface ModuleConfigMap {
  analyzer: AnalyzerConfig;
  "deep-analysis": never; // Deep analysis module doesn't need configuration
  writer: never; // V6.1: Critic module uses internal configuration
  critic: never;
}

/**
 * Unified debug request base interface
 */
export interface UnifiedDebugRequest<
  T extends DebugSupportedModuleType = DebugSupportedModuleType
> {
  sessionId: string;
  context: UnifiedExecutionContext;
  input?: ModuleInputMap[T];
  config?: ModuleConfigMap[T];
  options?: UnifiedExecutionOptions;
}

/**
 * Specific unified request types for each module
 */
export interface UnifiedAnalyzerRequest
  extends UnifiedDebugRequest<"analyzer"> {
  context: {
    githubData: UserData;
    extendedData: GitHubExtendedData; // Required
  };
  input?: never;
  config?: AnalyzerConfig;
}

export interface UnifiedDeepAnalysisRequest
  extends UnifiedDebugRequest<"deep-analysis"> {
  context: {
    githubData: UserData;
    extendedData?: never; // Not needed
  };
  input: AnalyzerOutput;
  config?: never; // Deep analysis module doesn't need configuration
}

export interface UnifiedWriterRequest extends UnifiedDebugRequest<"writer"> {
  context: {
    githubData: UserData;
    extendedData?: never;
  };
  input: {
    analyzerOutput: AnalyzerOutput;
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
  config?: never; // V6.1: Writer module uses internal configuration
}

export interface UnifiedCriticRequest extends UnifiedDebugRequest<"critic"> {
  context: {
    githubData: UserData;
    extendedData?: never;
  };
  input: {
    writerOutput: WriterOutput;
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
  config?: never; // V6.1: Critic module uses internal configuration
}

/**
 * Unified request type union
 */
export type UnifiedDebugRequestUnion =
  | UnifiedAnalyzerRequest
  | UnifiedDeepAnalysisRequest
  | UnifiedWriterRequest
  | UnifiedCriticRequest;

/**
 * Unified response interface
 */
export interface UnifiedDebugResponse<T = any> {
  success: boolean;
  sessionId: string;
  module: DebugSupportedModuleType;
  processingTime: number;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  metadata: {
    timestamp: number;
    version: string;
    traceId?: string;
    framework: "UnifiedDebugAPI_v2.0";
  };
}

// =================================================================
// Legacy Interfaces (for backward compatibility)
// =================================================================

/**
 * Module configuration type union
 */
export type ModuleConfig = AnalyzerConfig;

/**
 * Base debug request interface
 */
export interface BaseDebugRequest {
  sessionId: string;
  githubData: UserData;
  moduleConfig: ModuleConfig;
  inputData?: any; // Prerequisite module output data
}

/**
 * Specific request types for different modules
 */
export interface AnalyzerDebugRequest extends BaseDebugRequest {
  moduleConfig: AnalyzerConfig;
  inputData?: never; // Analyzer doesn't need input data
}

export interface DeepAnalysisDebugRequest extends BaseDebugRequest {
  moduleConfig: never;
}

export interface WriterDebugRequest extends BaseDebugRequest {
  moduleConfig: never; // V6.1: Writer module uses internal configuration
  inputData: {
    analyzerOutput: AnalyzerOutput;
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
}

export interface CriticDebugRequest extends BaseDebugRequest {
  moduleConfig: never; // V6.1: Critic module uses internal configuration
  inputData: {
    writerOutput: WriterOutput;
    deepAnalysisOutput: DebugDeepAnalysisOutput;
  };
}

/**
 * Debug request type union
 */
export type DebugRequest =
  | AnalyzerDebugRequest
  | DeepAnalysisDebugRequest
  | WriterDebugRequest
  | CriticDebugRequest;

/**
 * Debug response base interface
 */
export interface BaseDebugResponse {
  success: boolean;
  processingTime: number;
  error?: string;
}

/**
 * Success response
 */
export interface SuccessDebugResponse extends BaseDebugResponse {
  success: true;
  result:
    | AnalyzerOutput
    | DebugDeepAnalysisOutput
    | WriterOutput
    | CriticOutput;
  metadata: {
    module: DebugSupportedModuleType;
    sessionId: string;
    timestamp: number;
    userId: string;
    [key: string]: any;
  };
}

/**
 * Error response
 */
export interface ErrorDebugResponse extends BaseDebugResponse {
  success: false;
  error: string;
  metadata?: {
    module?: DebugSupportedModuleType;
    sessionId?: string;
    timestamp?: number;
    userId?: string;
    validationErrors?: any[];
    [key: string]: any;
  };
}

/**
 * Debug response type union
 */
export type DebugResponse = SuccessDebugResponse | ErrorDebugResponse;

/**
 * Specific module response types
 * Note: AnalyzerDebugResponse, WriterDebugResponse, and CriticDebugResponse
 * are defined in types/api/responses.ts to avoid duplication
 */
export interface DeepAnalysisDebugResponse
  extends Omit<SuccessDebugResponse, "result"> {
  result: DebugDeepAnalysisOutput;
}

// =================================================================
// Pipeline Debug Types
// =================================================================

/**
 * Pipeline debug request
 */
export interface PipelineDebugRequest {
  sessionId: string;
  githubData: UserData;
  configs: {
    analyzer: AnalyzerConfig;
    "deep-analysis": never;
    writer: never; // V6.1: Writer module uses internal configuration
    critic: never;
  };
  options?: {
    stopAt?: DebugSupportedModuleType; // Stop at specified module
    skipModules?: DebugSupportedModuleType[];
  };
}

/**
 * Pipeline debug response
 * Note: Uses specific response types from API responses for consistency
 */
export interface PipelineDebugResponse {
  success: boolean;
  sessionId: string;
  totalProcessingTime: number;
  results: {
    analyzer?: SuccessDebugResponse; // Will be typed as AnalyzerDebugResponse in API layer
    "deep-analysis"?: DeepAnalysisDebugResponse;
    writer?: SuccessDebugResponse; // Will be typed as WriterDebugResponse in API layer
    critic?: SuccessDebugResponse;
  };
  pipeline_metadata: {
    completed_modules: DebugSupportedModuleType[];
    failed_modules: DebugSupportedModuleType[];
    total_modules: number;
    success_rate: number;
  };
  error?: string;
}

// =================================================================
// Health Check and Module Info Types
// =================================================================

/**
 * Health check response type
 */
export interface HealthCheckResponse {
  status: "healthy" | "degraded" | "unhealthy";
  modules: DebugSupportedModuleType[];
  timestamp: number;
  checks?: {
    [module in DebugSupportedModuleType]?: {
      status: "healthy" | "unhealthy";
      response_time?: number;
      error?: string;
    };
  };
}

/**
 * Module information response type
 */
export interface ModulesInfoResponse {
  supported_modules: DebugSupportedModuleType[];
  description: string;
  module_details: {
    [module in DebugSupportedModuleType]: {
      name: string;
      description: string;
      required_inputs: string[];
      config_schema: string;
      output_type: string;
    };
  };
}

// =================================================================
// Debug Session Management Types
// =================================================================

/**
 * Debug session state
 */
export interface DebugSession {
  id: string;
  status: "idle" | "running" | "completed" | "failed";
  created_at: number;
  started_at?: number;
  completed_at?: number;
  current_module?: DebugSupportedModuleType;
  input_data: UserData;
  module_configurations: {
    analyzer?: AnalyzerConfig;
    "deep-analysis"?: never;
    writer?: never; // V6.1: Writer module uses internal configuration
    critic?: never;
  };
  execution_results: {
    [module in DebugSupportedModuleType]?: {
      success: boolean;
      data?: any;
      processingTime: number;
      timestamp: number;
      error?: string;
      metadata?: Record<string, any>;
    };
  };
  retry_count: number;
  max_retries?: number;
}

/**
 * Create session request
 */
export interface CreateSessionRequest {
  githubData: UserData;
  initialConfigs?: Partial<DebugSession["module_configurations"]>;
}

/**
 * Update session request
 */
export interface UpdateSessionRequest {
  sessionId: string;
  updates: {
    status?: DebugSession["status"];
    current_module?: DebugSupportedModuleType;
    module_configurations?: Partial<DebugSession["module_configurations"]>;
    execution_results?: Partial<DebugSession["execution_results"]>;
  };
}

/**
 * Session response
 */
export interface SessionResponse {
  success: boolean;
  session?: DebugSession;
  error?: string;
}

// =================================================================
// Error Types and Statistics
// =================================================================

/**
 * Debug API error interface
 */
export interface DebugApiError {
  code: string;
  message: string;
  details?: any;
  timestamp: number;
}

/**
 * Common error codes
 */
export enum DebugErrorCodes {
  UNAUTHORIZED = "UNAUTHORIZED",
  INVALID_MODULE = "INVALID_MODULE",
  VALIDATION_ERROR = "VALIDATION_ERROR",
  MODULE_EXECUTION_ERROR = "MODULE_EXECUTION_ERROR",
  MISSING_INPUT_DATA = "MISSING_INPUT_DATA",
  SESSION_NOT_FOUND = "SESSION_NOT_FOUND",
  RATE_LIMIT_EXCEEDED = "RATE_LIMIT_EXCEEDED",
  INTERNAL_SERVER_ERROR = "INTERNAL_SERVER_ERROR",
}

/**
 * Debug statistics
 */
export interface DebugStats {
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  average_processing_time: number;
  module_stats: {
    [module in DebugSupportedModuleType]: {
      total_executions: number;
      successful_executions: number;
      average_processing_time: number;
      error_rate: number;
    };
  };
  last_24h_stats: {
    total_requests: number;
    peak_hour: number;
    average_concurrent_sessions: number;
  };
}

// =================================================================
// Default Configurations and Constants
// =================================================================

/**
 * Default analyzer configuration
 */
export const DEFAULT_ANALYZER_CONFIG: Required<AnalyzerConfig> = {
  includeItems: [], // Empty array means include all items
  excludeItems: [],
  enableLLM: true,
  llmTimeout: 30000, // 30 seconds
};

/**
 * Default analyzer configuration template
 */
export const DEFAULT_ANALYZER_CONFIG_TEMPLATE: AnalyzerConfig = {
  includeItems: [],
  excludeItems: [],
  enableLLM: true,
  llmTimeout: 30000,
};

/**
 * Analysis items that require LLM
 */
export const LLM_REQUIRED_ITEMS: AnalysisItemName[] = ["personality_analysis"];

/**
 * Algorithm-based analysis items
 */
export const ALGORITHM_ITEMS: AnalysisItemName[] = [
  "commit_density",
  "commit_consistency",
  "commit_activity_type",
  "active_hours",
  "weekend_dev",
  "long_pause_gaps",
  "language_diversity",
  "experimental_ratio",
  "star_to_follower_ratio",
  "project_type",
  "tech_stack_list",
  "open_source_contribution",
  "max_consecutive_days",
  "top_repositories",
  "longest_break",
  "total_commit_output",
  "weekly_commit_trend",
  "monthly_commit_stats",
  "busiest_day",
];

// =================================================================
// Type Guard Functions
// =================================================================

/**
 * Analysis item validator function type
 */
export type AnalysisItemValidator = (
  value: string,
  config: AnalysisItemConfig
) => boolean;

/**
 * Analyzer function type
 */
export type AnalyzerFunction = (
  input: AnalyzerInput,
  itemName: AnalysisItemName
) => Promise<AnalysisItem>;

/**
 * Type guard for success response (debug-specific)
 */
export function isDebugSuccessResponse(
  response: DebugResponse
): response is SuccessDebugResponse {
  return response.success === true;
}

/**
 * Type guard for error response (debug-specific)
 */
export function isDebugErrorResponse(
  response: DebugResponse
): response is ErrorDebugResponse {
  return response.success === false;
}

/**
 * Type guard for analyzer request
 */
export function isAnalyzerRequest(
  request: DebugRequest,
  moduleType: string
): request is AnalyzerDebugRequest {
  return moduleType === "analyzer";
}

/**
 * Type guard for deep analysis request
 */
export function isDeepAnalysisRequest(
  request: DebugRequest,
  moduleType: string
): request is DeepAnalysisDebugRequest {
  return moduleType === "deep-analysis";
}

/**
 * Type guard for writer request
 */
export function isWriterRequest(
  request: DebugRequest,
  moduleType: string
): request is WriterDebugRequest {
  return moduleType === "writer";
}

/**
 * Type guard for critic request
 */
export function isCriticRequest(
  request: DebugRequest,
  moduleType: string
): request is CriticDebugRequest {
  return moduleType === "critic";
}
