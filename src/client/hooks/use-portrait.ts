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
import { useCallback, useState, useEffect, useRef, useMemo } from "react";
import { apiGet, apiPost, apiDelete } from "../lib/api-client";
import { usePortraitManagerStore } from "../stores/portrait-manager-store";

// =================================================================
// Types
// =================================================================

/**
 * Portrait status (raw from DB)
 */
export type PortraitStatus =
  | "not_generated"
  | "ready_prompt" // Prompt 生成完成，等待触发图片生成
  | "generating_prompt" // LLM generating image prompt
  | "generating_image"
  | "ready_image" // 图片生成完成，等待触发上传
  | "uploading"
  | "done"
  | "failed"
  | string; // Allow extended status values

/**
 * Analysis status for PRD-08 dual-progress display
 */
export type AnalysisStatus = "generating" | "done" | "failed" | "unknown";

/**
 * Analysis stage (Portrait pipeline stages)
 */
export type AnalysisStage = "analyzer" | "deepAnalysis" | "writer";

/**
 * Portrait history item (PRD-08 extended)
 */
export interface PortraitHistoryItem {
  portraitId: string;
  tagline: string;
  imageUrl?: string;
  status: PortraitStatus;
  createdAt: string;
  // PRD-08 新增字段
  pipelineVersion?: string;
  hasAnalysis: boolean;
  hasImage: boolean;
  analysisStatus: AnalysisStatus;
  analysisStage?: AnalysisStage;
  pinned?: boolean;
}

/**
 * Portrait detail item (PRD-08)
 */
export interface PortraitDetailItem {
  portraitId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  imageUrl?: string;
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
}

/**
 * Quota information
 */
export interface QuotaInfo {
  canGenerate: boolean;
  quotaType: "monthly" | "none";
  /** @deprecated Always 0 — Pro uses monthly quota only */
  lifetimeRemaining: number;
  monthlyRemaining: number;
  isPro: boolean;
  monthlyResetAt?: number;
  displayText: string;
  isExhausted: boolean;
  showUpgrade: boolean;
  nextAvailableAt?: number;
  imageGenerationAvailable?: boolean;
}

/**
 * Generation result
 */
export interface GenerationResult {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  remainingQuota: number;
  /** 执行的操作类型 */
  actionTaken: "new" | "resumed" | "already_done" | "in_progress";
  /** 续传从哪个阶段继续 */
  resumedFrom?: "prompt" | "image" | "upload";
  /** 是否消耗了配额 */
  quotaConsumed: boolean;
}

/**
 * History data (unwrapped by apiGet)
 */
interface HistoryData {
  items: PortraitHistoryItem[];
  nextCursor?: string;
}

/**
 * 阶段超时信息
 */
export interface StageTimeoutInfo {
  /** 阶段开始时间戳（毫秒） */
  startedAt: number;
  /** 已耗时（毫秒） */
  elapsed: number;
  /** 超时阈值（毫秒，默认 30000） */
  timeoutThreshold: number;
  /** 是否已超时 */
  isTimeout: boolean;
}

/**
 * Portrait status data (unwrapped by apiGet)
 */
interface PortraitStatusData {
  portraitId: string;
  status: PortraitStatus;
  imageUrl?: string;
  tagline?: string;
  error?: string;
  remainingQuota?: number;
  /** 任务开始时间（毫秒时间戳，用于超时检测）- 向后兼容 */
  startedAt?: number;
  /** 已耗时（毫秒，用于超时检测）- 向后兼容 */
  elapsed?: number;
  /** 超时阈值（毫秒，30秒）- 向后兼容 */
  timeoutThreshold?: number;
  /** 是否已超时（后端检测）- 向后兼容 */
  isTimeout?: boolean;
  /** 各阶段开始时间 */
  promptGenerationStartedAt?: number;
  imageGenerationStartedAt?: number;
  uploadStartedAt?: number;
  /** 失败阶段标识（仅 failed 状态时返回） */
  failedStage?: "prompt" | "image" | "upload";
  /** 结构化超时信息 */
  promptTimeout?: StageTimeoutInfo;
  imageTimeout?: StageTimeoutInfo;
  uploadTimeout?: StageTimeoutInfo;
}

