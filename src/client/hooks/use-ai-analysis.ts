/**
 * useAIAnalysis Hook
 *
 * Hook for managing AI Analysis functionality:
 * - Status polling
 * - Detail fetching
 * - History management
 * - Trigger analysis
 */

import { useState, useCallback, useEffect, useMemo } from "react";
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
      setIsGeneratingState(status.status === "generating");
      return status;
    },
    {
      // Enable polling while generating
      refreshInterval: isGeneratingState ? pollingInterval : 0,
      revalidateOnFocus: true,
      dedupingInterval: pollingInterval,
    }
  );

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

