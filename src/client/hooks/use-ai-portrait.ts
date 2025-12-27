/**
 * useAIPortrait Hook
 *
 * Hook for managing AI Portrait state and operations.
 * Handles status fetching, triggering generation, and polling.
 */

import useSWR from "swr";
import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { apiGet, apiPost } from "../lib/api-client";
import type {
  PortraitStatusResponse,
  PortraitDetailResponse,
  PortraitAPIResult,
} from "@/shared/types/ai/portrait";

/**
 * Portrait 状态类型
 */
export interface PortraitStatus {
  status: PortraitStatusResponse["status"]; // 向后兼容字段
  analysisStatus?: PortraitStatusResponse["analysisStatus"]; // AI生图功能独立化改造：分析状态
  stage?: PortraitStatusResponse["stage"];
  portraitId?: string;
  finalText?: string;
  imageUrl?: string; // 已生成的图片 URL（从 getStatus 获取）
  error?: string;
  canRegenerate: boolean;
  analysisDataVersion?: string | null; // PRD: AI分析配额优化与数据版本提示
}

/**
 * Portrait 详情类型
 */
export interface PortraitDetail extends PortraitDetailResponse {}

/**
 * Hook 返回类型
 */
export interface UseAIPortraitReturn {
  // 状态数据
  status: PortraitStatus | null;
  detail: PortraitDetail | null;
  result: PortraitAPIResult | null;
  error: string | null;

  // 状态标识
  isLoading: boolean;
  isGenerating: boolean;
  isTriggering: boolean;

  // 操作方法
  trigger: (
    userData: any,
    extendedData: any,
    reason?: "data_refresh" | "manual",
    locale?: "en" | "zh"
  ) => Promise<void>;
  refetch: () => void;
  fetchDetail: () => Promise<void>;
}

/**
 * useAIPortrait Hook
 *
 * @param enabled - 是否启用自动获取
 * @param pollingInterval - 生成中时的轮询间隔（毫秒）
 */
export function useAIPortrait(
  enabled: boolean = true,
  pollingInterval: number = 5000
): UseAIPortraitReturn {
  const [isTriggering, setIsTriggering] = useState(false);
  const [detail, setDetail] = useState<PortraitDetail | null>(null);
  const [isGeneratingState, setIsGeneratingState] = useState(false);
  // 跟踪已获取详情的 portraitId，避免重复获取
  const [fetchedPortraitId, setFetchedPortraitId] = useState<string | null>(null);
  // 使用 ref 保存最新的生成状态，避免闭包问题
  const isGeneratingStateRef = useRef(false);

  // 获取状态
  const {
    data: statusData,
    error: statusError,
    mutate: refetch,
    isLoading,
  } = useSWR<PortraitStatus>(
    enabled ? "/api/ai/portrait/status" : null,
    async (url: string) => {
      const response = await apiGet<PortraitStatusResponse>(url);
      const status: PortraitStatus = {
        status: response.status, // 向后兼容
        analysisStatus: response.analysisStatus ?? null, // AI生图功能独立化改造：分析状态
        stage: response.stage,
        portraitId: response.portraitId,
        finalText: response.finalText,
        imageUrl: response.imageUrl, // 包含已生成的图片 URL（如果有）
        error: response.error,
        canRegenerate: response.canRegenerate ?? false,
        analysisDataVersion: response.analysisDataVersion ?? null,
      };
      // 更新生成状态用于轮询控制
      const isGenerating = status.status === "generating";
      setIsGeneratingState(isGenerating);
      isGeneratingStateRef.current = isGenerating;
      return status;
    },
    {
      // 禁用 SWR 的自动轮询，改用自定义递归轮询
      refreshInterval: 0,
      revalidateOnFocus: true,
    }
  );

  // 自定义轮询：上一次请求完成后再等待 5s 发起下一次
  useEffect(() => {
    if (!enabled || !isGeneratingState) {
      return;
    }

    let isCancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (isCancelled) return;

      try {
        // 触发 SWR 重新验证
        await refetch();
        // 请求完成后，等待指定间隔再发起下一次（使用 ref 获取最新状态）
        if (!isCancelled && isGeneratingStateRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      } catch (err) {
        console.error("[useAIPortrait] Polling error:", err);
        // 即使出错也继续轮询（使用 ref 获取最新状态）
        if (!isCancelled && isGeneratingStateRef.current) {
          timeoutId = setTimeout(poll, pollingInterval);
        }
      }
    };

    // 开始轮询
    poll();

    return () => {
      isCancelled = true;
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, [enabled, isGeneratingState, pollingInterval, refetch]);

  // 触发生成
  const trigger = useCallback(
    async (
      userData: any,
      extendedData: any,
      reason: "data_refresh" | "manual" = "data_refresh",
      locale: "en" | "zh" = "en"
    ) => {
      setIsTriggering(true);
      // 重置 fetchedPortraitId，确保新生成完成后会获取新的 detail
      setFetchedPortraitId(null);

      try {
        await apiPost<{ status: string; portraitId: string }>(
          "/api/ai/portrait/trigger",
          {
            userData,
            extendedData,
            reason,
            locale,
          }
        );

        // 触发后立即刷新状态
        await refetch();
      } catch (error) {
        console.error("[useAIPortrait] Trigger failed:", error);
        throw error;
      } finally {
        setIsTriggering(false);
      }
    },
    [refetch]
  );

  // 获取详情
  const fetchDetail = useCallback(async (portraitId?: string) => {
    if (!portraitId) {
      console.error("[useAIPortrait] fetchDetail called without portraitId");
      return;
    }
    try {
      const response = await apiGet<PortraitDetailResponse>(
        `/api/ai/portrait/detail/${portraitId}`
      );
      setDetail(response);
      // 记录已获取详情的 portraitId
      setFetchedPortraitId(portraitId);
    } catch (error) {
      console.error("[useAIPortrait] Fetch detail failed:", error);
    }
  }, []);

  // 当状态变为 done 且 portraitId 变化时自动获取详情
  useEffect(() => {
    const currentPortraitId = statusData?.portraitId;
    if (
      statusData?.status === "done" &&
      currentPortraitId &&
      currentPortraitId !== fetchedPortraitId
    ) {
      console.log(
        `[useAIPortrait] Status changed to done, fetching detail for portrait: ${currentPortraitId}`
      );
      fetchDetail(currentPortraitId);
    }
  }, [statusData?.status, statusData?.portraitId, fetchedPortraitId, fetchDetail]);

  // 从状态或详情中提取结果
  const result: PortraitAPIResult | null = detail?.result || null;

  // 计算派生状态
  const isGenerating = useMemo(
    () => statusData?.status === "generating",
    [statusData?.status]
  );
  const error = statusError?.message || statusData?.error || null;

  return {
    status: statusData || null,
    detail,
    result,
    error,
    isLoading,
    isGenerating,
    isTriggering,
    trigger,
    refetch,
    fetchDetail,
  };
}

export default useAIPortrait;

