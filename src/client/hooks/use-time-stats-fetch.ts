/**
 * useTimeStatsFetch — multi-step time stats fetch with auto-continue.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { mutate } from "swr";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { apiPost } from "@/lib/api-client";
import type { APIContracts } from "@/types";
import type { TimeStatsFetchResult } from "@/shared/types/core/github";
import { getTimeStatsCompletionToastKey } from "@/services/github/time-stats-messages";

const VALIDITY_POLL_MS = 3000;
const CONTINUE_STALE_MS = 600_000;

interface UseTimeStatsFetchOptions {
  validityData: APIContracts.DataValidity.Response["data"] | null;
  mutateValidity: () => Promise<void>;
}

export function useTimeStatsFetch({
  validityData,
  mutateValidity,
}: UseTimeStatsFetchOptions) {
  const { t } = useTranslation();
  const [isTriggering, setIsTriggering] = useState(false);
  const continueInFlightRef = useRef(false);
  const fetchStartedAtRef = useRef<number | null>(null);

  const extended = validityData?.extendedData;
  const fetchStatus = extended?.timeStatsFetchStatus;
  const progress = extended?.timeStatsFetchProgress;

  const isActiveJob =
    fetchStatus === "fetching" || fetchStatus === "ready_continue";

  const isStepBudgetExhausted =
    progress != null &&
    progress.total > 0 &&
    progress.current >= progress.total;

  const isFetching = isTriggering || isActiveJob;

  useEffect(() => {
    if (isActiveJob) {
      if (fetchStartedAtRef.current === null) {
        fetchStartedAtRef.current = Date.now();
      }
    } else {
      fetchStartedAtRef.current = null;
    }
  }, [isActiveJob]);

  useEffect(() => {
    if (!isFetching) {
      return;
    }

    const intervalId = setInterval(() => {
      void mutateValidity();
    }, VALIDITY_POLL_MS);

    return () => clearInterval(intervalId);
  }, [isFetching, mutateValidity]);

  const postTimeStats = useCallback(async (force: boolean) => {
    return apiPost<{ success: boolean; message?: string; data: TimeStatsFetchResult }>(
      "/api/github/extended/time-stats",
      { force }
    );
  }, []);

  const showCompletionToast = useCallback(async () => {
    await mutateValidity();
    const fresh = await mutate<APIContracts.DataValidity.Response["data"]>(
      "/api/github/data/validity"
    );
    const summary = fresh?.extendedData?.timeStatsSummary;
    toast.success(t(getTimeStatsCompletionToastKey(summary)));
  }, [mutateValidity, t]);

  const trigger = useCallback(
    async (force = false) => {
      setIsTriggering(true);
      try {
        const response = await postTimeStats(force);
        await mutateValidity();
        await mutate("/api/github/extended");

        const result = response.data;
        if (
          result?.skipped ||
          result?.actionTaken === "already_done"
        ) {
          toast.success(
            response.message || t("settings.data.timeStats.skipMessage")
          );
        } else if (result?.actionTaken === "in_progress") {
          toast.success(t("settings.data.timeStats.statusFetching"));
        } else if (result?.timeStatsFetchStatus === "completed") {
          await showCompletionToast();
        } else if (
          result?.actionTaken === "new" ||
          result?.actionTaken === "continued"
        ) {
          toast.success(t("settings.data.timeStats.statusFetching"));
        }

        return result;
      } catch (e) {
        const message =
          e instanceof Error ? e.message : t("settings.data.timeStats.fetchError");

        if (message.includes("TIME_STATS_CORE_REQUIRED")) {
          toast.error(t("settings.data.timeStats.coreDataRequired"));
        } else if (message.includes("timeout") || message.includes("TIME_STATS_TIMEOUT")) {
          toast.error(t("settings.data.timeStats.fetchTimeout"));
        } else {
          toast.error(message);
        }
        throw e;
      } finally {
        setIsTriggering(false);
      }
    },
    [mutateValidity, postTimeStats, showCompletionToast, t]
  );

  useEffect(() => {
    if (!isActiveJob || isTriggering) {
      return;
    }

    const runContinue = () => {
      if (continueInFlightRef.current) {
        return;
      }

      if (
        fetchStartedAtRef.current !== null &&
        Date.now() - fetchStartedAtRef.current > CONTINUE_STALE_MS
      ) {
        return;
      }

      continueInFlightRef.current = true;
      postTimeStats(false)
        .then(async (response) => {
          await mutateValidity();
          if (response.data?.timeStatsFetchStatus === "completed") {
            await showCompletionToast();
          }
        })
        .catch((e) => {
          const message =
            e instanceof Error
              ? e.message
              : t("settings.data.timeStats.fetchError");
          toast.error(message);
        })
        .finally(() => {
          continueInFlightRef.current = false;
        });
    };

    runContinue();

    if (isStepBudgetExhausted) {
      return;
    }

    const intervalId = setInterval(runContinue, VALIDITY_POLL_MS);

    return () => clearInterval(intervalId);
  }, [
    isActiveJob,
    isStepBudgetExhausted,
    isTriggering,
    mutateValidity,
    postTimeStats,
    showCompletionToast,
    t,
  ]);

  return {
    trigger,
    isFetching,
    fetchStatus,
    progress,
    fetchError: extended?.errorMessage,
  };
}
