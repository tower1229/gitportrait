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

import type { APIContracts } from "@/shared/types/api/contracts";

export type UserSettings = APIContracts.Settings.Response["data"];

/**
 * Partial update payload for settings
 */
export type SettingsUpdatePayload = Partial<
  Pick<UserSettings, "leaderboardVisible" | "includePrivateRepos">
>;

/**
 * Hook return type
 */
interface UseSettingsResult {
  settings: UserSettings | null;
  isLoading: boolean;
  error: Error | null;
  updateSettings: (updates: SettingsUpdatePayload) => Promise<UserSettings | false>;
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
 * - Uses optimistic update to avoid duplicate requests
 */
export function useSettings(): UseSettingsResult {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { t } = useTranslation();
  const [isSaving, setIsSaving] = useState(false);

  // Note: fetcher extracts data.data from API response, so cache contains UserSettings directly
  const {
    data: settings,
    error,
    isLoading: swrLoading,
    mutate,
  } = useSWR<UserSettings>(
    isAuthenticated && user?.id ? "/api/settings" : null,
    fetcher,
    {
      ...swrConfigs.default,
      revalidateOnFocus: true, // Revalidate when user returns to tab
    }
  );

  /**
   * Update settings with partial payload
   * Returns the persisted settings on success, false on error
   */
  const updateSettings = useCallback(
    async (updates: SettingsUpdatePayload): Promise<UserSettings | false> => {
      if (!isAuthenticated) {
        toast.error(t("errors.unauthorized"));
        return false;
      }

      setIsSaving(true);

      try {
        // Call API to persist changes
        const updatedSettings = await apiPut<UserSettings>(
          "/api/settings",
          updates
        );

        // Optimistic update: directly set new data in cache without refetching
        await mutate(updatedSettings, { revalidate: false });

        toast.success(t("settings.saved"));
        return updatedSettings;
      } catch {
        toast.error(t("settings.saveError"));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [isAuthenticated, mutate, t]
  );

  return {
    settings: settings ?? null,
    isLoading: authLoading || swrLoading,
    error: error ?? null,
    updateSettings,
    isSaving,
    refresh: () => mutate(),
  };
}
