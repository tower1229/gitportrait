import useSWR from "swr";
import { useState, useCallback } from "react";
import { useAuth } from "./use-auth";
import { fetcher, swrConfigs } from "@/lib/swr-config";
import { apiPut } from "@/lib/api-client";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import type { PrivateAccessStatus } from "@/shared/types/api";

export interface UserSettings {
  includePrivateRepos: boolean;
  privateAccessStatus: PrivateAccessStatus;
}

export interface SettingsUpdatePayload {
  includePrivateRepos: boolean;
}

interface UseSettingsResult {
  settings: UserSettings | null;
  isLoading: boolean;
  error: Error | null;
  updateSettings: (updates: SettingsUpdatePayload) => Promise<UserSettings | false>;
  isSaving: boolean;
  refresh: () => void;
}

export function useSettings(): UseSettingsResult {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { t } = useTranslation();
  const [isSaving, setIsSaving] = useState(false);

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
      revalidateOnFocus: true,
    }
  );

  const updateSettings = useCallback(
    async (updates: SettingsUpdatePayload): Promise<UserSettings | false> => {
      if (!isAuthenticated) {
        toast.error(t("errors.unauthorized"));
        return false;
      }

      setIsSaving(true);

      try {
        const updatedSettings = await apiPut<UserSettings>(
          "/api/settings",
          updates
        );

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
