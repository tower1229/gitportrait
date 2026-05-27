import { useState, useEffect, useCallback } from "react";
import { useAuth } from "./use-auth";
import useSWR from "swr";
import { apiGet, apiPost, isNeedsReauthApiError } from "@/lib/api-client";
import type { GitHubExtendedData } from "@/types";

// 常量定义
const EXPIRY_DURATION = 24 * 60 * 60 * 1000; // 24小时后过期
const STATUS_CHECK_DELAY = 2000; // 2秒后重新检查状态

// API response type for extended data
interface ExtendedDataResponse {
  data: GitHubExtendedData | null;
}

export interface ExtendedDataStatus {
  exists: boolean;
  expired: boolean;
  needsUpdate: boolean;
  updateStatus?: "idle" | "updating" | "completed" | "failed";
  lastFetchedAt?: number;
  expiresAt?: number;
  errorMessage?: string;
}

// POST 响应类型定义
interface ExtendedDataPostResponse {
  success: boolean;
  message?: string;
  error?: string;
}

// 类型守卫函数
function isExtendedDataPostResponse(
  data: unknown
): data is ExtendedDataPostResponse {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as any).success === "boolean"
  );
}

export interface UseExtendedDataReturn {
  // 状态管理相关
  status: ExtendedDataStatus | null;
  isLoading: boolean;
  error: string | null;
  needsReauth: boolean;
  triggerUpdate: () => Promise<void>;
  checkStatus: () => Promise<void>;
  isUpdating: boolean;

  // 数据获取相关
  data: GitHubExtendedData | null;
  refresh: () => Promise<any>;
  isAuthenticated: boolean;
}

/**
 * 统一的扩展数据管理 Hook
 */
export function useExtendedData(): UseExtendedDataReturn {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [status, setStatus] = useState<ExtendedDataStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // 使用 SWR 获取扩展数据内容
  // 注意：apiGet 会自动解包 API 响应中的 data 字段，
  // 所以这里直接返回 GitHubExtendedData 类型
  const {
    data: extendedData,
    error: swrError,
    isLoading: swrLoading,
    mutate,
  } = useSWR<GitHubExtendedData | null>(
    isAuthenticated && user?.id ? "/api/github/extended" : null,
    (url: string) => apiGet<GitHubExtendedData>(url),
    {
      revalidateOnFocus: false,
      refreshInterval: 0,
    }
  );

  // 从 SWR 数据中提取状态信息
  const extractStatusFromData = useCallback(
    (data: GitHubExtendedData | null): ExtendedDataStatus | null => {
      if (!data) {
        return {
          exists: false,
          expired: true,
          needsUpdate: true,
          updateStatus: "idle",
        };
      }

      const lastFetchedAt = data.fetchedAt;
      const now = Date.now();
      const expired = now - lastFetchedAt > EXPIRY_DURATION;

      return {
        exists: true,
        expired,
        needsUpdate: expired,
        updateStatus: "completed",
        lastFetchedAt,
        expiresAt: lastFetchedAt + EXPIRY_DURATION,
      };
    },
    []
  );

  // 当 SWR 数据变化时，更新状态
  useEffect(() => {
    const newStatus = extractStatusFromData(extendedData || null);
    setStatus(newStatus);
  }, [extendedData, extractStatusFromData]);

  // 检查扩展数据状态
  const checkStatus = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      return;
    }

    if (isLoading) {
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      await mutate();
    } catch (err) {
      console.error("Failed to check extended data status:", err);
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, [user, isAuthenticated, mutate, isLoading]);

  // 触发扩展数据更新
  const triggerUpdate = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      throw new Error("User not authenticated");
    }

    if (isUpdating) {
      throw new Error("Update already in progress");
    }

    try {
      setIsLoading(true);
      setIsUpdating(true);
      setError(null);

      console.log(`🚀 [useExtendedData] Triggering update for user ${user.id}`);

      setStatus((prev) =>
        prev ? { ...prev, updateStatus: "updating" } : null
      );

      await apiPost<ExtendedDataPostResponse>("/api/github/extended");

      console.log(`✅ [useExtendedData] Update triggered successfully`);

      try {
        await mutate();
        setTimeout(() => {
          checkStatus();
        }, STATUS_CHECK_DELAY);
      } catch (mutateError) {
        console.error("Failed to refresh data after update:", mutateError);
        setStatus((prev) =>
          prev ? { ...prev, updateStatus: "failed" } : null
        );
        throw new Error("Update completed but failed to refresh data");
      }
    } catch (err) {
      console.error("Failed to trigger extended data update:", err);
      if (!isNeedsReauthApiError(err)) {
        setError(err instanceof Error ? err.message : "Unknown error");
      }
      setStatus((prev) => (prev ? { ...prev, updateStatus: "failed" } : null));
      throw err;
    } finally {
      setIsLoading(false);
      setIsUpdating(false);
    }
  }, [user, isAuthenticated, checkStatus, mutate, isUpdating]);

  const needsReauth =
    isNeedsReauthApiError(swrError) || isNeedsReauthApiError(error);

  return {
    status,
    isLoading: isLoading || swrLoading || authLoading,
    error: needsReauth
      ? null
      : error || swrError?.message || null,
    needsReauth,
    triggerUpdate,
    checkStatus,
    data: extendedData || null,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
    isUpdating,
  };
}

/**
 * 简化版本的 Hook，只负责自动触发
 */
export function useAutoTriggerExtendedData() {
  const { user, isAuthenticated } = useAuth();
  const [hasTriggered, setHasTriggered] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user?.id && !hasTriggered && !isTriggering) {
      console.log(
        `🚀 [AutoTrigger] Starting extended data fetch for user ${user.id}`
      );

      setHasTriggered(true);
      setIsTriggering(true);

      apiPost<ExtendedDataPostResponse>("/api/github/extended")
        .then(() => {
          console.log(
            `✅ [AutoTrigger] Extended data fetch triggered successfully`
          );
        })
        .catch((error) => {
          console.error(
            `❌ [AutoTrigger] Error triggering extended data fetch:`,
            error
          );
          setHasTriggered(false);
        })
        .finally(() => {
          setIsTriggering(false);
        });
    }
  }, [user, isAuthenticated, hasTriggered, isTriggering]);

  return { hasTriggered, isTriggering };
}
