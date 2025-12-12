/**
 * Debug Logging Types
 *
 * This file contains all debug logging related types, merging content from:
 * - debug-logging.ts: Unified logging system type definitions
 * - debug-input-modes.ts: Debug platform input mode configurations
 *
 * Provides complete logging architecture for module execution, performance monitoring,
 * error tracking, and debug platform input mode management.
 */

// AI types will be imported when needed - using any for now to avoid circular dependencies
type ModuleType = string;
type ModuleOutput = any;
import { ArrowDown, Edit, Layers } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// =================================================================
// Core Logging Data Structures (from debug-logging.ts)
// =================================================================

/**
 * Module execution log entry
 */
export interface ModuleExecutionLog {
  /** Unique log identifier */
  id: string;
  /** Execution session ID, used to associate all logs from the same debug session */
  sessionId: string;
  /** Module type */
  moduleType: ModuleType;
  /** Module name */
  moduleName: string;
  /** Log level */
  level: LogLevel;
  /** Execution status */
  status: ExecutionStatus;
  /** Log message */
  message: string;
  /** Creation timestamp (milliseconds) */
  timestamp: number;
  /** Execution start timestamp */
  startTime: number;
  /** Execution end timestamp */
  endTime?: number;
  /** Processing time (milliseconds) */
  processingTime?: number;
  /** Execution context information */
  context?: Record<string, any>;
  /** Performance metrics */
  metrics?: PerformanceMetrics;
  /** Error details (if any) */
  error?: ErrorDetails;
  /** Input data snapshot (optional, for debugging) */
  inputSnapshot?: Record<string, any>;
  /** Output data snapshot (optional, for debugging) */
  outputSnapshot?: ModuleOutput;
  /** Metadata */
  metadata?: Record<string, any>;
}

/**
 * Log levels
 */
export type LogLevel =
  | "debug" // Detailed debugging information
  | "info" // General information
  | "warn" // Warning information
  | "error" // Error information
  | "fatal" // Fatal error
  | "trace"; // Retrying

/**
 * Execution status
 */
export type ExecutionStatus =
  | "running" // Module is currently executing
  | "completed" // Module execution completed successfully
  | "failed" // Module execution failed
  | "pending" // Module is waiting to execute
  | "retrying" // Module is retrying after failure
  | "timeout" // Module execution timed out
  | "cancelled"; // Module execution was cancelled

// =================================================================
// Execution Context and Performance Metrics
// =================================================================

/**
 * Execution context information
 */
export interface ExecutionContext {
  /** Retry count */
  retryCount: number;
  /** Maximum retry count */
  maxRetries: number;
  /** Timeout setting (milliseconds) */
  timeout: number;
  /** Configuration summary */
  configSummary?: string;
  /** User agent/environment information */
  userAgent?: string;
  /** Request ID (for tracking) */
  requestId?: string;
  /** Upstream module information */
  upstreamModule?: string;
  /** Custom context data */
  customData?: Record<string, any>;
}

/**
 * Performance metrics
 */
export interface PerformanceMetrics {
  /** Processing time (milliseconds) */
  processingTime?: number;
  /** Number of tokens used */
  tokensUsed?: number;
  /** Number of API calls */
  apiCalls?: number;
  /** Cache hit rate */
  cacheHitRate?: number;
  /** Memory usage (MB) */
  memoryUsage?: number;
  /** CPU usage (%) */
  cpuUsage?: number;
  /** Confidence score */
  confidence?: number;
  /** Quality score */
  qualityScore?: number;
  /** Network latency (milliseconds) */
  networkLatency?: number;
  /** Queue waiting time */
  queueTime?: number;
}

/**
 * Error details
 */
export interface ErrorDetails {
  /** Error type */
  type: ErrorType;
  /** Error code */
  code?: string;
  /** Error message */
  message: string;
  /** Detailed error information */
  details?: string;
  /** Stack trace */
  stackTrace?: string;
  /** Whether recovery was attempted */
  recoveryAttempted: boolean;
  /** Recovery strategy */
  recoveryStrategy?: string;
  /** Related request information */
  requestInfo?: Record<string, any>;
}

/**
 * Error types
 */
export type ErrorType =
  | "validation" // Input validation error
  | "execution" // Execution logic error
  | "timeout" // Timeout error
  | "api_error" // API call error
  | "network" // Network error
  | "parsing" // Data parsing error
  | "configuration" // Configuration error
  | "resource" // Resource shortage
  | "permission" // Permission error
  | "unknown"; // Unknown error type

/**
 * Log filter options
 */
