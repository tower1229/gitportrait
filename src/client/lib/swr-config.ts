/**
 * Global SWR Configuration
 *
 * Unified SWR configuration for all hooks to avoid duplicate requests
 * and provide consistent error handling across the application.
 */

import type { SWRConfiguration } from "swr";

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
 * Handles:
 * - HTTP error responses
 * - API error responses (success: false)
 * - JSON parsing errors
 */
export async function fetcher<T>(url: string): Promise<T> {
  const response = await fetch(url);

  if (!response.ok) {
    let errorMessage = `HTTP error! status: ${response.status}`;
    try {
      const errorData = (await response.json()) as {
        error?: string;
        message?: string;
      };
      if (errorData.error) {
        errorMessage = errorData.error;
      } else if (errorData.message) {
        errorMessage = errorData.message;
      }
    } catch {
      // If parsing fails, use default error message
    }
    throw new Error(errorMessage);
  }

  const data = (await response.json()) as {
    success?: boolean;
    error?: string;
    message?: string;
    data?: T;
  };

  // Handle API responses with success flag
  if (data.success === false) {
    throw new Error(data.error || data.message || "API request failed");
  }

  // Return data field if present, otherwise return full response
  return (data.data !== undefined ? data.data : data) as T;
}

/**
 * POST fetcher for mutations
 */
export async function postFetcher<T, B = unknown>(
  url: string,
  body?: B
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    let errorMessage = `HTTP error! status: ${response.status}`;
    try {
      const errorData = (await response.json()) as { error?: string };
      if (errorData.error) {
        errorMessage = errorData.error;
      }
    } catch {
      // Use default error message
    }
    throw new Error(errorMessage);
  }

  const data = (await response.json()) as {
    success?: boolean;
    error?: string;
    message?: string;
    data?: T;
  };
  if (data.success === false) {
    throw new Error(data.error || data.message || "API request failed");
  }

  return (data.data !== undefined ? data.data : data) as T;
}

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
