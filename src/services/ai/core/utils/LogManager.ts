/**
 * V5.3 调试平台 - 统一日志管理器
 *
 * 重构后的主控制器，协调各个功能模块
 */

import type {
  DebugLoggerInterface,
  ModuleExecutionLog,
  LogLevel,
  LogQueryResult,
  SessionReport,
  PerformanceMetrics,
  ErrorDetails,
  ErrorType,
} from "@/types";

import { LogStorage } from "./LogStorage";
import { LogQuery } from "./LogQuery";
import { StreamingLogManager } from "./StreamingLogManager";
import { LogEventManager } from "./LogEventManager";
import { LogAggregation } from "./LogAggregation";
import { LogExport } from "./LogExport";
import type { LogManagerConfig, LogFilter, LogExportOptions } from "./types";

/**
 * 默认配置
 */
const DEFAULT_CONFIG: LogManagerConfig = {
  maxLogs: 1000,
  retentionTime: 24 * 60 * 60 * 1000, // 24小时
  enablePersistence: true,
  storageEngine: "memory",
  batchSize: 10,
  cleanupInterval: 60 * 60 * 1000, // 1小时
  enablePerformanceMonitoring: true,
  enableErrorTracking: true,
  compressionLevel: 6,
};

export class LogManager implements DebugLoggerInterface {
  private storage: LogStorage;
  private eventManager: LogEventManager;
  private streamingManager: StreamingLogManager;
  private config: LogManagerConfig;
  private cleanupTimer?: NodeJS.Timeout;

  constructor(config?: Partial<LogManagerConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.storage = new LogStorage({
      enablePersistence: this.config.enablePersistence,
    });
    this.eventManager = new LogEventManager();
    this.streamingManager = new StreamingLogManager(
      this.storage,
      this.eventManager
    );
    this.initializeCleanupTimer();
  }

  // =================================================================
  // 核心日志记录方法
  // =================================================================

  /**
   * 记录模块执行开始
   */
  logExecutionStart(
    sessionId: string,
    moduleType: string,
    moduleName: string,
    context?: Record<string, any>
  ): string {
    const timestamp = Date.now();
    const logId = this.storage.generateLogId(timestamp);

    const log: ModuleExecutionLog = {
      id: logId,
      sessionId,
      moduleType: moduleType as any,
      moduleName,
      level: "info",
      status: "running",
      message: `Module ${moduleName} execution started`,
      timestamp,
      startTime: timestamp,
      context: context || {},
    };

    this.storage.addLog(log);
    this.storage.addSessionLog(sessionId, logId);
    this.eventManager.emit("log_created", log);
    this.eventManager.emit("session_started", log);

    return logId;
  }

  /**
   * 记录模块执行完成
   */
  logExecutionComplete(
    logId: string,
    output: any,
    metrics?: PerformanceMetrics
  ): void {
    const startLog = this.storage.getLog(logId);
    if (!startLog) {
      console.warn(`Start log not found: ${logId}`);
      return;
    }

    const endTime = Date.now();
    const processingTime = endTime - startLog.startTime;

    const completionLog: ModuleExecutionLog = {
      id: this.storage.generateLogId(endTime),
      sessionId: startLog.sessionId,
      moduleType: startLog.moduleType,
      moduleName: startLog.moduleName,
      level: output.status === "success" ? "info" : "error",
      status: output.status === "success" ? "completed" : "failed",
      message: `Module ${startLog.moduleName} execution ${
        output.status === "success" ? "completed" : "failed"
      } in ${processingTime}ms`,
      timestamp: endTime,
      startTime: startLog.startTime,
      endTime,
      processingTime,
      outputSnapshot: output,
      metrics: {
        ...metrics,
        confidence: output.confidence,
        processingTime: output.processing_time || processingTime,
      },
      context: {
        ...startLog.context,
        processingTimeMs: processingTime,
        confidence: output.confidence,
        outputStatus: output.status,
        outputMetadata: output.metadata,
      },
    };

    this.storage.addLog(completionLog);
    this.storage.addSessionLog(startLog.sessionId, completionLog.id);
    this.eventManager.emit("log_created", completionLog);

    if (output.status === "error") {
      this.eventManager.emit("error_occurred", completionLog);
    }
  }

