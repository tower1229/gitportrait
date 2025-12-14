/**
 * useAIBrief Hook
 *
 * Hook for fetching and managing AI Brief data.
 * Handles status polling and streaming for Pro users.
 */

import useSWR from "swr";
import { useCallback, useState } from "react";
import { apiGet, apiPost } from "../lib/api-client";
import type { GitHubUserInput, MultiDimensionScoreInput } from "../../services/ai-brief/pipeline/types";

/**
 * Brief status from API (bilingual)
 */
export interface AIBriefStatus {
  success: boolean;
  status: "generating" | "ready_prompt" | "generating_image" | "uploading" | "done" | "failed";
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

/**
 * useAIBrief - Hook for AI Brief functionality
 *
 * Features:
 * - Fetches current brief status
 * - Auto-polls while generating
 * - Provides trigger function for manual generation
 */
export function useAIBrief(options: UseAIBriefOptions = {}) {
  const { pollingInterval = 2000, enabled = true } = options;
  const [isTriggering, setIsTriggering] = useState(false);

  // Fetch brief status
  const {
    data,
    error,
    isLoading,
    mutate,
  } = useSWR<AIBriefStatus>(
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
        const response = await apiPost<TriggerResponse>("/api/ai/brief/trigger", {
          userData,
          scores,
          reason,
          locale,
        });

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

  return {
    // Data
    status: data?.status ?? null,
    portraitId: data?.portraitId ?? null,
    brief: data?.brief ?? null,
    imageUrl: data?.imageUrl ?? null,
    error: data?.error ?? error?.message ?? null,
    canRegenerate: data?.canRegenerate ?? false,
    nextRegenerateAt: data?.nextRegenerateAt,

    // States
    isLoading,
    isGenerating: data?.status === "generating",
    isReady: data?.status === "ready_prompt" || data?.status === "done",
    isDone: data?.status === "done",
    isFailed: data?.status === "failed",
    isTriggering,

    // Actions
    trigger,
    refresh,
  };
}

