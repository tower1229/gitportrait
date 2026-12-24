import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "./use-auth";
import { apiGet, apiPut } from "@/lib/api-client";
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

interface SettingsFetchState {
  userId: string;
  reloadToken: number;
  settings: UserSettings | null;
  error: Error | null;
}

export function useSettings(): UseSettingsResult {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { t } = useTranslation();
  const [state, setState] = useState<SettingsFetchState | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const userId = isAuthenticated ? (user?.id ?? null) : null;

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    const requestId = ++requestIdRef.current;
    abortControllerRef.current = controller;

    apiGet<UserSettings>("/api/settings", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || requestIdRef.current !== requestId) {
          return;
        }
        setState({
          userId,
          reloadToken,
          settings: data,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || requestIdRef.current !== requestId) {
          return;
        }
        setState((prev) => ({
          userId,
          reloadToken,
          settings: prev?.userId === userId ? prev.settings : null,
          error: err instanceof Error ? err : new Error(String(err)),
        }));
      });

    return () => {
      controller.abort();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      requestIdRef.current += 1;
    };
  }, [userId, reloadToken]);

  const updateSettings = useCallback(
    async (updates: SettingsUpdatePayload): Promise<UserSettings | false> => {
      if (!userId) {
        toast.error(t("errors.unauthorized"));
        return false;
      }

      setIsSaving(true);

      try {
        const updatedSettings = await apiPut<UserSettings>(
          "/api/settings",
          updates
        );

        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        requestIdRef.current += 1;
        setState({
          userId,
          reloadToken,
          settings: updatedSettings,
          error: null,
        });
        toast.success(t("settings.saved"));
        return updatedSettings;
      } catch {
        toast.error(t("settings.saveError"));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [userId, reloadToken, t]
  );

  const refresh = useCallback(() => {
    if (!userId) return;
    setReloadToken((token) => token + 1);
  }, [userId]);

  const hasCurrentUserState = userId !== null && state?.userId === userId;
  const isCurrentTokenSettled =
    hasCurrentUserState && state.reloadToken === reloadToken;

  const settings = hasCurrentUserState ? state.settings : null;
  const error = isCurrentTokenSettled ? state.error : null;
  const isFetching = userId !== null && !isCurrentTokenSettled;

  return {
    settings,
    isLoading: authLoading || isFetching,
    error,
    updateSettings,
    isSaving,
    refresh,
  };
}
