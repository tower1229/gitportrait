/**
 * 日志事件管理模块
 * 负责事件的发送和回调管理
 */

import type { ModuleExecutionLog, LogEventCallback } from "@/types";

export class LogEventManager {
  private eventCallbacks: LogEventCallback[] = [];

  /**
   * 添加事件监听器
   */
  addEventCallback(callback: LogEventCallback): void {
    this.eventCallbacks.push(callback);
  }

  /**
   * 移除事件监听器
   */
  removeEventCallback(callback: LogEventCallback): void {
    const index = this.eventCallbacks.indexOf(callback);
    if (index > -1) {
      this.eventCallbacks.splice(index, 1);
    }
  }

  /**
   * 发送标准日志事件
   */
  emit(eventType: string, log: ModuleExecutionLog): void {
    const event = {
      type: eventType,
      log,
      timestamp: Date.now(),
    };

    this.notifyCallbacks(event);
  }

  /**
   * 发送流式事件
   */
  emitStreamEvent(
    eventType: "stream_event" | "stream_content_update",
    data: any
  ): void {
    const customEvent = {
      type: eventType,
      ...data,
    };

    this.notifyCallbacks(customEvent);
  }

  /**
   * 通知所有回调
   */
  private notifyCallbacks(event: any): void {
    this.eventCallbacks.forEach((callback) => {
      try {
        callback(event);
      } catch (error) {
        console.error("Error in log event callback:", error);
      }
    });
  }

  /**
   * 清理所有回调
   */
  clearCallbacks(): void {
    this.eventCallbacks.length = 0;
  }

  /**
   * 获取回调数量
   */
  getCallbackCount(): number {
    return this.eventCallbacks.length;
  }
}
