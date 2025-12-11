/**
 * 日志存储模块
 * 负责日志的增删改查和批量处理
 */

import type { ModuleExecutionLog } from "@/types";

export class LogStorage {
  private logs: Map<string, ModuleExecutionLog> = new Map();
  private sessionLogs: Map<string, string[]> = new Map();
  private batchQueue: ModuleExecutionLog[] = [];
  private batchTimer?: NodeJS.Timeout;
  private logCounter: number = 0;

  constructor(private config: { enablePersistence: boolean }) {}

  /**
   * 生成唯一日志ID
   */
  generateLogId(timestamp?: number): string {
    const ts = timestamp || Date.now();
    const counter = this.logCounter++;
    const random = Math.random().toString(36).substring(2, 11);
    return `log-${ts}-${counter}-${random}`;
  }

  /**
   * 添加日志
   */
  addLog(log: ModuleExecutionLog): void {
    this.logs.set(log.id, log);

    if (this.config.enablePersistence) {
      this.batchQueue.push(log);
      this.scheduleBatchWrite();
    }
  }

  /**
   * 更新日志
   */
  updateLog(log: ModuleExecutionLog): void {
    this.logs.set(log.id, log);

    if (this.config.enablePersistence) {
      this.batchQueue.push(log);
      this.scheduleBatchWrite();
    }
  }

  /**
   * 获取日志
   */
  getLog(logId: string): ModuleExecutionLog | undefined {
    return this.logs.get(logId);
  }

  /**
   * 获取所有日志
   */
  getAllLogs(): ModuleExecutionLog[] {
    return Array.from(this.logs.values());
  }

  /**
   * 添加会话日志关联
   */
  addSessionLog(sessionId: string, logId: string): void {
    if (!this.sessionLogs.has(sessionId)) {
      this.sessionLogs.set(sessionId, []);
    }
    this.sessionLogs.get(sessionId)!.push(logId);
  }

  /**
   * 获取会话的所有日志ID
   */
  getSessionLogIds(sessionId: string): string[] {
    return this.sessionLogs.get(sessionId) || [];
  }

  /**
   * 获取会话的所有日志
   */
  getSessionLogs(sessionId: string): ModuleExecutionLog[] {
    const logIds = this.getSessionLogIds(sessionId);
    return logIds
      .map((id) => this.logs.get(id))
      .filter(Boolean) as ModuleExecutionLog[];
  }

  /**
   * 清理所有日志
   */
  clearAll(): number {
    const totalCount = this.logs.size;
    this.logs.clear();
    this.sessionLogs.clear();
    return totalCount;
  }

  /**
   * 获取存储状态
   */
  getStatus(): {
    totalLogs: number;
    activeSessions: number;
    memoryUsage: number;
    oldestLog?: number;
    newestLog?: number;
  } {
    const allLogs = Array.from(this.logs.values());
    const timestamps = allLogs.map((l) => l.timestamp);

    return {
      totalLogs: this.logs.size,
      activeSessions: this.sessionLogs.size,
      memoryUsage: JSON.stringify(allLogs).length,
      oldestLog: timestamps.length > 0 ? Math.min(...timestamps) : undefined,
      newestLog: timestamps.length > 0 ? Math.max(...timestamps) : undefined,
    };
  }

  /**
   * 批量写入调度
   */
  private scheduleBatchWrite(): void {
    if (this.batchTimer) return;

    this.batchTimer = setTimeout(() => {
      this.processBatch();
      this.batchTimer = undefined;
    }, 1000);
  }

  /**
   * 处理批量写入
   */
  private processBatch(): void {
    if (this.batchQueue.length === 0) return;

    console.log(`Processing batch of ${this.batchQueue.length} logs`);
    this.batchQueue.length = 0;
  }

  /**
   * 销毁存储
   */
  destroy(): void {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = undefined;
    }
    this.logs.clear();
    this.sessionLogs.clear();
    this.batchQueue.length = 0;
  }
}
