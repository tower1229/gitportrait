/**
 * Full-screen data sync loading UX.
 * Shows basic + extended sync progress; app releases after basic data is valid.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiGet, apiPost } from "@/lib/api-client";
import type { APIContracts } from "@/types";

interface DataSyncLoadingProps {
  validity: APIContracts.DataValidity.Response["data"];
  onRefresh: () => Promise<void>;
}

export function DataSyncLoading({ validity, onRefresh }: DataSyncLoadingProps) {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const [isRetrying, setIsRetrying] = useState(false);

  const basicValid = validity.basicData.valid;
  const basicUpdating = validity.basicData.updateStatus === "updating";
  const extendedValid = validity.extendedData.valid;
  const extendedUpdating = validity.extendedData.updateStatus === "updating";

  const handleRetry = async () => {
    try {
      setIsRetrying(true);
      await apiPost("/api/github/data/retry");

      const POLL_INTERVAL = 2500;
      const MAX_POLL_ATTEMPTS = 48;
      let pollAttempts = 0;
      let isComplete = false;

      while (pollAttempts < MAX_POLL_ATTEMPTS && !isComplete) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));

        const currentStatus =
          await apiGet<APIContracts.DataValidity.Response["data"]>(
            "/api/github/data/validity"
          );

        if (currentStatus?.basicData.valid) {
          isComplete = true;
          toast.success(t("dataSync.retrySuccess", "Data sync completed"));
          break;
        }

        if (currentStatus?.basicData.updateStatus === "failed") {
          isComplete = true;
          toast.error(
            t("dataSync.retryFailed", "Data sync failed. Please try again.")
          );
          break;
        }

        pollAttempts++;
      }

      await onRefresh();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("dataSync.retryFailed", "Data sync failed. Please try again.");
      toast.error(message);
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div className="min-h-screen bg-base-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md space-y-8 text-center">
        <div>
          <h1 className="text-2xl font-bold text-base-content mb-2">
            {t("dataSync.title", "Syncing your GitHub data")}
          </h1>
          <p className="text-base-content/60 text-sm">
            {t(
              "dataSync.subtitle",
              "We're fetching your profile so you can create and share your card."
            )}
          </p>
        </div>

        <div className="space-y-4 text-left">
          <SyncStepRow
            label={t("dataSync.stepBasic", "Basic profile data")}
            isValid={basicValid}
            isUpdating={basicUpdating && !basicValid}
          />
          <SyncStepRow
            label={t("dataSync.stepExtended", "Extended analytics (Pro AI)")}
            isValid={extendedValid}
            isUpdating={extendedUpdating && !extendedValid}
            optional
            optionalHint={t(
              "dataSync.stepExtendedHint",
              "Continues in background after you enter the app"
            )}
          />
        </div>

        <div className="flex flex-col gap-3">
          {validity.requiresRetry && (
            <button
              type="button"
              className="btn btn-primary gap-2"
              onClick={handleRetry}
              disabled={isRetrying}
            >
              {isRetrying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              {isRetrying
                ? t("dataSync.retrying", "Retrying...")
                : t("dataSync.retry", "Retry sync")}
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-sm gap-2 text-base-content/60"
            onClick={() => signOut()}
          >
            <LogOut className="w-4 h-4" />
            {t("nav.signOut", "Sign out")}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SyncStepRowProps {
  label: string;
  isValid: boolean;
  isUpdating: boolean;
  optional?: boolean;
  optionalHint?: string;
}

function SyncStepRow({
  label,
  isValid,
  isUpdating,
  optional = false,
  optionalHint,
}: SyncStepRowProps) {
  const icon = isValid ? (
    <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
  ) : isUpdating ? (
    <Loader2 className="w-5 h-5 text-warning animate-spin shrink-0" />
  ) : (
    <AlertCircle className="w-5 h-5 text-warning shrink-0" />
  );

  return (
    <div className="flex items-center gap-3 p-4 rounded-lg bg-base-200 border border-base-content/10">
      {icon}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {optional && optionalHint && (
          <p className="text-xs text-base-content/50">{optionalHint}</p>
        )}
      </div>
    </div>
  );
}
