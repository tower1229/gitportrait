/**
 * useAIAnalysis Hook
 *
 * Hook for managing AI Analysis functionality:
 * - Status polling
 * - Detail fetching
 * - History management
 * - Trigger analysis
 */

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import useSWR from "swr";
import { apiGet, apiPost } from "../lib/api-client";
import type {
  AnalysisStatus,
  AnalysisStage,
  AnalysisResult,
  AnalysisStatusResponse,
  AnalysisDetailResponse,
  AnalysisHistoryResponse,
} from "@/shared/types/ai/analysis";

/**
 * Analysis status type
 */
export interface AnalysisStatusData {
  status: AnalysisStatus;
  stage?: AnalysisStage;
  analysisId?: string;
  finalText?: string;
  error?: string;
  canRegenerate: boolean;
  analysisDataVersion?: string | null;
  currentDataVersion?: string | null;
  progress?: number;
}

/**
 * Hook return type
 */
export interface UseAIAnalysisReturn {
  // Status
  status: AnalysisStatusData | null;
  isLoading: boolean;
  error: string | null;
  isGenerating: boolean;
  isTriggering: boolean;

  // Result
  result: AnalysisResult | null;

  // Actions
  trigger: (
    userData: any,
    extendedData: any,
    reason?: "data_refresh" | "manual",
    locale?: "en" | "zh"
  ) => Promise<void>;
  refetch: () => void;
  fetchDetail: () => Promise<void>;
}

/**
 * useAIAnalysis Hook
 *
 * @param enabled - Whether to enable auto-fetching
 * @param pollingInterval - Polling interval while generating (ms)
 */
export function useAIAnalysis(
  enabled: boolean = true,
  pollingInterval: number = 5000
): UseAIAnalysisReturn {
  const [detail, setDetail] = useState<AnalysisDetailResponse | null>(null);
  const [isGeneratingState, setIsGeneratingState] = useState(false);
  const [fetchedAnalysisId, setFetchedAnalysisId] = useState<string | null>(
    null
  );
  // 使用 ref 保存最新的生成状态，避免闭包问题
  const isGeneratingStateRef = useRef(false);

  // Fetch status
  const {
    data: statusData,
    error: statusError,
    mutate: refetch,
    isLoading,
  } = useSWR<AnalysisStatusData>(
    enabled ? "/api/ai/analysis/status" : null,
    async (url: string) => {
      const response = await apiGet<AnalysisStatusResponse>(url);
      const status: AnalysisStatusData = {
        status: response.status,
        stage: response.stage,
        analysisId: response.analysisId,
        finalText: response.finalText,
        error: response.error,
        canRegenerate: response.canRegenerate,
        analysisDataVersion: response.analysisDataVersion ?? null,
        currentDataVersion: response.currentDataVersion ?? null,
        progress: response.progress,
      };
      // Update generating state for polling control
      const isGenerating = status.status === "generating";
      setIsGeneratingState(isGenerating);
      isGeneratingStateRef.current = isGenerating;
      return status;
    },
    {
      // 禁用 SWR 的自动轮询，改用自定义递归轮询
      refreshInterval: 0,
      revalidateOnFocus: true,
    }
  );

  // 自定义轮询：上一次请求完成后再等待 5s 发起下一次
  useEffect(() => {
    if (!enabled || !isGeneratingState) {
      return;
    }

    let isCancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (isCancelled) return;

      try {
        // 触发 SWR 重新验证
        await refetch();
        // 请求完成后，等待指定间隔再发起下一次（使用 ref 获取最新状态）
        if (!isCancelled && isGeneratingStateRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      } catch (err) {
        console.error("[useAIAnalysis] Polling error:", err);
        // 即使出错也继续轮询（使用 ref 获取最新状态）
        if (!isCancelled && isGeneratingStateRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      }
    };

    // 开始轮询
    poll();

    return () => {
      isCancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [enabled, isGeneratingState, pollingInterval, refetch]);

  // Trigger analysis
  const trigger = useCallback(
    async (
      userData: any,
      extendedData: any,
      reason: "data_refresh" | "manual" = "data_refresh",
      locale: "en" | "zh" = "en"
    ) => {
      setIsTriggering(true);
      setFetchedAnalysisId(null);

      try {
        await apiPost<{ status: string; analysisId: string }>(
          "/api/ai/analysis/trigger",
          {
            userData,
            extendedData,
            reason,
            locale,
          }
        );

        // Trigger immediate status refresh
        await refetch();
      } catch (error) {
        console.error("[useAIAnalysis] Trigger failed:", error);
        throw error;
      } finally {
        setIsTriggering(false);
      }
    },
    [refetch]
  );

  // Fetch detail
  const fetchDetail = useCallback(async (analysisId?: string) => {
    try {
      const response = await apiGet<AnalysisDetailResponse>(
        analysisId
          ? `/api/ai/analysis/detail?analysisId=${analysisId}`
          : "/api/ai/analysis/detail"
      );
      setDetail(response);
      if (analysisId) {
        setFetchedAnalysisId(analysisId);
      }
    } catch (error) {
      console.error("[useAIAnalysis] Fetch detail failed:", error);
    }
  }, []);

  // Auto-fetch detail when status changes to done
  useEffect(() => {
    const currentAnalysisId = statusData?.analysisId;
    if (
      statusData?.status === "done" &&
      currentAnalysisId &&
      currentAnalysisId !== fetchedAnalysisId
    ) {
      console.log(
        `[useAIAnalysis] Status changed to done, fetching detail for analysis: ${currentAnalysisId}`
      );
      fetchDetail(currentAnalysisId);
    }
  }, [
    statusData?.status,
    statusData?.analysisId,
    fetchedAnalysisId,
    fetchDetail,
  ]);

  // Extract result from detail
  const result: AnalysisResult | null = detail?.result || null;

  // Derived states
  const isGenerating = useMemo(
    () => statusData?.status === "generating" || false,
    [statusData?.status]
  );

  const [isTriggering, setIsTriggering] = useState(false);

  return {
    status: statusData ?? null,
    isLoading,
    error: statusError?.message ?? null,
    isGenerating,
    isTriggering,
    result,
    trigger,
    refetch,
    fetchDetail,
  };
}

