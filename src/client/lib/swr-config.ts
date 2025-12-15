/**
 * Global SWR Configuration
 *
 * Unified SWR configuration for all hooks to avoid duplicate requests
 * and provide consistent error handling across the application.
 *
 * Uses api-client.ts for type-safe fetch operations.
 */

import type { SWRConfiguration } from "swr";
import { apiGet, apiPost } from "./api-client";

/**
 * Global SWR options shared by all configurations
 */
export const globalSWROptions: SWRConfiguration = {
  // Disable revalidation on window focus to avoid unnecessary requests
  revalidateOnFocus: false,
  // Revalidate when component mounts
  revalidateOnMount: true,
  // Revalidate when network reconnects
  revalidateOnReconnect: true,
  // 30 second deduplication interval to avoid duplicate requests
  dedupingInterval: 30000,
  // Error retry interval (1 second)
  errorRetryInterval: 1000,
  // Maximum error retry attempts
  errorRetryCount: 3,
  // Global error handler
  onError: (error: Error) => {
    console.error("[SWR] Fetch error:", error.message);
  },
};

/**
 * Standard fetcher function for SWR hooks
 *
 * Reuses apiGet from api-client for type-safe, consistent error handling.
 */
export const fetcher = apiGet;

/**
 * POST fetcher for mutations
 *
 * Reuses apiPost from api-client for type-safe, consistent error handling.
 */
export const postFetcher = apiPost;

/**
 * Specialized SWR configurations for different data types
 */
export const swrConfigs = {
  /**
   * GitHub data - refreshes every 10 minutes
   */
  github: {
    ...globalSWROptions,
    refreshInterval: 10 * 60 * 1000, // 10 minutes
  } satisfies SWRConfiguration,

  /**
   * Extended data - no auto refresh to avoid infinite retries
   */
  extended: {
    ...globalSWROptions,
    refreshInterval: 0, // Disabled
    errorRetryCount: 2, // Fewer retries
  } satisfies SWRConfiguration,

  /**
   * AI stats - refreshes every 5 minutes
   */
  aiStats: {
    ...globalSWROptions,
    refreshInterval: 5 * 60 * 1000, // 5 minutes
  } satisfies SWRConfiguration,

  /**
   * Share statistics - refreshes every 5 minutes
   */
  shareStats: {
    ...globalSWROptions,
    refreshInterval: 5 * 60 * 1000, // 5 minutes
  } satisfies SWRConfiguration,

  /**
   * Subscription data - refreshes every 5 minutes
   */
  subscription: {
    ...globalSWROptions,
    refreshInterval: 5 * 60 * 1000, // 5 minutes
  } satisfies SWRConfiguration,

  /**
   * Analytics data - refreshes every 30 minutes
   */
  analytics: {
    ...globalSWROptions,
    refreshInterval: 30 * 60 * 1000, // 30 minutes
  } satisfies SWRConfiguration,

  /**
   * Default config - no auto refresh
   */
  default: {
    ...globalSWROptions,
    refreshInterval: 0,
  } satisfies SWRConfiguration,

  /**
   * Settings data - no auto refresh, revalidate on focus
   * PRD-02: User settings should persist and reflect server state
   */
  settings: {
    ...globalSWROptions,
    refreshInterval: 0,
    revalidateOnFocus: true,
  } satisfies SWRConfiguration,
} as const;