export interface LogFilter {
  /** Session IDs filter */
  sessionIds?: string[];
  /** Module type filter */
  moduleTypes?: string[];
  /** Log level filter */
  levels?: string[];
  /** Execution status filter */
  statuses?: ExecutionStatus[];
  /** Time range filter */
  timeRange?: {
    start: number;
    end: number;
  };
  /** Error type filter */
  errorTypes?: string[];
  /** Keyword search */
  keywords?: string[];
  /** Sort options */
  sort?: {
    field: string;
    direction: "asc" | "desc";
  };
  /** Maximum result count */
  limit?: number;
}

/**
 * Log query filter options
 */
export interface LogQueryFilter {
  /** Module type filter */
  moduleTypes?: ModuleType[];
  /** Log level filter */
  levels?: LogLevel[];
  /** Execution status filter */
  statuses?: ExecutionStatus[];
  /** Time range filter */
  timeRange?: {
    start: number;
    end: number;
  };
  /** Error type filter */
  errorTypes?: ErrorType[];
  /** Keyword search */
  keywords?: string[];
  /** Maximum result count */
  limit?: number;
  /** Sort options */
  sort?: LogSortOptions;
}

/**
 * Log sort options
 */
export interface LogSortOptions {
  /** Sort field */
  field: "timestamp" | "processingTime" | "level" | "status";
  /** Sort direction */
  direction: "asc" | "desc";
}

/**
 * Log query result
 */
export interface LogQueryResult {
  /** Log entries */
  logs: ModuleExecutionLog[];
  /** Total count */
  total: number;
  /** Whether there's more data */
  hasMore: boolean;
  /** Query execution time */
  queryTime: number;
  /** Aggregated statistics */
  aggregations?: LogAggregations;
}

/**
 * Log aggregations
 */
export interface LogAggregations {
  /** Statistics grouped by module type */
  byModuleType: Record<ModuleType, LogStatistics>;
  /** Statistics grouped by status */
  byStatus: Record<ExecutionStatus, number>;
  /** Statistics grouped by error type */
  byErrorType: Record<ErrorType, number>;
  /** Performance statistics */
  performance: {
    averageProcessingTime: number;
    medianProcessingTime: number;
    totalTokensUsed: number;
    averageConfidence: number;
  };
}

/**
 * Log statistics
 */
export interface LogStatistics {
  /** Total executions */
  totalExecutions: number;
  /** Success count */
  successCount: number;
  /** Failure count */
  failureCount: number;
  /** Success rate */
  successRate: number;
  /** Average processing time */
  averageProcessingTime: number;
  /** Total processing time */
  totalProcessingTime: number;
}

// =================================================================
// Log Manager Configuration
// =================================================================

/**
 * Log manager configuration
 */
export interface LogManagerConfig {
  /** Maximum number of logs to store */
  maxLogs: number;
  /** Log retention time (milliseconds) */
  retentionTime: number;
  /** Whether to enable persistent storage */
  enablePersistence: boolean;
  /** Storage engine type */
  storageEngine: "memory" | "localStorage" | "indexedDB";
  /** Batch write size */
  batchSize: number;
  /** Auto cleanup interval (milliseconds) */
  cleanupInterval: number;
  /** Whether to enable performance monitoring */
  enablePerformanceMonitoring: boolean;
  /** Whether to enable error tracking */
  enableErrorTracking: boolean;
  /** Compression level (0-9) */
  compressionLevel: number;
}

// =================================================================
// Events and Callbacks
// =================================================================

/**
 * Log event
 */
export interface LogEvent {
  /** Event type */
  type: LogEventType;
  /** Related log */
  log: ModuleExecutionLog;
  /** Event timestamp */
  timestamp: number;
}

/**
 * Stream event - 调试平台版本，与 AI 系统版本区分
 * 保持向后兼容性，但采用更合理的事件结构
 */
export interface DebugStreamEvent {
  /** Event type */
  type: "stream_event";
  /** Log ID */
  logId: string;
  /** Session ID */
  sessionId: string;
  /** Event type - 使用 AI 系统的事件类型 */
  eventType:
    | "stage_start"
    | "stage_progress"
    | "stage_complete"
    | "stage_error"
    | "debug_start"
    | "debug_complete"
    | "debug_error"
    | "content_chunk";
  /** Stage */
  stage: string;
  /** Data */
  data: any;
  /** Timestamp */
  timestamp: number;
  /** Module type */
  moduleType?: "analyzer" | "deep-analysis" | "writer" | "critic";
  /** Progress percentage (0-100) */
  progress?: number;
}

/**
 * Stream content update event
 */
