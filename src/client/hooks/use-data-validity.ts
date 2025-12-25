/**
 * useDataValidity Hook
 *
 * 数据完整性检测 Hook，用于检测基础数据和 Extended 数据的完整性
 */

import { useAuth } from "./use-auth";
import useSWR from "swr";
import { apiGet } from "@/lib/api-client";
import type { APIContracts } from "@/types";

export interface UseDataValidityReturn {
  /** 数据完整性状态 */
  data: APIContracts.DataValidity.Response["data"] | null;
  /** 加载状态 */
  isLoading: boolean;
  /** 错误信息 */
  error: Error | null;
  /** 手动刷新方法 */
  mutate: () => Promise<void>;
  /** 是否已认证 */
  isAuthenticated: boolean;
}

/**
 * 数据完整性检测 Hook
 *
 * 使用 SWR 调用数据完整性检测接口，提供数据状态
 * 配置：不自动刷新，仅在页面加载时自动获取一次
 */
export function useDataValidity(): UseDataValidityReturn {
  const { user, isAuthenticated } = useAuth();

  const {
    data,
    error,
    isLoading,
    mutate: swrMutate,
  } = useSWR<APIContracts.DataValidity.Response["data"]>(
    isAuthenticated && user?.id ? "/api/github/data/validity" : null,
    (url: string) => apiGet<APIContracts.DataValidity.Response>(url).then((res) => res.data),
    {
      revalidateOnFocus: false, // 避免焦点切换时重复检测
      refreshInterval: 0, // 不自动刷新
    }
  );

  const mutate = async () => {
    await swrMutate();
  };

  return {
    data: data ?? null,
    isLoading,
    error: error ?? null,
    mutate,
    isAuthenticated,
  };
}

