/**
 * usePortrait Hook (PRD-06, PRD-08)
 *
 * Hook for managing AI Portrait Draw functionality:
 * - Image generation with status polling
 * - History management with extended fields (PRD-08)
 * - Pin/unpin portraits
 * - Delete portraits (PRD-08)
 * - Fetch portrait details (PRD-08)
 * - Quota tracking
 */

import useSWR from "swr";
import { useCallback, useState, useEffect } from "react";
import { apiGet, apiPost, apiDelete } from "../lib/api-client";

// =================================================================
// Types
// =================================================================

/**
 * Portrait status (raw from DB)
 */
export type PortraitStatus =
  | "ready_prompt"       // Legacy: kept for backward compatibility
  | "generating_prompt"  // New: LLM generating image prompt
  | "generating_image"
  | "uploading"
  | "done"
  | "failed"
  | string; // Allow extended status values

/**
 * Analysis status for PRD-08 dual-progress display
 */
export type AnalysisStatus = "generating" | "done" | "failed" | "unknown";

/**
 * Analysis stage (ProTrait pipeline stages)
 */
export type AnalysisStage = "analyzer" | "deepAnalysis" | "writer" | "critic";

/**
 * Image status for PRD-08 dual-progress display
 */
export type ImageStatus = "not_generated" | "generating" | "done" | "failed";

/**
 * Portrait history item (PRD-08 extended)
 */
export interface PortraitHistoryItem {
  portraitId: string;
  tagline: string;
  taglineZh?: string;
  imageUrl?: string;
  pinned: boolean;
  status: PortraitStatus;
  createdAt: string;
  // PRD-08 新增字段
  pipelineVersion?: string;
  promptVersion: string;
  hasAnalysis: boolean;
  hasImage: boolean;
  analysisStatus: AnalysisStatus;
  analysisStage?: AnalysisStage;
  imageStatus: ImageStatus;
}

/**
 * Portrait detail item (PRD-08)
 */
export interface PortraitDetailItem {
  portraitId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  promptVersion?: string;
  imageUrl?: string;
  imagePrompt?: string;
  error?: string;
  result?: {
    finalText: string;
    analyzerOutput?: unknown;
    insightText?: string;
    portraitText?: string;
    writerText?: string;
    pipelineVersion?: string;
    processingTime?: number;
    locale?: string;
  };
  hasAnalysis: boolean;
  hasImage: boolean;
  analysisStatus: AnalysisStatus;
  analysisStage?: AnalysisStage;
  imageStatus: ImageStatus;
}

/**
 * Quota information
 */
export interface QuotaInfo {
  canGenerate: boolean;
  quotaType: "lifetime" | "monthly" | "none";
  lifetimeRemaining: number;
  monthlyRemaining: number;
  isPro: boolean;
  monthlyResetAt?: number;
  displayText: string;
  isExhausted: boolean;
  showUpgrade: boolean;
  nextAvailableAt?: number;
}

/**
 * Generation result
 */
export interface GenerationResult {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  remainingQuota: number;
}

/**
 * History data (unwrapped by apiGet)
 */
interface HistoryData {
  items: PortraitHistoryItem[];
  nextCursor?: string;
}

/**
 * Portrait status data (unwrapped by apiGet)
 */
interface PortraitStatusData {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  tagline?: string;
  taglineZh?: string;
  error?: string;
  remainingQuota?: number;
}

/**
 * Pin response data
 */
interface PinResponse {
  portraitId: string;
  pinned: boolean;
}

// =================================================================
// Hook Options
// =================================================================

interface UsePortraitOptions {
  /** Auto-fetch quota on mount (default: true) */
  fetchQuota?: boolean;
  /** Auto-fetch history on mount (default: false) */
  fetchHistory?: boolean;
  /** Auto-fetch pinned portrait on mount (default: false) */
  fetchPinned?: boolean;
  /** Polling interval while generating (ms, default: 2000) */
  pollingInterval?: number;
}

