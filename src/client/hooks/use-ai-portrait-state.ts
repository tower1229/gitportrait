/**
 * useAIPortraitState Hook
 *
 * Manages state for AI Portrait template's Update Analysis and Apply to Link features.
 * Handles state initialization, new version detection, and state updates.
 */

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { useAIAnalysis, type AnalysisStatusData } from "./use-ai-analysis";
import { useAIPortrait, type PortraitStatus } from "./use-ai-portrait";
import { useShareLinksStore } from "@/stores/share-links-store";
import { generateShareLink } from "@/stores/share-links-store";
import type { ShareLinkResponse } from "@/stores/share-links-store";

/**
 * AI Portrait state interface
 */
interface AIPortraitState {
  // 当前页面显示使用的 ID（可能和 share link 不一致）
  currentAnalysisId: string | null;
  currentPortraitId: string | null;
  // share link 中保存的 ID
  savedAnalysisId: string | null;
  savedPortraitId: string | null;
  // 是否有未保存的更新
  hasUnsavedChanges: boolean;
  // 是否有新版本可用（用户最新记录与当前显示不同）
  hasNewVersion: boolean;
}

/**
 * Hook return type
 */
export interface UseAIPortraitStateReturn {
  // State
  hasNewVersion: boolean;
  hasUnsavedChanges: boolean;
  currentAnalysisId: string | null;
  currentPortraitId: string | null;
  isLoading: boolean;

  // Actions
  updateAnalysis: () => Promise<void>;
  applyToLink: () => Promise<void>;
}

/**
 * useAIPortraitState Hook
 *
 * @param templateType - Template type (must be "ai-portrait")
 * @param enabled - Whether to enable the hook
 */