export interface StreamContentUpdateEvent {
  /** Event type */
  type: "stream_content_update";
  /** Log ID */
  logId: string;
  /** Session ID */
  sessionId: string;
  /** Module type */
  moduleType: string;
  /** Stage */
  stage: string;
  /** Content */
  content: string;
  /** Accumulated content */
  accumulatedContent: string;
  /** Chunk count */
  chunkCount: number;
  /** Timestamp */
  timestamp: number;
}

/**
 * Log event types
 */
export type LogEventType =
  | "log_created" // New log created
  | "log_updated" // Log updated
  | "log_deleted" // Log deleted
  | "session_started" // Session started
  | "session_ended" // Session ended
  | "stream_event" // Stream event
  | "stream_content_update" // Stream content update (for typewriter effect)
  | "error_occurred" // Error occurred
  | "cleanup_started" // Cleanup started
  | "cleanup_ended";

/**
 * Union type for all log events
 */
export type AnyLogEvent =
  | LogEvent
  | DebugStreamEvent
  | StreamContentUpdateEvent;

/**
 * Log event callback function type
 */
export type LogEventCallback = (event: AnyLogEvent) => void;

// =================================================================
// Log Export and Reporting
// =================================================================

/**
 * Log export options
 */
export interface LogExportOptions {
  /** Export format */
  format: "json" | "csv" | "xlsx" | "txt";
  /** Filter conditions */
  filter?: LogFilter;
  /** Whether to include metadata */
  includeMetadata: boolean;
  /** Whether to compress */
  compress: boolean;
  /** Filename prefix */
  filenamePrefix?: string;
}

/**
 * Session report
 */
export interface SessionReport {
  /** Session ID */
  sessionId: string;
  /** Session start time */
  startTime: number;
  /** Session end time */
  endTime?: number;
  /** Session duration */
  duration?: number;
  /** List of executed modules */
  executedModules: ModuleType[];
  /** Overall status */
  overallStatus: "success" | "partial" | "failed";
  /** Performance summary */
  performanceSummary: {
    totalProcessingTime: number;
    totalTokensUsed: number;
    averageConfidence: number;
    cacheHitRate: number;
  };
  /** Error summary */
  errorSummary: {
    totalErrors: number;
    errorsByType: Record<ErrorType, number>;
    criticalErrors: number;
  };
  /** Detailed logs */
  logs: ModuleExecutionLog[];
  /** Recommendations and optimization tips */
  recommendations?: string[];
}

// =================================================================
// Debug Platform Integration Interface
// =================================================================

/**
 * Debug logger interface
 */
export interface DebugLoggerInterface {
  /** Log module execution start */
  logExecutionStart(
    sessionId: string,
    moduleType: ModuleType,
    moduleName: string,
    context?: Partial<ExecutionContext>
  ): string;

  /** Log module execution failure */
  logExecutionFailure(
    logId: string,
    error: Error,
    errorDetails?: Partial<ErrorDetails>
  ): void;

  /** Log general information */
  logInfo(
    sessionId: string,
    moduleType: ModuleType,
    message: string,
    context?: Record<string, any>
  ): void;

  /** Log warning */
  logWarning(
    sessionId: string,
    moduleType: ModuleType,
    message: string,
    context?: Record<string, any>
  ): void;

  /** Log error */
  logError(
    sessionId: string,
    moduleType: ModuleType,
    error: Error,
    context?: Record<string, any>
  ): void;

  /** Query logs */
  queryLogs(filter: LogFilter): Promise<LogQueryResult>;

  /** Generate session report */
  generateSessionReport(sessionId: string): Promise<SessionReport>;

  /** Export logs */
  exportLogs(options: LogExportOptions): Promise<Blob>;

  /** Clean up expired logs */
  cleanup(): Promise<number>; // Returns number of cleaned logs
}

// =================================================================
// Input Mode Types (from debug-input-modes.ts)
// =================================================================

/**
 * Input mode types for debug platform
 */
export type InputMode = "upstream" | "manual" | "hybrid";

/**
 * Validation result interface
 */
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Input mode configuration interface
 */
export interface InputModeConfig {
  label: string;
  description: string;
  icon: LucideIcon;
  enabled: boolean;
  tooltip: string;
  shortcut?: string;
}

/**
 * Input mode configuration mapping
 */
export const INPUT_MODE_CONFIGS: Record<InputMode, InputModeConfig> = {
  upstream: {
    label: "上游数据",
    description: "使用上游模块的输出结果",
    icon: ArrowDown,
    enabled: true,
    tooltip: "直接使用上游模块的输出数据，无法编辑",
    shortcut: "Ctrl+U",
  },
  manual: {
    label: "手动输入",
    description: "完全手动输入数据",
    icon: Edit,
    enabled: true,
    tooltip: "完全手动输入数据，支持自定义任意内容",
    shortcut: "Ctrl+M",
  },
  hybrid: {
    label: "混合模式",
    description: "基于上游数据进行二次编辑",
    icon: Layers,
    enabled: true,
    tooltip: "基于上游数据进行二次编辑和调整",
    shortcut: "Ctrl+H",
  },
};

