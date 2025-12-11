/**
 * 日志导出模块
 * 负责日志的多种格式导出
 */

import type { ModuleExecutionLog, LogExportOptions } from "@/types";

export class LogExport {
  /**
   * 导出日志
   */
  static exportLogs(
    logs: ModuleExecutionLog[],
    options: LogExportOptions
  ): Blob {
    switch (options.format) {
      case "json":
        return this.exportAsJSON(logs, options);
      case "csv":
        return this.exportAsCSV(logs, options);
      case "txt":
        return this.exportAsText(logs, options);
      default:
        throw new Error(`Unsupported export format: ${options.format}`);
    }
  }

  /**
   * 导出为JSON格式
   */
  private static exportAsJSON(
    logs: ModuleExecutionLog[],
    options: LogExportOptions
  ): Blob {
    const data = {
      timestamp: Date.now(),
      totalLogs: logs.length,
      logs: options.includeMetadata
        ? logs
        : logs.map((log) => ({
            id: log.id,
            sessionId: log.sessionId,
            moduleType: log.moduleType,
            moduleName: log.moduleName,
            level: log.level,
            status: log.status,
            message: log.message,
            timestamp: log.timestamp,
            processingTime: log.processingTime,
          })),
    };

    const jsonString = JSON.stringify(data, null, 2);
    return new Blob([jsonString], { type: "application/json" });
  }

  /**
   * 导出为CSV格式
   */
  private static exportAsCSV(
    logs: ModuleExecutionLog[],
    _options: LogExportOptions
  ): Blob {
    const headers = [
      "ID",
      "Session ID",
      "Module Type",
      "Module Name",
      "Level",
      "Status",
      "Message",
      "Timestamp",
      "Processing Time",
      "Error Type",
    ];

    const rows = logs.map((log) => [
      log.id,
      log.sessionId,
      log.moduleType,
      log.moduleName,
      log.level,
      log.status,
      `"${log.message.replace(/"/g, '""')}"`,
      new Date(log.timestamp).toISOString(),
      log.processingTime || "",
      log.error?.type || "",
    ]);

    const csvContent = [headers, ...rows]
      .map((row) => row.join(","))
      .join("\n");

    return new Blob([csvContent], { type: "text/csv" });
  }

  /**
   * 导出为文本格式
   */
  private static exportAsText(
    logs: ModuleExecutionLog[],
    _options: LogExportOptions
  ): Blob {
    const content = logs
      .map((log) => {
        const timestamp = new Date(log.timestamp).toISOString();
        const duration = log.processingTime ? ` (${log.processingTime}ms)` : "";
        const error = log.error ? ` ERROR: ${log.error.message}` : "";

        return `[${timestamp}] ${log.level.toUpperCase()} [${log.moduleType}:${
          log.moduleName
        }] ${log.status.toUpperCase()}${duration} - ${log.message}${error}`;
      })
      .join("\n");

    return new Blob([content], { type: "text/plain" });
  }
}