  /**
   * 记录模块执行失败
   */
  logExecutionFailure(
    logId: string,
    error: Error,
    errorDetails?: Partial<ErrorDetails>
  ): void {
    const startLog = this.storage.getLog(logId);
    if (!startLog) {
      console.warn(`Start log not found: ${logId}`);
      return;
    }

    const endTime = Date.now();
    const processingTime = endTime - startLog.startTime;

    const failureLog: ModuleExecutionLog = {
      id: this.storage.generateLogId(endTime),
      sessionId: startLog.sessionId,
      moduleType: startLog.moduleType,
      moduleName: startLog.moduleName,
      level: "error",
      status: "failed",
      message: `Module ${startLog.moduleName} execution failed: ${error.message}`,
      timestamp: endTime,
      startTime: startLog.startTime,
      endTime,
      processingTime,
      context: startLog.context,
      error: {
        type: this.categorizeError(error),
        message: error.message,
        stackTrace: error.stack,
        recoveryAttempted: false,
        ...errorDetails,
      },
    };

    this.storage.addLog(failureLog);
    this.storage.addSessionLog(startLog.sessionId, failureLog.id);
    this.eventManager.emit("log_created", failureLog);
    this.eventManager.emit("error_occurred", failureLog);
  }

  /**
   * 记录一般信息
   */
  logInfo(
    sessionId: string,
    moduleType: string,
    message: string,
    context?: Record<string, any>
  ): void {
    this.createSimpleLog(sessionId, moduleType, "info", message, context);
  }

  /**
   * 记录警告
   */
  logWarning(
    sessionId: string,
    moduleType: string,
    message: string,
    context?: Record<string, any>
  ): void {
    this.createSimpleLog(sessionId, moduleType, "warn", message, context);
  }

  /**
   * 记录错误
   */
  logError(
    sessionId: string,
    moduleType: string,
    error: Error,
    context?: Record<string, any>
  ): void {
    const log = this.createSimpleLog(
      sessionId,
      moduleType,
      "error",
      `Error: ${error.message}`,
      context
    );

    const updatedLog: ModuleExecutionLog = {
      ...log,
      error: {
        type: this.categorizeError(error),
        message: error.message,
        stackTrace: error.stack,
        recoveryAttempted: false,
      },
    };

    this.storage.updateLog(updatedLog);
    this.eventManager.emit("error_occurred", updatedLog);
  }

  /**
   * 记录流式事件
   */
  logStreamEvent(
    sessionId: string,
    moduleType: string,
    eventType:
      | "stage_start"
      | "stage_progress"
      | "stage_complete"
      | "content_chunk"
      | "complete"
      | "error",
    stage: string,
    data: {
      content?: string;
      message?: string;
      progress?: number;
      metadata?: any;
      error?: string;
      isComplete?: boolean;
    }
  ): string {
    if (eventType === "content_chunk" && data.content) {
      return this.streamingManager.handleStreamingContentChunk(
        sessionId,
        moduleType,
        stage,
        data.content,
        data.message,
        data.metadata,
        data.isComplete || false
      );
    }

    const timestamp = Date.now();
    const logId = this.storage.generateLogId(timestamp);

    const { level, status, message } = this.determineStreamEventProperties(
      eventType,
      stage,
      data
    );

    const log: ModuleExecutionLog = {
      id: logId,
      sessionId,
      moduleType: moduleType as any,
      moduleName: `${moduleType}-stream`,
      level,
      status,
      message,
      timestamp,
      startTime: timestamp,
      context: {
        streamEvent: { type: eventType, stage, data },
        isStreamingLog: true,
      },
    };

    this.storage.addLog(log);
    this.storage.addSessionLog(sessionId, logId);
    this.eventManager.emit("log_created", log);
    this.eventManager.emitStreamEvent("stream_event", {
      logId,
      sessionId,
      eventType,
      stage,
      data,
      timestamp,
    });

    return logId;
  }

  /**
   * 批量记录流式事件
   */
  logStreamEventBatch(
    events: Array<{
      sessionId: string;
      moduleType: string;
      eventType: any;
      stage: string;
      data: any;
    }>
  ): string[] {
    return events.map((event) =>
      this.logStreamEvent(
        event.sessionId,
        event.moduleType,
        event.eventType,
        event.stage,
        event.data
      )
    );
  }

