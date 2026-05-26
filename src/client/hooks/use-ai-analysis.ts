/**
 * useAIAnalysis Hook
 *
 * Hook for managing AI Analysis functionality:
 * - Status polling with auto-continue for ready_* stages
 * - Detail fetching
 * - Trigger analysis (stage 1)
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
} from "@/shared/types/ai/analysis";
import {
  analysisStatusRequiresContinue,
  getAnalysisStageFromStatus,
  isAnalysisInProgress,
} from "@/shared/types/ai/analysis";

const READY_STAGE_TIMEOUT_MS = 30_000;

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
  actionRequired?: "continue";
}

/**
 * Hook return type
 */
export interface UseAIAnalysisReturn {
  status: AnalysisStatusData | null;
  isLoading: boolean;
  error: string | null;
  isGenerating: boolean;
  isTriggering: boolean;
  result: AnalysisResult | null;
  trigger: (
    userData: any,
    extendedData: any,
    reason?: "data_refresh" | "manual"
  ) => Promise<void>;
  refetch: () => void;
  fetchDetail: () => Promise<void>;
}

export function useAIAnalysis(
  enabled: boolean = true,
  pollingInterval: number = 5000
): UseAIAnalysisReturn {
  const [detail, setDetail] = useState<AnalysisDetailResponse | null>(null);
  const [isGeneratingState, setIsGeneratingState] = useState(false);
  const [fetchedAnalysisId, setFetchedAnalysisId] = useState<string | null>(
    null
  );
  const [isTriggering, setIsTriggering] = useState(false);
  const [continueError, setContinueError] = useState<string | null>(null);

  const isGeneratingStateRef = useRef(false);
  const hasTriggeredInsightRef = useRef(false);
  const hasTriggeredGazeRef = useRef(false);
  const hasTriggeredWriterRef = useRef(false);
  const readyInsightDetectedAtRef = useRef<number | null>(null);
  const readyGazeDetectedAtRef = useRef<number | null>(null);
  const readyWriterDetectedAtRef = useRef<number | null>(null);
  const continueAnalysisRef = useRef<
    ((analysisId: string) => Promise<void>) | null
  >(null);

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
        actionRequired: response.actionRequired,
      };
      const isGenerating = isAnalysisInProgress(status.status);
      setIsGeneratingState(isGenerating);
      isGeneratingStateRef.current = isGenerating;
      return status;
    },
    {
      refreshInterval: 0,
      revalidateOnFocus: true,
    }
  );

  const continueAnalysis = useCallback(
    async (analysisId: string) => {
      await apiPost<{ analysisId: string; status: AnalysisStatus }>(
        "/api/ai/analysis/continue",
        { analysisId }
      );
      await refetch();
    },
    [refetch]
  );

  continueAnalysisRef.current = continueAnalysis;

  // Auto-continue as soon as status shows ready_* (don't wait for poll interval)
  useEffect(() => {
    if (!enabled || !statusData?.analysisId) return;
    if (!analysisStatusRequiresContinue(statusData.status)) return;

    const analysisId = statusData.analysisId;
    const status = statusData.status;

    const run = async () => {
      if (status === "ready_insight" && !hasTriggeredInsightRef.current) {
        hasTriggeredInsightRef.current = true;
        try {
          await continueAnalysis(analysisId);
        } catch {
          hasTriggeredInsightRef.current = false;
        }
      } else if (status === "ready_gaze" && !hasTriggeredGazeRef.current) {
        hasTriggeredGazeRef.current = true;
        try {
          await continueAnalysis(analysisId);
        } catch {
          hasTriggeredGazeRef.current = false;
        }
      } else if (status === "ready_writer" && !hasTriggeredWriterRef.current) {
        hasTriggeredWriterRef.current = true;
        try {
          await continueAnalysis(analysisId);
        } catch {
          hasTriggeredWriterRef.current = false;
        }
      }
    };

    void run();
  }, [enabled, statusData?.analysisId, statusData?.status, continueAnalysis]);

  const resetStageTriggers = useCallback(() => {
    hasTriggeredInsightRef.current = false;
    hasTriggeredGazeRef.current = false;
    hasTriggeredWriterRef.current = false;
    readyInsightDetectedAtRef.current = null;
    readyGazeDetectedAtRef.current = null;
    readyWriterDetectedAtRef.current = null;
  }, []);

  useEffect(() => {
    if (!enabled || !isGeneratingState) {
      return;
    }

    let isCancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const maybeAutoContinue = async (data: AnalysisStatusData) => {
      const analysisId = data.analysisId;
      if (!analysisId || !analysisStatusRequiresContinue(data.status)) {
        return false;
      }

      const triggerContinue = async (
        targetStatus: AnalysisStatus,
        triggeredRef: { current: boolean },
        detectedAtRef: { current: number | null },
        stageLabel: string
      ) => {
        if (data.status !== targetStatus) return false;

        if (detectedAtRef.current === null) {
          detectedAtRef.current = Date.now();
        }

        if (
          detectedAtRef.current !== null &&
          Date.now() - detectedAtRef.current > READY_STAGE_TIMEOUT_MS
        ) {
          setContinueError(
            `${stageLabel} failed to start. Please try again.`
          );
          setIsGeneratingState(false);
          isGeneratingStateRef.current = false;
          triggeredRef.current = false;
          detectedAtRef.current = null;
          return true;
        }

        if (!triggeredRef.current && continueAnalysisRef.current) {
          triggeredRef.current = true;
          try {
            await continueAnalysisRef.current(analysisId);
          } catch (err) {
            const message =
              err instanceof Error ? err.message : "Failed to continue analysis";
            if (message.includes("429") || message.includes("running")) {
              triggeredRef.current = false;
              detectedAtRef.current = null;
            } else {
              setContinueError(message);
              setIsGeneratingState(false);
              isGeneratingStateRef.current = false;
              triggeredRef.current = false;
            }
          }
        }
        return true;
      };

      if (
        await triggerContinue(
          "ready_insight",
          hasTriggeredInsightRef,
          readyInsightDetectedAtRef,
          "Insight"
        )
      ) {
        return true;
      }
      if (
        await triggerContinue(
          "ready_gaze",
          hasTriggeredGazeRef,
          readyGazeDetectedAtRef,
          "Gaze"
        )
      ) {
        return true;
      }
      if (
        await triggerContinue(
          "ready_writer",
          hasTriggeredWriterRef,
          readyWriterDetectedAtRef,
          "Writer"
        )
      ) {
        return true;
      }

      return false;
    };

    const poll = async () => {
      if (isCancelled) return;

      try {
        const data = await refetch();
        const current = (data ?? statusData) as AnalysisStatusData | undefined;

        if (current && isAnalysisInProgress(current.status)) {
          await maybeAutoContinue(current);
        }

        if (!isCancelled && isGeneratingStateRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      } catch (err) {
        console.error("[useAIAnalysis] Polling error:", err);
        if (!isCancelled && isGeneratingStateRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      }
    };

    poll();

    return () => {
      isCancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [enabled, isGeneratingState, pollingInterval, refetch, statusData]);

  const trigger = useCallback(
    async (
      userData: any,
      extendedData: any,
      reason: "data_refresh" | "manual" = "data_refresh"
    ) => {
      setIsTriggering(true);
      setFetchedAnalysisId(null);
      setContinueError(null);
      resetStageTriggers();

      try {
        await apiPost<{ status: string; analysisId: string }>(
          "/api/ai/analysis/trigger",
          {
            userData,
            extendedData,
            reason,
          }
        );

        await refetch();
      } catch (error) {
        console.error("[useAIAnalysis] Trigger failed:", error);
        throw error;
      } finally {
        setIsTriggering(false);
      }
    },
    [refetch, resetStageTriggers]
  );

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

  useEffect(() => {
    const currentAnalysisId = statusData?.analysisId;
    if (
      statusData?.status === "done" &&
      currentAnalysisId &&
      currentAnalysisId !== fetchedAnalysisId
    ) {
      fetchDetail(currentAnalysisId);
    }
  }, [
    statusData?.status,
    statusData?.analysisId,
    fetchedAnalysisId,
    fetchDetail,
  ]);

  useEffect(() => {
    if (statusData?.status === "ready_insight") {
      readyGazeDetectedAtRef.current = null;
      readyWriterDetectedAtRef.current = null;
    } else if (statusData?.status === "ready_gaze") {
      readyInsightDetectedAtRef.current = null;
      readyWriterDetectedAtRef.current = null;
    } else if (statusData?.status === "ready_writer") {
      readyInsightDetectedAtRef.current = null;
      readyGazeDetectedAtRef.current = null;
    } else if (!isAnalysisInProgress(statusData?.status ?? "idle")) {
      resetStageTriggers();
    }
  }, [statusData?.status, resetStageTriggers]);

  const result: AnalysisResult | null = detail?.result || null;

  const isGenerating = useMemo(
    () => (statusData ? isAnalysisInProgress(statusData.status) : false),
    [statusData]
  );

  return {
    status: statusData ?? null,
    isLoading,
    error: continueError ?? statusData?.error ?? statusError?.message ?? null,
    isGenerating,
    isTriggering,
    result,
    trigger,
    refetch,
    fetchDetail,
  };
}

export function resolveAnalysisDisplayStage(
  status: AnalysisStatus,
  stage?: AnalysisStage
): AnalysisStage | undefined {
  return getAnalysisStageFromStatus(status, stage);
}