export function useAIPortraitState(
  templateType: string,
  enabled: boolean = true
): UseAIPortraitStateReturn {
  const { t } = useTranslation();
  const getShareLink = useShareLinksStore((state) => state.getShareLink);

  // Only enable if templateType is "ai-portrait"
  const isEnabled = enabled && templateType === "ai-portrait";

  // Get AI Analysis and Portrait status
  const {
    status: analysisStatus,
    isLoading: analysisLoading,
    fetchDetail: fetchAnalysisDetailRaw,
  } = useAIAnalysis(isEnabled);
  const {
    status: portraitStatus,
    isLoading: portraitLoading,
    fetchDetail: fetchPortraitDetailRaw,
  } = useAIPortrait(isEnabled);

  // Type-safe wrappers for fetchDetail (they accept optional ID parameter)
  const fetchAnalysisDetail = useCallback(
    async (analysisId?: string) => {
      return (fetchAnalysisDetailRaw as (id?: string) => Promise<void>)(analysisId);
    },
    [fetchAnalysisDetailRaw]
  );

  const fetchPortraitDetail = useCallback(
    async (portraitId?: string) => {
      return (fetchPortraitDetailRaw as (id?: string) => Promise<void>)(portraitId);
    },
    [fetchPortraitDetailRaw]
  );

  // Get share link for current template
  const shareLink = getShareLink(templateType);

  // Internal state
  const [state, setState] = useState<AIPortraitState>({
    currentAnalysisId: null,
    currentPortraitId: null,
    savedAnalysisId: null,
    savedPortraitId: null,
    hasUnsavedChanges: false,
    hasNewVersion: false,
  });

  const [isLoading, setIsLoading] = useState(false);

  // Track if state has been initialized
  const initializedRef = useRef(false);
  // Track last initialized IDs to prevent re-initialization
  const lastInitializedRef = useRef<{
    shareLinkAnalysisId?: string | null;
    shareLinkPortraitId?: string | null;
    latestAnalysisId?: string | null;
    latestPortraitId?: string | null;
  }>({});

  // State initialization: only run once when dependencies are ready
  useEffect(() => {
    if (!isEnabled) return;

    // Wait for loading to complete
    if (analysisLoading || portraitLoading) return;

    // Get latest IDs from hooks (these return the latest "done" records)
    const latestAnalysisId =
      analysisStatus?.status === "done" ? analysisStatus.analysisId : null;
    const latestPortraitId =
      portraitStatus?.status === "done" ? portraitStatus.portraitId : null;

    // Check if shareLink has valid AI IDs
    const shareLinkAnalysisId = shareLink?.aiAnalysisId || null;
    const shareLinkPortraitId = shareLink?.aiPortraitId || null;
    const hasValidShareLink =
      shareLinkAnalysisId && shareLinkPortraitId;


    // Check if we need to initialize
    const currentKey = JSON.stringify({
      shareLinkAnalysisId,
      shareLinkPortraitId,
      latestAnalysisId,
      latestPortraitId,
    });
    const lastKey = JSON.stringify(lastInitializedRef.current);

    if (initializedRef.current && currentKey === lastKey) {
      // Already initialized with same values, skip
      return;
    }

    // Initialize state
    if (hasValidShareLink) {
      // Use shareLink IDs as initial values
      // Check if there's a newer version available
      const hasNewVersionAvailable =
        (latestAnalysisId && latestAnalysisId !== shareLinkAnalysisId) ||
        (latestPortraitId && latestPortraitId !== shareLinkPortraitId);

      setState({
        currentAnalysisId: shareLinkAnalysisId,
        currentPortraitId: shareLinkPortraitId,
        savedAnalysisId: shareLinkAnalysisId,
        savedPortraitId: shareLinkPortraitId,
        hasUnsavedChanges: false,
        hasNewVersion: hasNewVersionAvailable,
      });
    } else if (latestAnalysisId && latestPortraitId) {
      // Use latest records as initial values
      // No new version since we're already showing the latest
      setState({
        currentAnalysisId: latestAnalysisId,
        currentPortraitId: latestPortraitId,
        savedAnalysisId: shareLinkAnalysisId, // Keep shareLink IDs as saved if they exist
        savedPortraitId: shareLinkPortraitId,
        hasUnsavedChanges: false,
        hasNewVersion: false,
      });
    } else {
      // No valid data, reset state
      setState({
        currentAnalysisId: null,
        currentPortraitId: null,
        savedAnalysisId: null,
        savedPortraitId: null,
        hasUnsavedChanges: false,
        hasNewVersion: false,
      });
    }

    initializedRef.current = true;
    lastInitializedRef.current = {
      shareLinkAnalysisId,
      shareLinkPortraitId,
      latestAnalysisId,
      latestPortraitId,
    };
  }, [
    isEnabled,
    analysisLoading,
    portraitLoading,
    analysisStatus?.status,
    analysisStatus?.analysisId,
    portraitStatus?.status,
    portraitStatus?.portraitId,
    shareLink, // Include shareLink object to react to changes
  ]);

  // Calculate hasUnsavedChanges: compare current with saved
  const hasUnsavedChanges = useMemo(() => {
    if (!isEnabled) return false;
    return (
      state.currentAnalysisId !== state.savedAnalysisId ||
      state.currentPortraitId !== state.savedPortraitId
    );
  }, [
    isEnabled,
    state.currentAnalysisId,
    state.currentPortraitId,
    state.savedAnalysisId,
    state.savedPortraitId,
  ]);

  // Calculate hasNewVersion: compare current with latest
  const hasNewVersion = useMemo(() => {
    if (!isEnabled) return false;

    const latestAnalysisId =
      analysisStatus?.status === "done" ? analysisStatus.analysisId : null;
    const latestPortraitId =
      portraitStatus?.status === "done" ? portraitStatus.portraitId : null;

    if (!latestAnalysisId || !latestPortraitId) return false;

    return (
      latestAnalysisId !== state.currentAnalysisId ||
      latestPortraitId !== state.currentPortraitId
    );
  }, [
    isEnabled,
    analysisStatus?.status,
    analysisStatus?.analysisId,
    portraitStatus?.status,
    portraitStatus?.portraitId,
    state.currentAnalysisId,
    state.currentPortraitId,
  ]);

  // Update hasUnsavedChanges in state when it changes
  useEffect(() => {
    setState((prev) => ({ ...prev, hasUnsavedChanges }));
  }, [hasUnsavedChanges]);

  // Update hasNewVersion in state when it changes
  useEffect(() => {
    setState((prev) => ({ ...prev, hasNewVersion }));
  }, [hasNewVersion]);

  // Update Analysis: get latest records and update current display
  const updateAnalysis = useCallback(async () => {
    if (!isEnabled) return;
    if (isLoading) return;

    const latestAnalysisId =
      analysisStatus?.status === "done" ? analysisStatus.analysisId : null;
    const latestPortraitId =
      portraitStatus?.status === "done" ? portraitStatus.portraitId : null;

    // Validate latest records
    if (!latestAnalysisId) {
      toast.error(t("gitCard.error.noNewAnalysis"));
      return;
    }
    if (!latestPortraitId) {
      toast.error(t("gitCard.error.noNewPortrait"));
      return;
    }
    if (
      analysisStatus?.status !== "done" ||
      portraitStatus?.status !== "done"
    ) {
      toast.error(t("gitCard.error.recordsNotReady"));
      return;
    }

    setIsLoading(true);

    try {
      // Update current IDs to latest
      setState((prev) => ({
        ...prev,
        currentAnalysisId: latestAnalysisId,
        currentPortraitId: latestPortraitId,
        hasUnsavedChanges:
          latestAnalysisId !== prev.savedAnalysisId ||
          latestPortraitId !== prev.savedPortraitId,
      }));

      // Fetch detail for the new IDs to trigger page update
      // Note: fetchDetail functions will handle the API calls internally
      // We just need to update the state, and ProfileAIPortraitPage will react to the ID changes
      await Promise.all([
        fetchAnalysisDetail(latestAnalysisId).catch((err) => {
          console.error("[useAIPortraitState] Failed to fetch analysis detail:", err);
        }),
        fetchPortraitDetail(latestPortraitId).catch((err) => {
          console.error("[useAIPortraitState] Failed to fetch portrait detail:", err);
        }),
      ]);

      toast.success(t("gitCard.analysisUpdated"));
    } catch (error) {
      console.error("[useAIPortraitState] Update analysis failed:", error);
      toast.error(t("gitCard.error.updateFailed"));
    } finally {
      setIsLoading(false);
    }
  }, [
    isEnabled,
    isLoading,
    analysisStatus,
    portraitStatus,
    fetchAnalysisDetail,
    fetchPortraitDetail,
    t,
  ]);

  // Apply to Link: save current IDs to share link
  const applyToLink = useCallback(async () => {
    if (!isEnabled) return;
    if (isLoading) return;
    if (!hasUnsavedChanges) return;

    const { currentAnalysisId, currentPortraitId } = state;

    if (!currentAnalysisId || !currentPortraitId) {
      toast.error(t("gitCard.error.missingBoth"));
      return;
    }

    setIsLoading(true);

    try {
      // Update share link via API
      await generateShareLink(
        templateType,
        null,
        currentAnalysisId,
        currentPortraitId
      );

      // Update saved IDs
      setState((prev) => ({
        ...prev,
        savedAnalysisId: currentAnalysisId,
        savedPortraitId: currentPortraitId,
        hasUnsavedChanges: false,
      }));

      toast.success(t("gitCard.appliedToLink"));
    } catch (error) {
      console.error("[useAIPortraitState] Apply to link failed:", error);
      toast.error(t("gitCard.error.applyFailed"));
    } finally {
      setIsLoading(false);
    }
  }, [
    isEnabled,
    isLoading,
    hasUnsavedChanges,
    state,
    templateType,
    t,
  ]);


  // Debug logging in development
  if (import.meta.env.DEV && isEnabled) {
    console.log("[useAIPortraitState] Return values:", {
      hasNewVersion,
      hasUnsavedChanges,
      currentAnalysisId: state.currentAnalysisId,
      currentPortraitId: state.currentPortraitId,
      savedAnalysisId: state.savedAnalysisId,
      savedPortraitId: state.savedPortraitId,
      latestAnalysisId: analysisStatus?.status === "done" ? analysisStatus.analysisId : null,
      latestPortraitId: portraitStatus?.status === "done" ? portraitStatus.portraitId : null,
    });
  }

  return {
    hasNewVersion,
    hasUnsavedChanges,
    currentAnalysisId: state.currentAnalysisId,
    currentPortraitId: state.currentPortraitId,
    isLoading,
    updateAnalysis,
    applyToLink,
  };
}
