/**
 * useDynamicCover Hook
 *
 * Hook for managing Dynamic Cover functionality:
 * - Status fetching
 * - Task history management
 * - Polling for task status updates
 */

import { useCallback, useEffect, useRef } from "react";
import useSWR from "swr";
import { apiGet, apiPost, apiDelete } from "../lib/api-client";
import type {
  DynamicCoverStatusResponse,
  RenderingTasksResponse,
  RenderingTask,
} from "@/shared/types/api/responses";

/**
 * Hook return type
 */
export interface UseDynamicCoverReturn {
  // Status
  status: DynamicCoverStatusResponse["data"] | null;
  isLoading: boolean;
  error: string | null;

  // Tasks
  tasks: RenderingTask[];
  tasksLoading: boolean;
  tasksError: string | null;

  // Actions
  refetch: () => void;
  refetchTasks: () => void;
  revoke: () => Promise<boolean>;
  rerender: () => Promise<{ success: boolean; error?: string }>;
}

/**
 * useDynamicCover Hook
 *
 * @param enabled - Whether to enable auto-fetching
 * @param pollingInterval - Polling interval while rendering (ms)
 */
export function useDynamicCover(
  enabled: boolean = true,
  pollingInterval: number = 5000
): UseDynamicCoverReturn {
  // Fetch status
  const {
    data: statusData,
    error: statusError,
    mutate: refetchStatus,
    isLoading: statusLoading,
  } = useSWR<DynamicCoverStatusResponse["data"]>(
    enabled ? "/api/dynamic-cover/status" : null,
    async (url: string) => {
      // apiGet already extracts the 'data' field from the response
      return await apiGet<DynamicCoverStatusResponse["data"]>(url);
    },
    {
      // Disable SWR auto polling, use custom recursive polling
      refreshInterval: 0,
      revalidateOnFocus: true,
    }
  );

  // Fetch tasks
  const {
    data: tasksData,
    error: tasksError,
    mutate: refetchTasks,
    isLoading: tasksLoading,
  } = useSWR<RenderingTasksResponse["data"]>(
    enabled ? "/api/dynamic-cover/tasks?limit=20" : null,
    async (url: string) => {
      // apiGet already extracts the 'data' field from the response
      return await apiGet<RenderingTasksResponse["data"]>(url);
    },
    {
      refreshInterval: 0,
      revalidateOnFocus: true,
    }
  );

  // Check if there are pending/rendering tasks
  const hasActiveTasks =
    tasksData?.tasks.some(
      (task) => task.status === "pending" || task.status === "rendering"
    ) ?? false;

  // Use ref to save latest polling state, avoid closure issues
  const hasActiveTasksRef = useRef(false);

  // Update ref when tasks change
  useEffect(() => {
    hasActiveTasksRef.current = hasActiveTasks;
  }, [hasActiveTasks]);

  // Custom polling: poll tasks when there are active tasks
  useEffect(() => {
    if (!enabled || !hasActiveTasks) {
      return;
    }

    let isCancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (isCancelled) return;

      try {
        // Trigger SWR refetch
        await refetchTasks();
        // After request completes, wait for interval then check if should continue
        if (!isCancelled && hasActiveTasksRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      } catch (err) {
        console.error("[useDynamicCover] Polling error:", err);
        // Continue polling even on error (using ref to check latest state)
        if (!isCancelled && hasActiveTasksRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      }
    };

    // Start polling
    poll();

    // Cleanup function: clear timeout on unmount
    return () => {
      isCancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [enabled, hasActiveTasks, pollingInterval, refetchTasks]);

  // Revoke dynamic cover
  const revoke = useCallback(async (): Promise<boolean> => {
    try {
      await apiDelete("/api/dynamic-cover/revoke");
      await refetchStatus();
      return true;
    } catch (error) {
      console.error("[useDynamicCover] Revoke failed:", error);
      return false;
    }
  }, [refetchStatus]);

  // Re-render dynamic cover (create new task)
  const rerender = useCallback(async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    try {
      // Get current status to get shareLinkId
      // apiGet already extracts the 'data' field from the response
      const statusData = await apiGet<DynamicCoverStatusResponse["data"]>(
        "/api/dynamic-cover/status"
      );

      if (!statusData.isActive || !statusData.shareLink) {
        return {
          success: false,
          error: "No active dynamic cover to re-render",
        };
      }

      // Create new rendering task using share link token
      await apiPost("/api/dynamic-cover/set", {
        linkToken: statusData.shareLink.linkToken,
      });

      // Refresh tasks to show new task
      await refetchTasks();
      return { success: true };
    } catch (error) {
      console.error("[useDynamicCover] Re-render failed:", error);
      const errorMessage =
        error instanceof Error ? error.message : "Failed to start re-rendering";
      return {
        success: false,
        error: errorMessage,
      };
    }
  }, [refetchTasks]);

  return {
    status: statusData ?? null,
    isLoading: statusLoading,
    error: statusError?.message ?? null,
    tasks: tasksData?.tasks ?? [],
    tasksLoading,
    tasksError: tasksError?.message ?? null,
    refetch: refetchStatus,
    refetchTasks,
    revoke,
    rerender,
  };
}
