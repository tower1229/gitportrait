/**
 * useAIPortrait Hook
 *
 * Hook for managing AI Portrait state and operations.
 * Handles status fetching, triggering generation, and polling.
 */

import useSWR from "swr";
import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { apiGet, apiPost } from "../lib/api-client";
import type {
  PortraitStatus,
  PortraitStatusResponse,
  PortraitDetailResponse,
} from "@/shared/types/ai/portrait";

const PORTRAIT_ACTIVE_STATUSES: PortraitStatus[] = [
  "ready_prompt",
  "generating_prompt",
  "generating_image",
  "ready_image",
  "uploading",
];

/**
 * Portrait 状态类型（客户端映射）
 */
export interface PortraitStatusData {
  status: PortraitStatus;
  portraitId: string;
  imageUrl?: string;
  tagline?: string;
  error?: string;
  canRegenerate: boolean;
}

/**
 * Portrait 详情类型
 */
export interface PortraitDetail extends PortraitDetailResponse {}

/**
 * Hook 返回类型
 */
export interface UseAIPortraitReturn {
  status: PortraitStatusData | null;
  detail: PortraitDetail | null;
  result: null;
  error: string | null;
  isLoading: boolean;
  isGenerating: boolean;
  isTriggering: boolean;
  trigger: (
    userData: unknown,
    extendedData: unknown,
    reason?: "data_refresh" | "manual",
    locale?: "en" | "zh"
  ) => Promise<void>;
  refetch: () => void;
  fetchDetail: () => Promise<void>;
}

/**
 * useAIPortrait Hook
 */
export function useAIPortrait(
  enabled: boolean = true,
  pollingInterval: number = 5000
): UseAIPortraitReturn {
  const [isTriggering, setIsTriggering] = useState(false);
  const [detail, setDetail] = useState<PortraitDetail | null>(null);
  const [isGeneratingState, setIsGeneratingState] = useState(false);
  const [fetchedPortraitId, setFetchedPortraitId] = useState<string | null>(null);
  const isGeneratingStateRef = useRef(false);

  const {
    data: statusData,
    error: statusError,
    mutate: refetch,
    isLoading,
  } = useSWR<PortraitStatusData>(
    enabled ? "/api/ai/portrait/status" : null,
    async (url: string) => {
      const response = await apiGet<PortraitStatusResponse>(url);
      const status: PortraitStatusData = {
        status: response.status,
        portraitId: response.portraitId,
        imageUrl: response.imageUrl,
        tagline: response.tagline,
        error: response.error,
        canRegenerate: false,
      };
      const isGenerating = PORTRAIT_ACTIVE_STATUSES.includes(response.status);
      setIsGeneratingState(isGenerating);
      isGeneratingStateRef.current = isGenerating;
      return status;
    },
    {
      refreshInterval: 0,
      revalidateOnFocus: true,
    }
  );

  useEffect(() => {
    if (!enabled || !isGeneratingState) {
      return;
    }

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      if (cancelled) {
        return;
      }
      try {
        await refetch();
      } catch (err) {
        console.error("[useAIPortrait] Polling error:", err);
      }
      if (!cancelled && isGeneratingStateRef.current) {
        timeoutId = setTimeout(poll, pollingInterval);
      }
    };

    timeoutId = setTimeout(poll, pollingInterval);

    return () => {
      cancelled = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [enabled, isGeneratingState, pollingInterval, refetch]);

  const trigger = useCallback(
    async (
      userData: unknown,
      extendedData: unknown,
      reason: "data_refresh" | "manual" = "data_refresh",
      locale: "en" | "zh" = "en"
    ) => {
      setIsTriggering(true);

      try {
        await apiPost<{ status: string; portraitId: string }>(
          "/api/ai/portrait/trigger",
          {
            userData,
            extendedData,
            reason,
            locale,
          }
        );

        await refetch();
      } catch (error) {
        console.error("[useAIPortrait] Trigger failed:", error);
        throw error;
      } finally {
        setIsTriggering(false);
      }
    },
    [refetch]
  );

  const fetchDetail = useCallback(async (portraitId?: string) => {
    if (!portraitId) {
      console.error("[useAIPortrait] fetchDetail called without portraitId");
      return;
    }
    try {
      const response = await apiGet<PortraitDetailResponse>(
        `/api/ai/portrait/detail/${portraitId}`
      );
      setDetail(response);
      setFetchedPortraitId(portraitId);
    } catch (error) {
      console.error("[useAIPortrait] Fetch detail failed:", error);
    }
  }, []);

  useEffect(() => {
    const currentPortraitId = statusData?.portraitId;
    if (
      statusData?.status === "done" &&
      currentPortraitId &&
      currentPortraitId !== fetchedPortraitId
    ) {
      fetchDetail(currentPortraitId);
    }
  }, [statusData?.status, statusData?.portraitId, fetchedPortraitId, fetchDetail]);

  const isGenerating = useMemo(
    () =>
      statusData?.status
        ? PORTRAIT_ACTIVE_STATUSES.includes(statusData.status)
        : false,
    [statusData?.status]
  );
  const error = statusError?.message || statusData?.error || null;

  return {
    status: statusData || null,
    detail,
    result: null,
    error,
    isLoading,
    isGenerating,
    isTriggering,
    trigger,
    refetch,
    fetchDetail,
  };
}

export default useAIPortrait;
