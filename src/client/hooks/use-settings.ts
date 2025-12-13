/**
 * Settings Hook
 *
 * PRD-02: Manages user settings state with SWR and update mutations.
 * Provides optimistic updates with revalidation on success.
 */

import useSWR from "swr";
import { useState, useCallback } from "react";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import { apiPut } from "@/lib/api-client";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";

/**
 * User settings data structure
 */
export interface UserSettings {
  leaderboardVisible: boolean;
  defaultTemplateType: string | null;
  defaultBackgroundId: string | null;
  includeAiTaglineByDefault: boolean;
  locale: "en" | "zh";
  plan: "free" | "pro" | "premium";
  lastUpdated: number | null;
  updateStatus: string | null;
}

/**
 * API response structure
 */
interface SettingsResponse {
  success: boolean;
  data: UserSettings;
  error?: string;
}

/**
 * Partial update payload for settings
 */
export type SettingsUpdatePayload = Partial<
  Omit<UserSettings, "plan" | "lastUpdated" | "updateStatus">
>;

/**
 * Hook return type
 */
interface UseSettingsResult {
  settings: UserSettings | null;
  isLoading: boolean;
  error: Error | null;
  updateSettings: (updates: SettingsUpdatePayload) => Promise<boolean>;
  isSaving: boolean;
  refresh: () => void;
}

/**
 * Hook to manage user settings
 *
 * Features:
 * - Fetches settings on mount (authenticated users only)
 * - Provides updateSettings mutation with optimistic UI
 * - Shows toast notifications for save success/error
 * - Revalidates data after successful save
 */
export function useSettings(): UseSettingsResult {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { t, i18n } = useTranslation();
  const [isSaving, setIsSaving] = useState(false);

  const {
    data: response,
    error,
    isLoading: swrLoading,
    mutate,
  } = useSWR<SettingsResponse>(
    isAuthenticated && user?.id ? "/api/settings" : null,
    fetcher,
    {
      ...swrConfigs.default,
      revalidateOnFocus: true, // Revalidate when user returns to tab
    }
  );

  /**
   * Update settings with partial payload
   * Returns true on success, false on error
   */
  const updateSettings = useCallback(
    async (updates: SettingsUpdatePayload): Promise<boolean> => {
      if (!isAuthenticated) {
        toast.error(t("errors.unauthorized"));
        return false;
      }

      setIsSaving(true);

      try {
        await apiPut<UserSettings>("/api/settings", updates);

        // Revalidate to get fresh data
        await mutate();

        // If locale was updated, change i18n language
        if (updates.locale && updates.locale !== i18n.language) {
          i18n.changeLanguage(updates.locale);
          localStorage.setItem("locale", updates.locale);
        }

        toast.success(t("settings.saved"));
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : t("settings.saveError");
        toast.error(message);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [isAuthenticated, mutate, t, i18n]
  );

  return {
    settings: response?.success ? response.data : null,
    isLoading: authLoading || swrLoading,
    error: error ?? null,
    updateSettings,
    isSaving,
    refresh: () => mutate(),
  };
}
