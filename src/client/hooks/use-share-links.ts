/**
 * Share Links Hook
 *
 * PRD-07: Manages share links list with revoke functionality.
 * Fetches user's share links and provides revoke action.
 */

import useSWR from "swr";
import { useCallback, useState } from "react";
import { useAuth } from "./use-auth";
import { apiGet, apiDelete } from "@/lib/api-client";
import toast from "react-hot-toast";

/**
 * Share link item from API
 */
export interface ShareLinkItem {
  id: string;
  linkToken: string;
  shareLink: string;
  templateType: string;
  backgroundId?: string;
  expiresAt: number;
  createdAt: number;
  backgroundUpdatedAt?: number;
  isActive: boolean;
}

/**
 * Share links response from API
 */
interface ShareLinksResponse {
  links: ShareLinkItem[];
  totalCount: number;
  activeCount: number;
}

/**
 * Hook return type
 */
interface UseShareLinksResult {
  links: ShareLinkItem[];
  totalCount: number;
  activeCount: number;
  isLoading: boolean;
  error: Error | null;
  revokeLink: (token: string) => Promise<boolean>;
  isRevoking: boolean;
  refresh: () => void;
  latestLink: ShareLinkItem | null;
}

/**
 * Calculate days left until expiration
 */
export function getDaysLeft(expiresAt: number): number {
  const diffMs = expiresAt - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Check if link is expiring soon (< 7 days)
 */
export function isExpiringSoon(expiresAt: number): boolean {
  return getDaysLeft(expiresAt) < 7;
}

/**
 * Hook to manage share links
 *
 * Features:
 * - Fetches share links list on mount (authenticated users only)
 * - Provides revokeLink action with confirmation
 * - Computes latestLink for quick actions
 */
export function useShareLinks(): UseShareLinksResult {
  const { user, isAuthenticated } = useAuth();
  const [isRevoking, setIsRevoking] = useState(false);

  const {
    data,
    error,
    isLoading,
    mutate,
  } = useSWR<ShareLinksResponse>(
    isAuthenticated && user?.id ? "/api/share/links" : null,
    (url) => apiGet<ShareLinksResponse>(url),
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
    }
  );

  /**
   * Revoke a share link by token
   */
  const revokeLink = useCallback(
    async (token: string): Promise<boolean> => {
      setIsRevoking(true);

      try {
        await apiDelete(`/api/share/${token}`);

        // Optimistic update: remove the link from cache
        if (data) {
          const updatedLinks = data.links.filter((link) => link.linkToken !== token);
          await mutate(
            {
              links: updatedLinks,
              totalCount: data.totalCount - 1,
              activeCount: data.activeCount - 1,
            },
            { revalidate: false }
          );
        }

        toast.success("Link revoked");
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to revoke";
        toast.error(message);
        return false;
      } finally {
        setIsRevoking(false);
      }
    },
    [data, mutate]
  );

  // Sort links by update time (backgroundUpdatedAt or createdAt) descending
  const sortedLinks = data?.links?.length
    ? [...data.links].sort((a, b) => {
        const aTime = a.backgroundUpdatedAt ?? a.createdAt;
        const bTime = b.backgroundUpdatedAt ?? b.createdAt;
        return bTime - aTime;
      })
    : [];

  // Compute latest link (most recently created)
  const latestLink = sortedLinks.length
    ? [...sortedLinks].sort((a, b) => b.createdAt - a.createdAt)[0]
    : null;

  return {
    links: sortedLinks,
    totalCount: data?.totalCount ?? 0,
    activeCount: data?.activeCount ?? 0,
    isLoading,
    error: error ?? null,
    revokeLink,
    isRevoking,
    refresh: () => mutate(),
    latestLink,
  };
}