/**
 * Input mode state interface
 */
export interface InputModeState {
  mode: InputMode;
  hasUpstreamData: boolean;
  hasManualData: boolean;
  canSwitch: boolean;
}

/**
 * Data source information interface
 */
export interface DataSourceInfo {
  source: "upstream" | "manual" | "template" | "hybrid";
  timestamp: number;
  isModified: boolean;
  originalValue?: any;
}

/**
 * Module input editor properties interface
 */
export interface ModuleInputEditorProps<T> {
  // Basic properties
  label: string;
  value: T | null;
  onValueChange: (value: T | null) => void;

  // Input mode related
  inputMode: InputMode;
  onInputModeChange: (mode: InputMode) => void;

  // Data sources
  defaultTemplate: T;
  upstreamValue?: T | null;

  // Validation and configuration
  validation?: (value: T) => ValidationResult;
  schema?: any; // JSON Schema for validation

  // UI configuration
  placeholder?: string;
  className?: string;
  height?: number;
  readOnly?: boolean;

  // Callback functions
  onValidationChange?: (result: ValidationResult) => void;
  onModeSwitch?: (oldMode: InputMode, newMode: InputMode) => void;
  onDataSourceChange?: (info: DataSourceInfo) => void;
}

// =================================================================
// Input Mode Utility Functions
// =================================================================

/**
 * Check if can switch to target input mode
 */
export function canSwitchToMode(
  targetMode: InputMode,
  state: InputModeState
): { canSwitch: boolean; reason?: string } {
  switch (targetMode) {
    case "upstream":
      if (!state.hasUpstreamData) {
        return {
          canSwitch: false,
          reason: "没有可用的上游数据",
        };
      }
      return { canSwitch: true };

    case "manual":
      return { canSwitch: true };

    case "hybrid":
      if (!state.hasUpstreamData) {
        return {
          canSwitch: false,
          reason: "混合模式需要上游数据作为基础",
        };
      }
      return { canSwitch: true };

    default:
      return {
        canSwitch: false,
        reason: "未知的输入模式",
      };
  }
}

/**
 * Get effective value based on input mode
 */
export function getEffectiveValue<T>(
  mode: InputMode,
  upstreamValue: T | null,
  manualValue: T | null,
  defaultTemplate: T
): T | null {
  switch (mode) {
    case "upstream":
      return upstreamValue || null;

    case "manual":
      return manualValue || defaultTemplate;

    case "hybrid":
      if (upstreamValue && manualValue) {
        // Merge upstream data and manual data
        if (
          typeof upstreamValue === "object" &&
          typeof manualValue === "object"
        ) {
          return { ...upstreamValue, ...manualValue };
        }
        return manualValue; // If not objects, prioritize manual data
      }
      return upstreamValue || manualValue || defaultTemplate;

    default:
      return null;
  }
}

/**
 * Validate JSON data
 */
export function validateJSON(value: string): ValidationResult {
  const result: ValidationResult = {
    isValid: true,
    errors: [],
    warnings: [],
  };

  if (!value.trim()) {
    result.isValid = false;
    result.errors.push("数据不能为空");
    return result;
  }

  try {
    const parsed = JSON.parse(value);

    // Check if it's a valid object or array
    if (typeof parsed !== "object" || parsed === null) {
      result.warnings.push("数据应该是一个有效的对象或数组");
    }

    // Check data size
    if (JSON.stringify(parsed).length > 100000) {
      result.warnings.push("数据量较大，可能影响性能");
    }
  } catch (error) {
    result.isValid = false;
    result.errors.push(
      `JSON格式错误: ${error instanceof Error ? error.message : "未知错误"}`
    );
  }

  return result;
}

/**
 * Format JSON data
 */
export function formatJSON(value: any, indent: number = 2): string {
  try {
    return JSON.stringify(value, null, indent);
  } catch (error) {
    return typeof value === "string" ? value : String(value);
  }
}

/**
 * Deep compare two values for equality
 */
export function deepEqual(a: any, b: any): boolean {
  if (a === b) return true;

  if (a == null || b == null) return a === b;

  if (typeof a !== typeof b) return false;

  if (typeof a !== "object") return false;

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);

  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!keysB.includes(key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }

  return true;
}
