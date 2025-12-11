/**
 * LogManager 模块统一导出
 */

// 主控制器
export { LogManager, getLogManager, resetLogManager } from "./LogManager";

// 核心模块
export { LogStorage } from "./LogStorage";
export { LogQuery } from "./LogQuery";
export { StreamingLogManager } from "./StreamingLogManager";
export { LogEventManager } from "./LogEventManager";
export { LogAggregation } from "./LogAggregation";
export { LogExport } from "./LogExport";

// 类型定义 - 优先使用全局类型，本地类型作为补充
export type { ExecutionStatus, LogFilter, StreamingLogEntry } from "./types";
