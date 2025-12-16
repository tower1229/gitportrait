/**
 * useAIBrief Hook
 *
 * Hook for fetching and managing AI Brief data.
 * Handles status polling and streaming for Pro users.
 */

import useSWR from "swr";
import { useCallback, useState, useEffect, useRef } from "react";
import { apiGet, apiPost } from "../lib/api-client";
import type {
  GitHubUserInput,
  MultiDimensionScoreInput,
} from "../../services/ai-brief/pipeline/types";

/**
 * Brief status from API (bilingual)
 */
export interface AIBriefStatus {
  success: boolean;
  status:
    | "generating"
    | "ready_prompt"
    | "generating_image"
    | "uploading"
    | "done"
    | "failed"
    | null;
  /** Portrait ID for the current brief */
  portraitId?: string;
  brief?: {
    tagline: string;
    taglineZh?: string;
    why?: string;
    whyZh?: string;
    imagePrompt: string;
    promptVersion: string;
    locale: string;
  };
  /** Image URL when status is "done" */
  imageUrl?: string;
  error?: string;
  canRegenerate: boolean;
  nextRegenerateAt?: number;
}

/**
 * Trigger response
 */
interface TriggerResponse {
  success: boolean;
  status: string;
  briefId: string;
}

/**
 * Hook options
 */
interface UseAIBriefOptions {
  /** Auto-refresh interval while generating (ms) */
  pollingInterval?: number;
  /** Whether to auto-fetch on mount */
  enabled?: boolean;
}

/** Maximum polling duration before showing timeout error (10 minutes) */
const MAX_POLLING_DURATION_MS = 10 * 60 * 1000;

/**
 * useAIBrief - Hook for AI Brief functionality
 *
 * Features:
 * - Fetches current brief status
 * - Auto-polls while generating (with timeout protection)
 * - Provides trigger function for manual generation
 */
export function useAIBrief(options: UseAIBriefOptions = {}) {
  const { pollingInterval = 2000, enabled = true } = options;
  const [isTriggering, setIsTriggering] = useState(false);
  const [pollingTimeoutError, setPollingTimeoutError] = useState<string | null>(
    null
  );

  // Use ref to track polling start time (doesn't trigger re-renders)
  const pollingStartTimeRef = useRef<number | null>(null);
  const timeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch brief status
  const { data, error, isLoading, mutate } = useSWR<AIBriefStatus>(
    enabled ? "/api/ai/brief/status" : null,
    (url) => apiGet<AIBriefStatus>(url),
    {
      refreshInterval: (latestData) => {
        // Poll while generating
        if (latestData?.status === "generating") {
          return pollingInterval;
        }
        return 0;
      },
      revalidateOnFocus: false,
    }
  );

  // Monitor polling duration and set timeout error
  useEffect(() => {
    // Clear any existing timeout timer
    if (timeoutTimerRef.current !== null) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }

    if (data?.status === "generating") {
      // Initialize polling start time if not set
      if (pollingStartTimeRef.current === null) {
        pollingStartTimeRef.current = Date.now();
        setPollingTimeoutError(null);
      }

      // Calculate remaining time until timeout
      const elapsed = Date.now() - pollingStartTimeRef.current;
      const remainingTime = MAX_POLLING_DURATION_MS - elapsed;

      if (remainingTime <= 0) {
        // Already timed out
        setPollingTimeoutError(
          "AI Brief generation is taking longer than expected. Please try refreshing the page or contact support if the issue persists."
        );
      } else {
        // Set timeout to detect stuck polling
        timeoutTimerRef.current = setTimeout(() => {
          setPollingTimeoutError(
            "AI Brief generation is taking longer than expected. Please try refreshing the page or contact support if the issue persists."
          );
        }, remainingTime);
      }
    } else {
      // Reset polling state when not generating
      pollingStartTimeRef.current = null;
      setPollingTimeoutError(null);
    }

    // Cleanup on unmount
    return () => {
      if (timeoutTimerRef.current !== null) {
        clearTimeout(timeoutTimerRef.current);
        timeoutTimerRef.current = null;
      }
    };
  }, [data?.status]);

  /**
   * Trigger brief generation
   */
  const trigger = useCallback(
    async (
      userData: GitHubUserInput,
      scores: MultiDimensionScoreInput,
      reason: "data_refresh" | "manual" = "manual",
      locale: "en" | "zh" = "en"
    ): Promise<TriggerResponse> => {
      setIsTriggering(true);

      try {
        const response = await apiPost<TriggerResponse>(
          "/api/ai/brief/trigger",
          {
            userData,
            scores,
            reason,
            locale,
          }
        );

        // Refresh status
        await mutate();

        return response;
      } finally {
        setIsTriggering(false);
      }
    },
    [mutate]
  );

  /**
   * Manually refresh status
   */
  const refresh = useCallback(() => {
    return mutate();
  }, [mutate]);

  // Combine API error with polling timeout error
  const combinedError =
    pollingTimeoutError || data?.error || error?.message || null;

  // Derive effective status considering polling timeout
  // When polling times out, treat as "failed" for UI purposes
  const effectiveStatus = pollingTimeoutError ? "failed" : data?.status ?? null;

  return {
    // Data
    status: effectiveStatus,
    portraitId: data?.portraitId ?? null,
    brief: data?.brief ?? null,
    imageUrl: data?.imageUrl ?? null,
    error: combinedError,
    canRegenerate: data?.canRegenerate ?? false,
    nextRegenerateAt: data?.nextRegenerateAt,

    // States
    isLoading,
    isGenerating: data?.status === "generating" && !pollingTimeoutError,
    isReady: data?.status === "ready_prompt" || data?.status === "done",
    isDone: data?.status === "done",
    isFailed: effectiveStatus === "failed",
    isTriggering,

    // Actions
    trigger,
    refresh,
  };
}
