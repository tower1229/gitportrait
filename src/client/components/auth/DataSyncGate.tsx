/**
 * Blocks protected routes until basic GitHub data is valid.
 * Uses basicData.valid only — does NOT wait for extended data.
 */

import useSWR from "swr";
import { apiGet } from "@/lib/api-client";
import type { APIContracts } from "@/types";
import { useAuth } from "@/hooks/use-auth";
import { DataSyncLoading } from "./DataSyncLoading";
import { PrivateAccessReauthPanel } from "./PrivateAccessReauthPanel";

const POLL_INTERVAL_MS = 2500;

interface DataSyncGateProps {
  children: React.ReactNode;
}

export function DataSyncGate({ children }: DataSyncGateProps) {
  const { isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR<
    APIContracts.DataValidity.Response["data"]
  >(
    isAuthenticated ? "/api/github/data/validity" : null,
    (url: string) =>
      apiGet<APIContracts.DataValidity.Response["data"]>(url),
    {
      refreshInterval: (latestData) =>
        latestData?.basicData.valid ? 0 : POLL_INTERVAL_MS,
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

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base-100 px-4">
        <div className="text-center space-y-4">
          <p className="text-error">
            {error instanceof Error ? error.message : "Failed to check data status"}
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => mutate()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (data?.privateAccessStatus === "needs_reauth") {
    return <PrivateAccessReauthPanel />;
  }

  if (!data || !data.basicData.valid) {
    if (!data) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-base-100">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      );
    }

    return (
      <DataSyncLoading
        validity={data}
        onRefresh={async () => {
          await mutate();
        }}
      />
    );
  }

  return <>{children}</>;
}
