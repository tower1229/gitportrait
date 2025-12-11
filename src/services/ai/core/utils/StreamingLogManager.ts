/**
 * 流式日志管理模块
 * 负责流式日志的聚合和管理
 */

import type { ModuleExecutionLog } from "@/types";
import type { StreamingLogEntry } from "./types";

export class StreamingLogManager {
  private streamingLogs: Map<string, StreamingLogEntry> = new Map();

  constructor(private storage: any, private eventManager: any) {}

  /**
   * 处理流式内容块
   */
  handleStreamingContentChunk(
    sessionId: string,
    moduleType: string,
    stage: string,
    content: string,
    message?: string,
    metadata?: any,
    isComplete?: boolean
  ): string {
    const streamKey = `${sessionId}-${moduleType}-${stage}`;
    const now = Date.now();

    let streamingLog = this.streamingLogs.get(streamKey);

    if (!streamingLog) {
      streamingLog = this.createNewStreamingLog(
        sessionId,
        moduleType,
        stage,
        content,
        now,
        isComplete
      );
      this.streamingLogs.set(streamKey, streamingLog);

      this.createInitialLog(
        streamingLog,
        message,
        content,
        stage,
        isComplete ?? false,
        metadata
      );

      if (isComplete) {
        this.streamingLogs.delete(streamKey);
      }
    } else {
      this.updateExistingStreamingLog(
        streamingLog,
        content,
        now,
        isComplete ?? false,
        message,
        stage,
        metadata
      );

      if (isComplete) {
        this.streamingLogs.delete(streamKey);
      }
    }

    this.emitStreamUpdate(streamingLog, content, now);

    return streamingLog.logId;
  }

  /**
   * 完成流式日志
   */
  completeStreamingLog(
    sessionId: string,
    moduleType: string,
    stage: string,
    finalMetadata?: any
  ): string | null {
    const streamKey = `${sessionId}-${moduleType}-${stage}`;
    const streamingLog = this.streamingLogs.get(streamKey);

    if (!streamingLog) {
      return null;
    }

    const now = Date.now();
    const processingTime = now - streamingLog.startTime;

    this.updateFinalLog(streamingLog, stage, processingTime, finalMetadata);
    this.streamingLogs.delete(streamKey);

    return streamingLog.logId;
  }

  /**
   * 创建新的流式日志
   */
  private createNewStreamingLog(
    sessionId: string,
    moduleType: string,
    stage: string,
    content: string,
    now: number,
    isComplete?: boolean
  ): StreamingLogEntry {
    const logId = this.storage.generateLogId(now);
    return {
      logId,
      sessionId,
      moduleType,
      stage,
      accumulatedContent: content,
      startTime: now,
      lastUpdateTime: now,
      chunkCount: 1,
    };
  }

  /**
   * 创建初始日志条目
   */
  private createInitialLog(
    streamingLog: StreamingLogEntry,
    message: string | undefined,
    content: string,
    stage: string,
    isComplete: boolean,
    metadata?: any
  ): void {
    const initialLog: ModuleExecutionLog = {
      id: streamingLog.logId,
      sessionId: streamingLog.sessionId,
      moduleType: streamingLog.moduleType as any,
      moduleName: `${streamingLog.moduleType}-streaming`,
      level: "info",
      status: isComplete ? "completed" : "running",
      message: this.generateLogMessage(message, content, stage, isComplete),
      timestamp: streamingLog.startTime,
      startTime: streamingLog.startTime,
      endTime: isComplete ? streamingLog.startTime : undefined,
      context: {
        streamingContent: {
          stage,
          isStreaming: !isComplete,
          accumulatedContent: content,
          chunkCount: 1,
          startTime: streamingLog.startTime,
          completedAt: isComplete ? streamingLog.startTime : undefined,
        },
        metadata,
      },
    };

    this.storage.addLog(initialLog);
    this.eventManager.emit("log_created", initialLog);
    this.storage.addSessionLog(streamingLog.sessionId, streamingLog.logId);
    this.eventManager.emit("session_started", initialLog);
  }