// =================================================================
// Hook Options
// =================================================================

interface UsePortraitOptions {
  /** Auto-fetch quota on mount (default: true) */
  fetchQuota?: boolean;
  /** Auto-fetch history on mount (default: false) */
  fetchHistory?: boolean;
  /** Polling interval while generating (ms, default: 5000) */
  pollingInterval?: number;
  /** Whether to enable fetching (default: true, set to false if not authenticated) */
  enabled?: boolean;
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
 * } = usePortrait();
 *
 * // Generate image from current brief
 * await generateImage({ source: "brief" });
 *
 * ```
 */
export function usePortrait(options: UsePortraitOptions = {}) {
  const {
    fetchQuota = true,
    fetchHistory = false,
    pollingInterval = 5000, // 5 seconds, same as AI Analysis
    enabled = true, // Default to true, but should be set to false if not authenticated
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
  // Track if we've already triggered stage 2 (image generation) for ready_prompt status
  const [hasTriggeredStage2, setHasTriggeredStage2] = useState(false);
  // Track if we've already triggered stage 3 (upload) for ready_image status
  const [hasTriggeredStage3, setHasTriggeredStage3] = useState(false);
  // Track when ready_prompt status was first detected (for timeout detection)
  const [readyPromptDetectedAt, setReadyPromptDetectedAt] = useState<
    number | null
  >(null);
  // Track when ready_image status was first detected (for timeout detection)
  const [readyImageDetectedAt, setReadyImageDetectedAt] = useState<
    number | null
  >(null);
  // Ref to store generateImage function to avoid circular dependency in useEffect
  const generateImageRef = useRef<
    | ((request: {
        source: "brief" | "portraitId";
        portraitId?: string;
      }) => Promise<GenerationResult | null>)
    | null
  >(null);

  // Fetch quota - apiGet unwraps response, so data is QuotaInfo directly
  const {
    data: quotaData,
    error: quotaError,
    isLoading: quotaLoading,
    mutate: mutateQuota,
  } = useSWR<QuotaInfo>(
    enabled && fetchQuota ? "/api/ai/portrait/quota" : null,
    (url) => apiGet<QuotaInfo>(url),
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  // Get filters from store to include in API request
  const { statusFilter, timeRangeFilter } = usePortraitManagerStore();

  // Fetch history - apiGet unwraps response, so data is HistoryData directly
  // Build URL with filter parameters
  const historyKey = useMemo(() => {
    if (!enabled || !fetchHistory) return null;
    const params = new URLSearchParams();
    if (statusFilter !== "all") {
      params.set("status", statusFilter);
    }
    if (timeRangeFilter !== "all") {
      params.set("timeRange", timeRangeFilter);
    }
    return `/api/ai/portrait/history${
      params.toString() ? `?${params.toString()}` : ""
    }`;
  }, [enabled, fetchHistory, statusFilter, timeRangeFilter]);

  // Debug: Log key changes
  useEffect(() => {
    console.log("[usePortrait] History key changed:", historyKey, {
      enabled,
      fetchHistory,
      statusFilter,
      timeRangeFilter,
    });
  }, [historyKey, enabled, fetchHistory, statusFilter, timeRangeFilter]);

  const {
    data: historyData,
    error: historyError,
    isLoading: historyLoading,
    mutate: mutateHistory,
  } = useSWR<HistoryData>(
    historyKey,
    async (url) => {
      console.log("[usePortrait] Fetching history from:", url);
      try {
        const data = await apiGet<HistoryData>(url);
        console.log("[usePortrait] History data fetched:", data);
        console.log(
          "[usePortrait] History data type:",
          typeof data,
          Array.isArray(data),
          data?.items?.length
        );
        // Ensure data has items array
        if (data && typeof data === "object" && "items" in data) {
          return data as HistoryData;
        } else {
          console.error("[usePortrait] Invalid history data format:", data);
          return { items: [], nextCursor: undefined };
        }
      } catch (error) {
        console.error("[usePortrait] History fetch error:", error);
        throw error;
      }
    },
    {
      revalidateOnFocus: false,
      onError: (error) => {
        console.error("[usePortrait] History fetch error (onError):", error);
      },
      onSuccess: (data) => {
        console.log("[usePortrait] History fetch success:", data);
      },
    }
  );

  // Fetch latest portrait status on mount (to restore state after page refresh)
  useEffect(() => {
    if (!fetchQuota) return; // Only fetch if authenticated

    const fetchLatestStatus = async () => {
      try {
        // Use /api/ai/portrait/status (without ID) to get latest portrait
        const statusData = await apiGet<PortraitStatusData>(
          "/api/ai/portrait/status"
        );

        if (statusData.portraitId) {
          setCurrentPortraitId(statusData.portraitId);
          setCurrentStatus(statusData.status);

          // Check timeout for generating_image status
          if (
            statusData.status === "generating_image" &&
            statusData.isTimeout === true
          ) {
            // Timeout detected, show error
            setGenerationError("生图超时，请重试");
            setCurrentImageUrl(null);
            setIsGenerating(false);
          } else if (statusData.status === "done" && statusData.imageUrl) {
            // Portrait is done, show the image
            setCurrentImageUrl(statusData.imageUrl);
            setIsGenerating(false);
            setGenerationError(null);
          } else if (
            statusData.status === "generating_prompt" ||
            statusData.status === "ready_prompt" ||
            statusData.status === "generating_image" ||
            statusData.status === "uploading"
          ) {
            // Still generating, start polling
            setCurrentImageUrl(null);
            setIsGenerating(true);
            setGenerationError(null);
          } else if (statusData.status === "failed") {
            setGenerationError(statusData.error || "Generation failed");
            setCurrentImageUrl(null);
            setIsGenerating(false);
          } else {
            // Other status (e.g., "not_generated")
            setCurrentImageUrl(null);
            setIsGenerating(false);
            setGenerationError(null);
          }
        } else {
          // No portrait exists
          setCurrentPortraitId(null);
          setCurrentStatus(null);
          setCurrentImageUrl(null);
          setIsGenerating(false);
          setGenerationError(null);
        }
      } catch (err) {
        // Silently fail - no portrait exists yet
        console.debug("[usePortrait] No latest portrait found:", err);
        setCurrentPortraitId(null);
        setCurrentStatus(null);
        setCurrentImageUrl(null);
        setIsGenerating(false);
        setGenerationError(null);
      }
    };

    fetchLatestStatus();
  }, [fetchQuota]);

  // Poll for status while generating
  // Use refs to track hasTriggeredStage2, hasTriggeredStage3, readyPromptDetectedAt, and readyImageDetectedAt to avoid triggering useEffect
  const hasTriggeredStage2Ref = useRef(false);
  const hasTriggeredStage3Ref = useRef(false);
  const readyPromptDetectedAtRef = useRef<number | null>(null);
  const readyImageDetectedAtRef = useRef<number | null>(null);
  // Track if polling has been started for the current portraitId to avoid duplicate starts
  const pollingStartedRef = useRef<string | null>(null);
  // Use ref to store currentPortraitId to avoid closure issues in polling function
  const currentPortraitIdRef = useRef<string | null>(null);

  // Sync refs with state
  useEffect(() => {
    hasTriggeredStage2Ref.current = hasTriggeredStage2;
  }, [hasTriggeredStage2]);

  useEffect(() => {
    hasTriggeredStage3Ref.current = hasTriggeredStage3;
  }, [hasTriggeredStage3]);

  useEffect(() => {
    readyPromptDetectedAtRef.current = readyPromptDetectedAt;
  }, [readyPromptDetectedAt]);

  useEffect(() => {
    readyImageDetectedAtRef.current = readyImageDetectedAt;
  }, [readyImageDetectedAt]);

  // Sync currentPortraitId to ref
  useEffect(() => {
    currentPortraitIdRef.current = currentPortraitId;
  }, [currentPortraitId]);

  // Reset polling started flag when portraitId changes or generation stops
  useEffect(() => {
    if (!isGenerating || !currentPortraitId) {
      pollingStartedRef.current = null;
      return;
    }
    // If portraitId changed, reset the flag to allow polling to restart
    if (pollingStartedRef.current !== currentPortraitId) {
      pollingStartedRef.current = null;
      console.log(
        `[usePortrait] PortraitId changed from ${pollingStartedRef.current} to ${currentPortraitId}, resetting polling flag`
      );
    }
  }, [isGenerating, currentPortraitId]);

  useEffect(() => {
    if (!isGenerating || !currentPortraitId) {
      return;
    }

    // Prevent duplicate polling starts for the same portraitId
    if (pollingStartedRef.current === currentPortraitId) {
      console.log(
        `[usePortrait] Polling already started for portrait: ${currentPortraitId}, skipping`
      );
      return;
    }

    // Mark polling as started for this portraitId
    pollingStartedRef.current = currentPortraitId;
    console.log(
      `[usePortrait] Starting polling for portrait: ${currentPortraitId}, isGenerating: ${isGenerating}`
    );

    let isCancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const pollStatus = async () => {
      if (isCancelled) return;

      // Use ref to get the latest currentPortraitId to avoid closure issues
      const portraitIdToPoll = currentPortraitIdRef.current;
      if (!portraitIdToPoll) {
        console.warn("[usePortrait] No portraitId to poll, cancelling");
        return;
      }

      try {
        // apiGet unwraps response, so we get PortraitStatusData directly
        const statusData = await apiGet<PortraitStatusData>(
          `/api/ai/portrait/status/${portraitIdToPoll}`
        );

        if (isCancelled) return;

        const {
          status,
          imageUrl,
          error,
          promptTimeout,
          imageTimeout,
          uploadTimeout,
          // Backward compatibility fields
          isTimeout,
          startedAt,
          elapsed,
          timeoutThreshold,
        } = statusData;
        setCurrentStatus(status);

        // Check timeout for all stages using structured timeout information
        // Priority: Use structured timeout info if available, fallback to backward compatibility fields
        if (status === "generating_prompt" && promptTimeout?.isTimeout) {
          console.error(
            `[usePortrait] Prompt generation timeout detected: ${promptTimeout.elapsed}ms (threshold: ${promptTimeout.timeoutThreshold}ms)`
          );
          setGenerationError("Prompt 生成超时，请重试");
          setIsGenerating(false);
          return;
        }

        if (status === "generating_image" && imageTimeout?.isTimeout) {
          console.error(
            `[usePortrait] Image generation timeout detected: ${imageTimeout.elapsed}ms (threshold: ${imageTimeout.timeoutThreshold}ms)`
          );
          setGenerationError("生图超时，请重试");
          setIsGenerating(false);
          return;
        }

        if (status === "uploading" && uploadTimeout?.isTimeout) {
          console.error(
            `[usePortrait] Upload timeout detected: ${uploadTimeout.elapsed}ms (threshold: ${uploadTimeout.timeoutThreshold}ms)`
          );
          setGenerationError("上传超时，请重试");
          setIsGenerating(false);
          return;
        }

        // Fallback: Backward compatibility for old API response format
        if (status === "generating_image" && isTimeout === true) {
          console.error(
            `[usePortrait] Backend timeout detected (legacy): ${elapsed}ms (threshold: ${timeoutThreshold}ms)`
          );
          setGenerationError("生图超时，请重试");
          setIsGenerating(false);
          return;
        }

        // Check if status indicates generation is in progress
        const isGeneratingStatus =
          status === "generating_prompt" ||
          status === "generating_image" ||
          status === "uploading" ||
          status === "ready_prompt" || // Stage 1 complete, waiting for stage 2
          status === "ready_image"; // Stage 2 complete, waiting for stage 3

        // Handle ready_prompt status: automatically trigger stage 2 (image generation)
        if (status === "ready_prompt") {
          // Track when we first detected ready_prompt status (use ref to avoid triggering useEffect)
          if (readyPromptDetectedAtRef.current === null) {
            const now = Date.now();
            setReadyPromptDetectedAt(now);
            readyPromptDetectedAtRef.current = now;
          }

          // Check for timeout (30 seconds) - if ready_prompt persists too long, something went wrong
          const readyPromptTimeout = 30000; // 30 seconds
          if (
            readyPromptDetectedAtRef.current !== null &&
            Date.now() - readyPromptDetectedAtRef.current > readyPromptTimeout
          ) {
            console.error(
              `[usePortrait] ready_prompt status persisted for more than ${readyPromptTimeout}ms, resetting state`
            );
            setGenerationError(
              "Image generation failed to start. Please try again."
            );
            setIsGenerating(false);
            setHasTriggeredStage2(false);
            setReadyPromptDetectedAt(null);
            readyPromptDetectedAtRef.current = null;
            return;
          }

          // Trigger stage 2 if not already triggered (use ref to avoid triggering useEffect)
          if (!hasTriggeredStage2Ref.current && generateImageRef.current) {
            // Stage 1 (prompt generation) complete, automatically trigger stage 2 (image generation)
            console.log(
              `[usePortrait] Prompt ready, automatically triggering image generation for portrait: ${portraitIdToPoll}`
            );
            setHasTriggeredStage2(true);
            hasTriggeredStage2Ref.current = true;
            // Trigger stage 2: generate image using existing prompt
            try {
              await generateImageRef.current({
                source: "portraitId",
                portraitId: portraitIdToPoll,
              });
            } catch (err) {
              console.error(
                "[usePortrait] Failed to trigger stage 2 (image generation):",
                err
              );
              // Check if it's a 429 error (concurrent generation) - reset to allow retry
              const errorMessage =
                err instanceof Error
                  ? err.message
                  : "Failed to start image generation";
              if (
                errorMessage.includes("concurrent") ||
                errorMessage.includes("429")
              ) {
                // Lock conflict - reset hasTriggeredStage2 to allow retry after a delay
                console.log(
                  "[usePortrait] Lock conflict detected, will retry on next poll"
                );
                setHasTriggeredStage2(false);
                hasTriggeredStage2Ref.current = false;
                setReadyPromptDetectedAt(null);
                readyPromptDetectedAtRef.current = null; // Reset timeout timer
              } else {
                // Other error - stop generation
                setGenerationError(errorMessage);
                setIsGenerating(false);
                setHasTriggeredStage2(false);
                hasTriggeredStage2Ref.current = false;
                setReadyPromptDetectedAt(null);
                readyPromptDetectedAtRef.current = null;
              }
            }
            // Continue polling - status will change to generating_image
            // Schedule next poll after interval (wait after request completes)
            if (!isCancelled && isGeneratingStatus) {
              timeoutId = setTimeout(pollStatus, pollingInterval);
            }
            return;
          }
          // If already triggered but still in ready_prompt, continue polling
          // (might be waiting for lock to be released or status to update)
          // Schedule next poll after interval (wait after request completes)
          if (!isCancelled && isGeneratingStatus) {
            timeoutId = setTimeout(pollStatus, pollingInterval);
          }
          return;
        } else {
          // Status changed from ready_prompt, reset tracking
          if (readyPromptDetectedAtRef.current !== null) {
            setReadyPromptDetectedAt(null);
            readyPromptDetectedAtRef.current = null;
          }
        }

        // Handle ready_image status: automatically trigger stage 3 (upload)
        if (status === "ready_image") {
          // Track when we first detected ready_image status (use ref to avoid triggering useEffect)
          if (readyImageDetectedAtRef.current === null) {
            const now = Date.now();
            setReadyImageDetectedAt(now);
            readyImageDetectedAtRef.current = now;
          }

          // Check for timeout (30 seconds) - if ready_image persists too long, something went wrong
          const readyImageTimeout = 30000; // 30 seconds
          if (
            readyImageDetectedAtRef.current !== null &&
            Date.now() - readyImageDetectedAtRef.current > readyImageTimeout
          ) {
            console.error(
              `[usePortrait] ready_image status persisted for more than ${readyImageTimeout}ms, resetting state`
            );
            setGenerationError(
              "Image upload failed to start. Please try again."
            );
            setIsGenerating(false);
            setHasTriggeredStage3(false);
            setReadyImageDetectedAt(null);
            readyImageDetectedAtRef.current = null;
            return;
          }

          // Trigger stage 3 if not already triggered (use ref to avoid triggering useEffect)
          if (!hasTriggeredStage3Ref.current && generateImageRef.current) {
            // Stage 2 (image generation) complete, automatically trigger stage 3 (upload)
            console.log(
              `[usePortrait] Image ready, automatically triggering upload for portrait: ${portraitIdToPoll}`
            );
            setHasTriggeredStage3(true);
            hasTriggeredStage3Ref.current = true;
            // Trigger stage 3: upload image to final R2 location
            try {
              await generateImageRef.current({
                source: "portraitId",
                portraitId: portraitIdToPoll,
              });
            } catch (err) {
              console.error(
                "[usePortrait] Failed to trigger stage 3 (upload):",
                err
              );
              // Check if it's a 429 error (concurrent generation) - reset to allow retry
              const errorMessage =
                err instanceof Error
                  ? err.message
                  : "Failed to start upload";
              if (
                errorMessage.includes("concurrent") ||
                errorMessage.includes("429")
              ) {
                // Lock conflict - reset hasTriggeredStage3 to allow retry after a delay
                console.log(
                  "[usePortrait] Lock conflict detected, will retry on next poll"
                );
                setHasTriggeredStage3(false);
                hasTriggeredStage3Ref.current = false;
                setReadyImageDetectedAt(null);
                readyImageDetectedAtRef.current = null; // Reset timeout timer
              } else {
                // Other error - stop generation
                setGenerationError(errorMessage);
                setIsGenerating(false);
                setHasTriggeredStage3(false);
                hasTriggeredStage3Ref.current = false;
                setReadyImageDetectedAt(null);
                readyImageDetectedAtRef.current = null;
              }
            }
            // Continue polling - status will change to uploading
            // Schedule next poll after interval (wait after request completes)
            if (!isCancelled && isGeneratingStatus) {
              timeoutId = setTimeout(pollStatus, pollingInterval);
            }
            return;
          }
          // If already triggered but still in ready_image, continue polling
          // (might be waiting for lock to be released or status to update)
          // Schedule next poll after interval (wait after request completes)
          if (!isCancelled && isGeneratingStatus) {
            timeoutId = setTimeout(pollStatus, pollingInterval);
          }
          return;
        } else {
          // Status changed from ready_image, reset tracking
          if (readyImageDetectedAtRef.current !== null) {
            setReadyImageDetectedAt(null);
            readyImageDetectedAtRef.current = null;
          }
        }

        if (isGeneratingStatus) {
          // Still generating, continue polling
          // Clear imageUrl during generation (even if old imageUrl exists in response)
          setCurrentImageUrl(null);
          setIsGenerating(true);
          setGenerationError(null);
          // Schedule next poll after interval (wait after request completes)
          // 使用 isGeneratingStatus 而不是闭包中的 isGenerating
          if (!isCancelled && isGeneratingStatus) {
            timeoutId = setTimeout(pollStatus, pollingInterval);
          }
        } else if (status === "done") {
          // Generation completed
          if (imageUrl) {
            setCurrentImageUrl(imageUrl);
          } else {
            setCurrentImageUrl(null);
          }
          setIsGenerating(false);
          setGenerationError(null);
          setHasTriggeredStage2(false); // Reset for next generation
          hasTriggeredStage2Ref.current = false;
          setHasTriggeredStage3(false); // Reset for next generation
          hasTriggeredStage3Ref.current = false;
          setReadyPromptDetectedAt(null); // Reset timeout tracking
          readyPromptDetectedAtRef.current = null;
          setReadyImageDetectedAt(null); // Reset timeout tracking
          readyImageDetectedAtRef.current = null;
          // Refresh quota and history
          mutateQuota();
          mutateHistory();
        } else if (status === "failed") {
          setGenerationError(error || "Generation failed");
          setCurrentImageUrl(null);
          setIsGenerating(false);
          setHasTriggeredStage2(false); // Reset for retry
          hasTriggeredStage2Ref.current = false;
          setHasTriggeredStage3(false); // Reset for retry
          hasTriggeredStage3Ref.current = false;
          setReadyPromptDetectedAt(null); // Reset timeout tracking
          readyPromptDetectedAtRef.current = null;
          setReadyImageDetectedAt(null); // Reset timeout tracking
          readyImageDetectedAtRef.current = null;
        } else {
          // Other status (e.g., "not_generated")
          setCurrentImageUrl(null);
          setIsGenerating(false);
          setGenerationError(null);
          setHasTriggeredStage2(false); // Reset
          hasTriggeredStage2Ref.current = false;
          setHasTriggeredStage3(false); // Reset
          hasTriggeredStage3Ref.current = false;
          setReadyPromptDetectedAt(null); // Reset timeout tracking
          readyPromptDetectedAtRef.current = null;
          setReadyImageDetectedAt(null); // Reset timeout tracking
          readyImageDetectedAtRef.current = null;
        }
      } catch (err) {
        console.error("[usePortrait] Polling error:", err);
        // On error, still schedule next poll after interval (wait after request completes)
        // 错误情况下，如果仍然在生成中，继续轮询（使用 ref 获取最新的 currentPortraitId）
        if (!isCancelled && isGenerating && currentPortraitIdRef.current) {
          timeoutId = setTimeout(pollStatus, pollingInterval);
        }
      }
    };

    // Execute immediately
    pollStatus();

    return () => {
      isCancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [
    isGenerating,
    currentPortraitId,
    pollingInterval,
    mutateQuota,
    mutateHistory,
    // Removed hasTriggeredStage2 and readyPromptDetectedAt from dependencies
    // to avoid triggering useEffect when these states change, which causes duplicate polling requests
    // These states are now tracked via refs inside the polling function
  ]);

  /**
   * Generate an image
   *
   * Supports two modes:
   * - source: "brief" - Generate from current AI analysis (prompt will be generated if needed, stage 1)
   * - source: "portraitId" - Generate image using existing prompt (stage 2, or regenerate)
   */
  const generateImage = useCallback(
    async (request: {
      source: "brief" | "portraitId";
      portraitId?: string;
    }): Promise<GenerationResult | null> => {
      setIsGenerating(true);
      setGenerationError(null);
      setCurrentImageUrl(null);
      // Reset all stage trigger flags and timeout tracking when starting new generation
      if (request.source === "brief") {
        setHasTriggeredStage2(false);
        hasTriggeredStage2Ref.current = false;
        setHasTriggeredStage3(false);
        hasTriggeredStage3Ref.current = false;
        setReadyPromptDetectedAt(null);
        readyPromptDetectedAtRef.current = null;
        setReadyImageDetectedAt(null);
        readyImageDetectedAtRef.current = null;
      }

      try {
        // apiPost unwraps response, so we get GenerationResult directly
        // Note: locale is fetched from user_settings by the backend (single source of truth)
        const result = await apiPost<GenerationResult>(
          "/api/ai/portrait/generate-image",
          request
        );

        // Update states to ensure polling starts
        // Use a single state update batch to ensure both isGenerating and currentPortraitId
        // are set before useEffect checks them
        // Note: React 18 auto-batches all state updates, but we need to ensure
        // currentPortraitId is set before the next render cycle
        setCurrentPortraitId(result.portraitId);
        setCurrentStatus(result.status);

        // Ensure isGenerating is true for generating states
        // (it's already set to true at the start, but ensure it stays true)
        const isGeneratingStatus =
          result.status === "generating_prompt" ||
          result.status === "ready_prompt" ||
          result.status === "generating_image" ||
          result.status === "ready_image" ||
          result.status === "uploading";
        if (isGeneratingStatus) {
          setIsGenerating(true);
        }

        // Check if generation is complete
        if (result.status === "done") {
          if (result.imageUrl) {
            setCurrentImageUrl(result.imageUrl);
          }
          setIsGenerating(false);
          setHasTriggeredStage2(false);
          hasTriggeredStage2Ref.current = false;
          setHasTriggeredStage3(false);
          hasTriggeredStage3Ref.current = false;
          setReadyPromptDetectedAt(null);
          readyPromptDetectedAtRef.current = null;
          setReadyImageDetectedAt(null);
          readyImageDetectedAtRef.current = null;
          mutateQuota();
          mutateHistory();

          // If actionTaken is "already_done", the portrait was already completed
          // This can happen when user tries to resume a completed portrait
          // In this case, we should not show an error, just use the existing result
        } else if (result.status === "failed") {
          setIsGenerating(false);
          setHasTriggeredStage2(false);
          hasTriggeredStage2Ref.current = false;
          setHasTriggeredStage3(false);
          hasTriggeredStage3Ref.current = false;
          setReadyPromptDetectedAt(null);
          readyPromptDetectedAtRef.current = null;
          setReadyImageDetectedAt(null);
          readyImageDetectedAtRef.current = null;
          setGenerationError("Generation failed");
        }
        // If status is generating_prompt, ready_prompt, generating_image, ready_image, or uploading,
        // isGenerating is already true (set at the start), and polling useEffect will handle updates

        return result;
      } catch (err) {
        console.error("[usePortrait] Generate error:", err);
        setGenerationError(
          err instanceof Error ? err.message : "Failed to generate image"
        );
        setCurrentStatus("failed");
        setIsGenerating(false);
        setHasTriggeredStage2(false);
        hasTriggeredStage2Ref.current = false;
        setHasTriggeredStage3(false);
        hasTriggeredStage3Ref.current = false;
        setReadyPromptDetectedAt(null);
        readyPromptDetectedAtRef.current = null;
        setReadyImageDetectedAt(null);
        readyImageDetectedAtRef.current = null;
        return null;
      }
    },
    [mutateQuota, mutateHistory]
  );

  // Update ref when generateImage changes
  useEffect(() => {
    generateImageRef.current = generateImage;
  }, [generateImage]);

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
   * Reset generation state (for retry)
   */
  const resetGeneration = useCallback(() => {
    setIsGenerating(false);
    setCurrentPortraitId(null);
    setCurrentStatus(null);
    setCurrentImageUrl(null);
    setGenerationError(null);
    setHasTriggeredStage2(false);
    hasTriggeredStage2Ref.current = false;
    setHasTriggeredStage3(false);
    hasTriggeredStage3Ref.current = false;
    setReadyPromptDetectedAt(null);
    readyPromptDetectedAtRef.current = null;
    setReadyImageDetectedAt(null);
    readyImageDetectedAtRef.current = null;
  }, []);

  /**
   * Delete a portrait (PRD-08)
   */
  const deletePortrait = useCallback(
    async (portraitId: string): Promise<boolean> => {
      try {
        await apiDelete(`/api/ai/portrait/${portraitId}`);
        // Refresh history (pinned status is included in history items)
        mutateHistory();
        return true;
      } catch (err) {
        console.error("[usePortrait] Delete error:", err);
        return false;
      }
    },
    [mutateHistory]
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
    history:
      historyData && "items" in historyData && Array.isArray(historyData.items)
        ? historyData.items
        : [],
    historyNextCursor: historyData?.nextCursor,
    historyLoading,
    historyError: historyError?.message ?? null,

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
    refreshQuota,
    refreshHistory,
    resetGeneration,
    // PRD-08 新增
    deletePortrait,
    fetchDetail,
  };
}
