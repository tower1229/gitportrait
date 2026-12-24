import type { SWRConfiguration } from "swr";
import { apiGet } from "./api-client";

export const globalSWROptions: SWRConfiguration = {
  revalidateOnFocus: false,
  revalidateOnMount: true,
  revalidateOnReconnect: true,
  dedupingInterval: 30000,
  errorRetryInterval: 1000,
  errorRetryCount: 3,
  onError: (error: Error) => {
    console.error("[SWR] Fetch error:", error.message);
  },
};

export const fetcher = apiGet;

export const swrConfigs = {
  default: {
    ...globalSWROptions,
    refreshInterval: 0,
  } satisfies SWRConfiguration,
} as const;