// =================================================================
// Hook Implementation
// =================================================================

/**
 * usePortrait - Hook for AI Portrait Draw functionality
 *
 * Features:
 * - Generate images with automatic status polling
 * - Fetch and paginate history
 * - Pin/unpin portraits
 * - Track quota usage
 *
 * @example
 * ```tsx
 * const {
 *   quota,
 *   isGenerating,
 *   currentPortrait,
 *   generateImage,
 *   pinPortrait,
 * } = usePortrait();
 *
 * // Generate image from current brief
 * await generateImage({ source: "brief" });
 *
 * // Pin a portrait
 * await pinPortrait(portraitId, true);
 * ```
 */
export function usePortrait(options: UsePortraitOptions = {}) {
  const {
    fetchQuota = true,
    fetchHistory = false,
    fetchPinned = false,
    pollingInterval = 2000,
  } = options;

  // Local state for generation
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentPortraitId, setCurrentPortraitId] = useState<string | null>(
    null
  );
  const [currentStatus, setCurrentStatus] = useState<PortraitStatus | null>(
    null
  );
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);

  // Fetch quota - apiGet unwraps response, so data is QuotaInfo directly
  const {
    data: quotaData,
    error: quotaError,
    isLoading: quotaLoading,
    mutate: mutateQuota,
  } = useSWR<QuotaInfo>(
    fetchQuota ? "/api/ai/portrait/quota" : null,
    (url) => apiGet<QuotaInfo>(url),
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  // Fetch history - apiGet unwraps response, so data is HistoryData directly
  const {
    data: historyData,
    error: historyError,
    isLoading: historyLoading,
    mutate: mutateHistory,
  } = useSWR<HistoryData>(
    fetchHistory ? "/api/ai/portrait/history" : null,
    (url) => apiGet<HistoryData>(url),
    {
      revalidateOnFocus: false,
    }
  );

  // Fetch pinned portrait - apiGet unwraps response, so data is PortraitHistoryItem | null directly
  const {
    data: pinnedData,
    error: pinnedError,
    isLoading: pinnedLoading,
    mutate: mutatePinned,
  } = useSWR<PortraitHistoryItem | null>(
    fetchPinned ? "/api/ai/portrait/pinned" : null,
    (url) => apiGet<PortraitHistoryItem | null>(url),
    {
      revalidateOnFocus: false,
    }
  );

  // Poll for status while generating
  useEffect(() => {
    if (!isGenerating || !currentPortraitId) {
      return;
    }

    const pollStatus = async () => {
      try {
        // apiGet unwraps response, so we get PortraitStatusData directly
        const statusData = await apiGet<PortraitStatusData>(
          `/api/ai/portrait/status/${currentPortraitId}`
        );

        const { status, imageUrl, error } = statusData;
        setCurrentStatus(status);

        if (status === "done" && imageUrl) {
          setCurrentImageUrl(imageUrl);
          setIsGenerating(false);
          // Refresh quota and history
          mutateQuota();
          mutateHistory();
        } else if (status === "failed") {
          setGenerationError(error || "Generation failed");
          setIsGenerating(false);
        }
      } catch (err) {
        console.error("[usePortrait] Polling error:", err);
      }
    };

    const intervalId = setInterval(pollStatus, pollingInterval);
    return () => clearInterval(intervalId);
  }, [
    isGenerating,
    currentPortraitId,
    pollingInterval,
    mutateQuota,
    mutateHistory,
  ]);

  /**
   * Generate an image
   */
  const generateImage = useCallback(
    async (request: {
      source: "brief" | "portraitId";
      portraitId?: string;
    }): Promise<GenerationResult | null> => {
      setIsGenerating(true);
      setGenerationError(null);
      setCurrentImageUrl(null);

      try {
        // apiPost unwraps response, so we get GenerationResult directly
        const result = await apiPost<GenerationResult>(
          "/api/ai/portrait/generate-image",
          request
        );

        setCurrentPortraitId(result.portraitId);
        setCurrentStatus(result.status);

        if (result.status === "done" && result.imageUrl) {
          setCurrentImageUrl(result.imageUrl);
          setIsGenerating(false);
          mutateQuota();
          mutateHistory();
        }

        return result;
      } catch (err) {
        console.error("[usePortrait] Generate error:", err);
        setGenerationError(
          err instanceof Error ? err.message : "Failed to generate image"
        );
        setCurrentStatus("failed");
        setIsGenerating(false);
        return null;
      }
    },
    [mutateQuota, mutateHistory]
  );

  /**
   * Pin or unpin a portrait
   */
  const pinPortrait = useCallback(
    async (portraitId: string, pinned: boolean): Promise<boolean> => {
      try {
        await apiPost<PinResponse>("/api/ai/portrait/pin", {
          portraitId,
          pinned,
        });
        // Refresh both history and pinned data
        mutateHistory();
        mutatePinned();
        return true;
      } catch (err) {
        console.error("[usePortrait] Pin error:", err);
        return false;
      }
    },
    [mutateHistory, mutatePinned]
  );

  /**
   * Refresh quota
   */
  const refreshQuota = useCallback(() => {
    return mutateQuota();
  }, [mutateQuota]);

  /**
   * Refresh history
   */
  const refreshHistory = useCallback(() => {
    return mutateHistory();
  }, [mutateHistory]);

  /**
   * Refresh pinned portrait
   */
  const refreshPinned = useCallback(() => {
    return mutatePinned();
  }, [mutatePinned]);

  /**
   * Reset generation state (for retry)
   */
  const resetGeneration = useCallback(() => {
    setIsGenerating(false);
    setCurrentPortraitId(null);
    setCurrentStatus(null);
    setCurrentImageUrl(null);
    setGenerationError(null);
  }, []);

  /**
   * Delete a portrait (PRD-08)
   */
  const deletePortrait = useCallback(
    async (portraitId: string): Promise<boolean> => {
      try {
        await apiDelete(`/api/ai/portrait/${portraitId}`);
        // Refresh history and pinned data
        mutateHistory();
        mutatePinned();
        return true;
      } catch (err) {
        console.error("[usePortrait] Delete error:", err);
        return false;
      }
    },
    [mutateHistory, mutatePinned]
  );

  /**
   * Fetch portrait detail (PRD-08)
   */
  const fetchDetail = useCallback(
    async (portraitId: string): Promise<PortraitDetailItem | null> => {
      try {
        return await apiGet<PortraitDetailItem>(
          `/api/ai/portrait/detail/${portraitId}`
        );
      } catch (err) {
        console.error("[usePortrait] Fetch detail error:", err);
        return null;
      }
    },
    []
  );

  return {
    // Quota - apiGet already unwraps the response, so quotaData is QuotaInfo directly
    quota: quotaData ?? null,
    quotaLoading,
    quotaError: quotaError?.message ?? null,

    // History - apiGet already unwraps, so historyData is { items, nextCursor } directly
    history: historyData?.items ?? [],
    historyNextCursor: historyData?.nextCursor,
    historyLoading,
    historyError: historyError?.message ?? null,

    // Pinned portrait - apiGet already unwraps, so pinnedData is PortraitHistoryItem | null directly
    pinnedPortrait: pinnedData ?? null,
    pinnedLoading,
    pinnedError: pinnedError?.message ?? null,

    // Generation state
    isGenerating,
    currentPortraitId,
    currentStatus,
    currentImageUrl,
    generationError,

    // Derived states - quotaData is QuotaInfo directly
    canGenerate: quotaData?.canGenerate ?? false,
    isExhausted: quotaData?.isExhausted ?? false,
    showUpgrade: quotaData?.showUpgrade ?? false,

    // Actions
    generateImage,
    pinPortrait,
    refreshQuota,
    refreshHistory,
    refreshPinned,
    resetGeneration,
    // PRD-08 新增
    deletePortrait,
    fetchDetail,
  };
}