  // =================================================================
  // 查询和统计方法
  // =================================================================

  /**
   * 查询日志
   */
  async queryLogs(filter: LogFilter): Promise<LogQueryResult> {
    const startTime = Date.now();
    const allLogs = this.storage.getAllLogs();

    const queryResult = LogQuery.queryLogs(allLogs, filter);
    const aggregations = LogAggregation.generateAggregations(queryResult.logs);
    const queryTime = Date.now() - startTime;

    return {
      ...queryResult,
      queryTime,
      aggregations,
    };
  }

  /**
   * 生成会话报告
   */
  async generateSessionReport(sessionId: string): Promise<SessionReport> {
    const logs = this.storage.getSessionLogs(sessionId);

    if (logs.length === 0) {
      throw new Error(`No logs found for session: ${sessionId}`);
    }

    logs.sort((a, b) => a.timestamp - b.timestamp);

    const startTime = Math.min(...logs.map((l) => l.startTime));
    const endTime = Math.max(...logs.map((l) => l.endTime || l.timestamp));
    const duration = endTime - startTime;

    const executedModules = Array.from(
      new Set(logs.map((l) => l.moduleType))
    ) as any[];

    const hasErrors = logs.some(
      (l) => l.status === "failed" || l.level === "error"
    );
    const hasWarnings = logs.some((l) => l.level === "warn");
    const overallStatus = hasErrors
      ? "failed"
      : hasWarnings
      ? "partial"
      : "success";

    const performanceSummary = {
      totalProcessingTime: logs.reduce(
        (sum, l) => sum + (l.processingTime || 0),
        0
      ),
      totalTokensUsed: logs.reduce(
        (sum, l) => sum + (l.metrics?.tokensUsed || 0),
        0
      ),
      averageConfidence: this.calculateAverage(
        logs.map((l) => l.metrics?.confidence).filter(Boolean) as number[]
      ),
      cacheHitRate: this.calculateAverage(
        logs.map((l) => l.metrics?.cacheHitRate).filter(Boolean) as number[]
      ),
    };

    const errorLogs = logs.filter((l) => l.error);
    const errorsByType: Record<ErrorType, number> = {} as any;
    errorLogs.forEach((log) => {
      if (log.error) {
        errorsByType[log.error.type] = (errorsByType[log.error.type] || 0) + 1;
      }
    });

    const errorSummary = {
      totalErrors: errorLogs.length,
      errorsByType,
      criticalErrors: errorLogs.filter(
        (l) => l.level === "fatal" || l.level === "error"
      ).length,
    };

    const recommendations = LogAggregation.generateRecommendations(logs);

    return {
      sessionId,
      startTime,
      endTime,
      duration,
      executedModules,
      overallStatus,
      performanceSummary,
      errorSummary,
      logs,
      recommendations,
    };
  }

  /**
   * 导出日志
   */
  async exportLogs(options: LogExportOptions): Promise<Blob> {
    const queryResult = await this.queryLogs(options.filter || {});
    return LogExport.exportLogs(queryResult.logs, options);
  }

  /**
   * 清理所有日志
   */
  async cleanup(): Promise<number> {
    this.eventManager.emit(
      "cleanup_started",
      this.createSystemLog("cleanup_started", "Starting log cleanup")
    );

    const totalCount = this.storage.clearAll();

    this.eventManager.emit(
      "cleanup_ended",
      this.createSystemLog(
        "cleanup_ended",
        `Cleanup completed, removed ${totalCount} logs`
      )
    );

    return totalCount;
  }

  // =================================================================
  // 事件管理
  // =================================================================

  /**
   * 添加事件监听器
   */
  addEventCallback(callback: any): void {
    this.eventManager.addEventCallback(callback);
  }

  /**
   * 移除事件监听器
   */
  removeEventCallback(callback: any): void {
    this.eventManager.removeEventCallback(callback);
  }

  // =================================================================
  // 流式日志管理
  // =================================================================

  /**
   * 完成流式日志聚合
   */
  completeStreamingLog(
    sessionId: string,
    moduleType: string,
    stage: string,
    finalMetadata?: any
  ): string | null {
    return this.streamingManager.completeStreamingLog(
      sessionId,
      moduleType,
      stage,
      finalMetadata
    );
  }