  /**
   * 更新现有的流式日志
   */
  private updateExistingStreamingLog(
    streamingLog: StreamingLogEntry,
    content: string,
    now: number,
    isComplete: boolean,
    message: string | undefined,
    stage: string,
    metadata?: any
  ): void {
    streamingLog.accumulatedContent += content;
    streamingLog.lastUpdateTime = now;
    streamingLog.chunkCount++;

    const existingLog = this.storage.getLog(streamingLog.logId);
    if (existingLog) {
      const updatedLog: ModuleExecutionLog = {
        ...existingLog,
        message: this.generateUpdatedLogMessage(
          message,
          stage,
          streamingLog.chunkCount,
          streamingLog.accumulatedContent.length,
          isComplete
        ),
        timestamp: now,
        status: isComplete ? "completed" : "running",
        endTime: isComplete ? now : undefined,
        context: {
          ...existingLog.context,
          streamingContent: {
            stage,
            isStreaming: !isComplete,
            accumulatedContent: streamingLog.accumulatedContent,
            chunkCount: streamingLog.chunkCount,
            startTime: streamingLog.startTime,
            lastUpdateTime: now,
            completedAt: isComplete ? now : undefined,
          },
          metadata,
        },
      };

      this.storage.updateLog(updatedLog);
      this.eventManager.emit("log_updated", updatedLog);
    }
  }

  /**
   * 更新最终日志状态
   */
  private updateFinalLog(
    streamingLog: StreamingLogEntry,
    stage: string,
    processingTime: number,
    finalMetadata?: any
  ): void {
    const existingLog = this.storage.getLog(streamingLog.logId);
    if (existingLog) {
      const completedLog: ModuleExecutionLog = {
        ...existingLog,
        status: "completed",
        message: `✅ ${stage} 流式内容生成完成 (${streamingLog.chunkCount} chunks, ${streamingLog.accumulatedContent.length} chars)`,
        timestamp: Date.now(),
        endTime: Date.now(),
        processingTime,
        context: {
          ...existingLog.context,
          streamingContent: {
            stage,
            isStreaming: false,
            accumulatedContent: streamingLog.accumulatedContent,
            chunkCount: streamingLog.chunkCount,
            startTime: streamingLog.startTime,
            lastUpdateTime: Date.now(),
            completedAt: Date.now(),
            processingTime,
          },
          finalMetadata,
        },
      };

      this.storage.updateLog(completedLog);
      this.eventManager.emit("log_updated", completedLog);
    }
  }

  /**
   * 发送流式更新事件
   */
  private emitStreamUpdate(
    streamingLog: StreamingLogEntry,
    content: string,
    now: number
  ): void {
    this.eventManager.emit("stream_content_update", {
      logId: streamingLog.logId,
      sessionId: streamingLog.sessionId,
      moduleType: streamingLog.moduleType,
      stage: streamingLog.stage,
      content,
      accumulatedContent: streamingLog.accumulatedContent,
      chunkCount: streamingLog.chunkCount,
      timestamp: now,
    });
  }

  /**
   * 生成日志消息
   */
  private generateLogMessage(
    providedMessage: string | undefined,
    content: string,
    stage: string,
    isComplete: boolean
  ): string {
    if (providedMessage) {
      return providedMessage;
    }

    if (isComplete) {
      return `✅ ${content}`;
    }

    return `🌊 ${stage} 流式内容生成中...`;
  }

  /**
   * 生成更新后的日志消息
   */
  private generateUpdatedLogMessage(
    providedMessage: string | undefined,
    stage: string,
    chunkCount: number,
    accumulatedContentLength: number,
    isComplete: boolean
  ): string {
    if (providedMessage) {
      return providedMessage;
    }

    if (isComplete) {
      return `✅ ${stage} 完成 (${chunkCount} chunks, ${accumulatedContentLength} chars)`;
    }

    return `🌊 ${stage} 流式内容生成中... (${chunkCount} chunks, ${accumulatedContentLength} chars)`;
  }

  /**
   * 清理所有流式日志
   */
  clearAll(): void {
    this.streamingLogs.clear();
  }
}
