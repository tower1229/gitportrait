/**
 * Blocks Pro AI routes until extended GitHub data is valid.
 */

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import useSWR from "swr";
import { apiGet } from "@/lib/api-client";
import type { APIContracts } from "@/types";
import { useAuth } from "@/hooks/use-auth";
import { PrivateAccessReauthPanel } from "./PrivateAccessReauthPanel";

const POLL_INTERVAL_MS = 2500;

interface ExtendedDataGateProps {
  children: React.ReactNode;
}

export function ExtendedDataGate({ children }: ExtendedDataGateProps) {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();

  const { data, isLoading } = useSWR<
    APIContracts.DataValidity.Response["data"]
  >(
    isAuthenticated ? "/api/github/data/validity" : null,
    (url: string) =>
      apiGet<APIContracts.DataValidity.Response["data"]>(url),
    {
      refreshInterval: (latestData) =>
        latestData?.extendedData.valid ? 0 : POLL_INTERVAL_MS,
      revalidateOnFocus: true,
    }
  );

  if (isLoading && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base-100">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  if (data?.privateAccessStatus === "needs_reauth") {
    return <PrivateAccessReauthPanel />;
  }

  if (!data?.extendedData.valid) {
    const isUpdating = data?.extendedData.updateStatus === "updating";

    return (
      <div className="min-h-screen bg-base-100 flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-2xl font-bold">
            {t("extendedDataGate.title", "Preparing AI data")}
          </h1>
          <p className="text-base-content/60">
            {isUpdating
              ? t(
                  "extendedDataGate.updating",
                  "Extended GitHub data is syncing. This usually takes 1–2 minutes."
                )
              : t(
                  "extendedDataGate.pending",
                  "Extended data is not ready yet. Please wait or retry from Settings."
                )}
          </p>
          <Link to="/my-space" className="btn btn-primary btn-sm">
            {t("nav.mySpace", "My Space")}
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
