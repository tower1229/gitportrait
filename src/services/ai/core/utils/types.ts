/**
 * LogManager 类型导入
 * 所有类型都从全局类型系统导入，避免重复定义
 */

export type { LogManagerConfig, LogExportOptions } from "@/types";

// 注意：ExecutionStatus 和 LogFilter 已补充到全局类型系统
// 现在从全局类型系统导入
export type { ExecutionStatus, LogFilter } from "@/types";

// 仅在本地使用的类型
export type StreamingLogEntry = {
  logId: string;
  sessionId: string;
  moduleType: string;
  stage: string;
  accumulatedContent: string;
  startTime: number;
  lastUpdateTime: number;
  chunkCount: number;
};
