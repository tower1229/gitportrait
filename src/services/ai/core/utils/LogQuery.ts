/**
 * 日志查询模块
 * 负责日志的过滤、排序和分页
 */

import type { ModuleExecutionLog } from "@/types";
import type { LogFilter } from "./types";

export class LogQuery {
  /**
   * 查询日志
   */
  static queryLogs(
    logs: ModuleExecutionLog[],
    filter: LogFilter
  ): {
    logs: ModuleExecutionLog[];
    total: number;
    hasMore: boolean;
  } {
    let filteredLogs = [...logs];

    // 应用过滤条件
    filteredLogs = this.applyFilters(filteredLogs, filter);

    // 排序
    filteredLogs = this.sortLogs(filteredLogs, filter.sort);

    // 分页
    const total = filteredLogs.length;
    if (filter.limit) {
      filteredLogs = filteredLogs.slice(0, filter.limit);
    }

    return {
      logs: filteredLogs,
      total,
      hasMore: filter.limit ? total > filter.limit : false,
    };
  }

  /**
   * 应用过滤条件
   */
  private static applyFilters(
    logs: ModuleExecutionLog[],
    filter: LogFilter
  ): ModuleExecutionLog[] {
    let filtered = logs;

    if (filter.sessionIds?.length) {
      filtered = filtered.filter((log) =>
        filter.sessionIds!.includes(log.sessionId)
      );
    }

    if (filter.moduleTypes?.length) {
      filtered = filtered.filter((log) =>
        filter.moduleTypes!.includes(log.moduleType)
      );
    }

    if (filter.levels?.length) {
      filtered = filtered.filter((log) => filter.levels!.includes(log.level));
    }

    if (filter.statuses?.length) {
      filtered = filtered.filter((log) =>
        filter.statuses!.includes(log.status)
      );
    }

    if (filter.timeRange) {
      filtered = filtered.filter(
        (log) =>
          log.timestamp >= filter.timeRange!.start &&
          log.timestamp <= filter.timeRange!.end
      );
    }

    if (filter.errorTypes?.length) {
      filtered = filtered.filter(
        (log) => log.error && filter.errorTypes!.includes(log.error.type)
      );
    }

    if (filter.keywords?.length) {
      const keywords = filter.keywords.map((k) => k.toLowerCase());
      filtered = filtered.filter((log) =>
        keywords.some(
          (keyword) =>
            log.message.toLowerCase().includes(keyword) ||
            log.moduleName.toLowerCase().includes(keyword)
        )
      );
    }

    return filtered;
  }

  /**
   * 排序日志
   */
  private static sortLogs(
    logs: ModuleExecutionLog[],
    sort?: { field: string; direction: "asc" | "desc" }
  ): ModuleExecutionLog[] {
    if (sort) {
      return logs.sort((a, b) => {
        const aValue = this.getSortValue(a, sort.field);
        const bValue = this.getSortValue(b, sort.field);

        let primaryDiff: number;
        if (sort.direction === "desc") {
          primaryDiff = bValue - aValue;
        } else {
          primaryDiff = aValue - bValue;
        }

        if (primaryDiff === 0) {
          const aSequence = this.extractSequenceFromLogId(a.id);
          const bSequence = this.extractSequenceFromLogId(b.id);
          return sort.direction === "desc"
            ? bSequence - aSequence
            : aSequence - aSequence;
        }
        return primaryDiff;
      });
    } else {
      // 默认按时间戳降序排列
      return logs.sort((a, b) => {
        const timestampDiff = b.timestamp - a.timestamp;
        if (timestampDiff !== 0) {
          return timestampDiff;
        }

        const aSequence = this.extractSequenceFromLogId(a.id);
        const bSequence = this.extractSequenceFromLogId(b.id);
        return bSequence - aSequence;
      });
    }
  }

  /**
   * 获取排序值
   */
  private static getSortValue(log: ModuleExecutionLog, field: string): number {
    switch (field) {
      case "timestamp":
        return log.timestamp;
      case "processingTime":
        return log.processingTime || 0;
      case "level":
        return this.getLevelPriority(log.level);
      case "status":
        return this.getStatusPriority(log.status);
      default:
        return 0;
    }
  }

  /**
   * 获取日志级别优先级
   */
  private static getLevelPriority(level: string): number {
    const priorities: Record<string, number> = {
      trace: 1,
      debug: 2,
      info: 3,
      warn: 4,
      error: 5,
      fatal: 6,
    };
    return priorities[level] || 0;
  }

  /**
   * 获取状态优先级
   */
  private static getStatusPriority(status: string): number {
    const priorities: Record<string, number> = {
      completed: 1,
      running: 2,
      pending: 3,
      retrying: 4,
      timeout: 5,
      cancelled: 6,
      failed: 7,
    };
    return priorities[status] || 0;
  }

  /**
   * 从日志ID中提取序列号
   */
  private static extractSequenceFromLogId(logId: string): number {
    const match = logId.match(/^log-\d+-(\d+)-/);
    if (match && match[1]) {
      return parseInt(match[1], 10);
    }
    return 0;
  }
}
