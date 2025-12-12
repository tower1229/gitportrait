/**
 * 通用流式引擎Hook - 基于调试平台组件
 *
 * 最大化复用调试平台的日志管理和流式内容处理
 */

import { useState, useCallback, useMemo } from "react";
import {
  useLogManager,
  useStreamingContent,
} from "@/components/debug-platform/hooks";
import { getLogManager } from "@/lib/ai/core/utils/LogManager";
import toast from "react-hot-toast";

interface StreamingEngineConfig {
  sessionId: string;
  apiEndpoint: string;
  requestData: Record<string, unknown>;
  onComplete?: (result: string) => void;
  onError?: (error: string) => void;
  maxLogs?: number;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

interface StreamingEngineState {
  isStreaming: boolean;
  progress: number;
  currentStage: string | null;
  error: string | null;
  finalResult: string | null;
}

export const useStreamingEngine = (config: StreamingEngineConfig) => {
  const {
    sessionId,
    apiEndpoint,
    requestData,
    onComplete,
    onError,
    maxLogs = 100,
    autoRefresh = true,
    refreshInterval = 1000,
  } = config;

  // 🎯 复用调试平台的日志管理Hook
  const { logs, filteredLogs, statistics, loadLogs, isLoading } = useLogManager(
    {
      sessionId,
      maxLogs,
      autoRefresh,
      refreshInterval,
    }
  );

  // 🎯 复用调试平台的流式内容管理Hook
  const {
    streamingContents,
    isLogStreaming,
    getAccumulatedContent,
    clearStreamingContent,
  } = useStreamingContent({
    sessionId,
    onContentUpdate: (logId, content, isComplete) => {
      if (isComplete) {
        onComplete?.(content);
      }
    },
  });

  const [state, setState] = useState<StreamingEngineState>({
    isStreaming: false,
    progress: 0,
    currentStage: null,
    error: null,
    finalResult: null,
  });

  // 🎯 复用调试平台的日志管理器
  const logManager = getLogManager();

  // 🎯 计算进度 - 基于调试平台的日志统计
  const progress = useMemo(() => {
    const completedLogs = logs.filter((log) => log.status === "completed");
    const totalStages = 4; // 默认4个阶段
    return Math.min(100, (completedLogs.length / totalStages) * 100);
  }, [logs]);

  // 🎯 获取当前阶段
  const currentStage = useMemo(() => {
    const runningLog = logs.find((log) => log.status === "running");
    return runningLog?.moduleType || null;
  }, [logs]);

  // 启动流式生成
  const startStreaming = useCallback(async () => {
    try {
      setState((prev) => ({
        ...prev,
        isStreaming: true,
        error: null,
        finalResult: null,
      }));
      clearStreamingContent();

      // 🎯 使用调试平台的日志记录
      const logId = logManager.logExecutionStart(
        sessionId,
        "analyzer", // 使用有效的ModuleType
        "AI描述生成器",
        {
          apiEndpoint,
          requestData: Object.keys(requestData),
        }
      );

      // 记录开始信息
      logManager.logInfo(sessionId, "analyzer", "🚀 启动 AI 描述生成管道", {
        requestData: Object.keys(requestData),
      });

      // 发送请求
      const response = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestData),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      // 处理流式响应
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Failed to get response stream reader");
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let finalResult = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const eventData = JSON.parse(line.slice(6));

              if (eventData === "[DONE]") {
                // 完成
                logManager.logExecutionComplete(logId, {
                  status: "success",
                  content: finalResult,
                });
                logManager.logInfo(
                  sessionId,
                  "analyzer",
                  `🎉 AI 描述生成完成 (${finalResult.length} 字符)`,
                  { finalResult }
                );
                setState((prev) => ({
                  ...prev,
                  isStreaming: false,
                  finalResult,
                }));
                // 🎯 确保状态立即更新
                setTimeout(() => {
                  setState((prev) => ({ ...prev, isStreaming: false }));
                }, 0);
                break;
              }

              // 🎯 根据事件类型记录有意义的调试信息
              switch (eventData.type) {
                case "stage_start":
                  logManager.logInfo(
                    sessionId,
                    "analyzer",
                    `🚀 ${eventData.stage} 阶段开始`,
                    {
                      stage: eventData.stage,
                      metadata: eventData.data?.metadata,
                    }
                  );
                  break;
                case "stage_progress":
                  if (eventData.data?.content) {
                    // 对于有内容的进度更新，记录为流式内容
                    logManager.logStreamEvent(
                      sessionId,
                      "analyzer",
                      "content_chunk",
                      eventData.stage,
                      {
                        content: eventData.data.content,
                        progress: eventData.data.progress,
                        metadata: eventData.data.metadata,
                        isComplete: false,
                      }
                    );
                  } else {
                    // 对于纯进度更新，记录为信息日志
                    logManager.logInfo(
                      sessionId,
                      "analyzer",
                      `📊 ${eventData.stage} 进度: ${
                        eventData.data?.progress || 0
                      }%`,
                      {
                        stage: eventData.stage,
                        progress: eventData.data?.progress,
                      }
                    );
                  }
                  break;
                case "stage_complete":
                  logManager.logInfo(
                    sessionId,
                    "analyzer",
                    `✅ ${eventData.stage} 阶段完成`,
                    {
                      stage: eventData.stage,
                      metadata: eventData.data?.metadata,
                    }
                  );
                  break;
                case "content_chunk":
                  logManager.logStreamEvent(
                    sessionId,
                    "analyzer",
                    "content_chunk",
                    eventData.stage,
                    {
                      content: eventData.data?.content,
                      progress: eventData.data?.progress,
                      metadata: eventData.data?.metadata,
                      isComplete: false,
                    }
                  );
                  break;
                case "complete":
                  logManager.logInfo(sessionId, "analyzer", `🎉 生成完成`, {
                    metadata: eventData.data?.metadata,
                  });
                  break;
                case "error":
                  logManager.logError(
                    sessionId,
                    "analyzer",
                    new Error(eventData.data?.error || "未知错误"),
                    {
                      stage: eventData.stage,
                      metadata: eventData.data?.metadata,
                    }
                  );
                  break;
              }

              if (eventData.type === "complete") {
                finalResult = eventData.data?.content || "";
              }
            } catch (parseError) {
              console.error("解析流式数据失败:", parseError);
            }
          }
        }
      }

      reader.releaseLock();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "生成失败";
      setState((prev) => ({
        ...prev,
        isStreaming: false,
        error: errorMessage,
      }));
      onError?.(errorMessage);
      toast.error(`生成失败: ${errorMessage}`);
    } finally {
      // 🎯 确保状态立即更新
      setState((prev) => ({ ...prev, isStreaming: false }));
    }
  }, [
    sessionId,
    apiEndpoint,
    requestData,
    logManager,
    clearStreamingContent,
    onComplete,
    onError,
  ]);

  // 停止生成
  const stopStreaming = useCallback(() => {
    setState((prev) => ({ ...prev, isStreaming: false }));
    toast.success("已停止生成");
  }, []);

  // 重置状态
  const resetState = useCallback(() => {
    setState({
      isStreaming: false,
      progress: 0,
      currentStage: null,
      error: null,
      finalResult: null,
    });
    clearStreamingContent();
    logManager.cleanup();
  }, [clearStreamingContent, logManager]);

  return {
    // 状态
    ...state,
    progress,
    currentStage,

    // 日志相关
    logs,
    filteredLogs,
    statistics,
    streamingContents,
    isLogStreaming,
    getAccumulatedContent,
    isLoading,

    // 操作方法
    startStreaming,
    stopStreaming,
    resetState,
    loadLogs,
  };
};