  // =================================================================
  // 私有辅助方法
  // =================================================================

  private createSimpleLog(
    sessionId: string,
    moduleType: string,
    level: LogLevel,
    message: string,
    context?: Record<string, any>
  ): ModuleExecutionLog {
    const timestamp = Date.now();
    const logId = this.storage.generateLogId(timestamp);

    const log: ModuleExecutionLog = {
      id: logId,
      sessionId,
      moduleType: moduleType as any,
      moduleName: moduleType,
      level,
      status: "completed",
      message,
      timestamp,
      startTime: timestamp,
      endTime: timestamp,
      processingTime: 0,
      metadata: context,
      context: context,
    };

    this.storage.addLog(log);
    this.storage.addSessionLog(sessionId, logId);
    this.eventManager.emit("log_created", log);

    return log;
  }

  private createSystemLog(_type: string, message: string): ModuleExecutionLog {
    return this.createSimpleLog("system", "analyzer", "info", message);
  }

  private determineStreamEventProperties(
    eventType: string,
    stage: string,
    data: any
  ): {
    level: LogLevel;
    status: "running" | "completed" | "failed";
    message: string;
  } {
    let level: LogLevel = "info";
    let status: "running" | "completed" | "failed" = "running";
    let message = "";

    switch (eventType) {
      case "stage_start":
        message = `${stage} stage started`;
        break;
      case "stage_progress":
        message = `${stage} stage progress: ${data.progress || 0}%`;
        break;
      case "stage_complete":
        message = `${stage} stage completed`;
        status = "completed";
        break;
      case "content_chunk":
        message = `Content chunk received (${data.content?.length || 0} chars)`;
        level = "debug";
        break;
      case "complete":
        message = `Stream generation completed`;
        status = "completed";
        break;
      case "error":
        message = `Stream error: ${data.error || "Unknown error"}`;
        status = "failed";
        level = "error";
        break;
    }

    return { level, status, message };
  }

  private categorizeError(error: Error): ErrorType {
    const message = error.message.toLowerCase();

    if (message.includes("timeout")) return "timeout";
    if (message.includes("network") || message.includes("fetch"))
      return "network";
    if (message.includes("validation") || message.includes("invalid"))
      return "validation";
    if (message.includes("permission") || message.includes("unauthorized"))
      return "permission";
    if (message.includes("parse") || message.includes("json")) return "parsing";
    if (message.includes("config")) return "configuration";
    if (message.includes("resource") || message.includes("memory"))
      return "resource";
    if (message.includes("api")) return "api_error";

    return "unknown";
  }

  private calculateAverage(numbers: number[]): number {
    if (numbers.length === 0) return 0;
    return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
  }

  private initializeCleanupTimer(): void {
    if (this.config.cleanupInterval > 0) {
      this.cleanupTimer = setInterval(
        () => this.cleanup(),
        this.config.cleanupInterval
      );
    }
  }

  /**
   * 获取当前状态摘要
   */
  getStatus() {
    return this.storage.getStatus();
  }

  /**
   * 添加外部日志
   */
  addExternalLog(log: ModuleExecutionLog): void {
    if (this.storage.getLog(log.id)) {
      console.warn(`Log with ID ${log.id} already exists, skipping`);
      return;
    }

    this.storage.addLog(log);
    this.storage.addSessionLog(log.sessionId, log.id);
    this.eventManager.emit("log_created", log);

    console.log(
      `📥 [External Log] Added external log: ${log.id} to session ${log.sessionId}`
    );
  }

  /**
   * 销毁管理器
   */
  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }

    this.storage.destroy();
    this.eventManager.clearCallbacks();
    this.streamingManager.clearAll();
  }
}

/**
 * 单例实例
 */
let logManagerInstance: LogManager | null = null;

export function getLogManager(config?: Partial<LogManagerConfig>): LogManager {
  if (!logManagerInstance) {
    logManagerInstance = new LogManager(config);
  }
  return logManagerInstance;
}

export function resetLogManager(): void {
  if (logManagerInstance) {
    logManagerInstance.destroy();
    logManagerInstance = null;
  }
}
