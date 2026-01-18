/**
 * MySpace Page
 *
 * PRD-07/PRD-08: User's personal growth hub - the login-only management center.
 * Displays:
 * - Impact: PV summary
 * - Manage: Share links and AI Portrait Manager (PRD-08)
 */

import { useCallback, useState, useEffect } from "react";
import { useAuth } from "../hooks/use-auth";
import { useShareLinks } from "../hooks/use-share-links";
import { usePortrait } from "../hooks/use-portrait";
import { useAIAnalysis } from "../hooks/use-ai-analysis";
import { apiGet, apiDelete } from "../lib/api-client";
import {
  ImpactSection,
  ManageSection,
  PortraitDetailDrawer,
  AnalysisManager,
  PortraitManager,
  AnalysisDetailDrawer,
  DynamicCoverManager,
} from "../components/my-space";
import { Link } from "react-router-dom";
import { LogIn } from "lucide-react";
import { usePortraitManagerStore } from "../stores/portrait-manager-store";
import { useAnalysisManagerStore } from "../stores/analysis-manager-store";
import type { AnalysisHistoryResponse } from "@/shared/types/ai/analysis";

export function MySpace() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const {
    links,
    isLoading: linksLoading,
    error: linksError,
    revokeLink,
    isRevoking,
    refresh: refreshLinks,
  } = useShareLinks();

  // AI Analysis hook
  const aiAnalysis = useAIAnalysis(isAuthenticated);
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisHistoryResponse | null>(null);
  const [analysisHistoryLoading, setAnalysisHistoryLoading] = useState(false);
  const [analysisHistoryError, setAnalysisHistoryError] = useState<string | null>(null);

  // Get filters from store
  const { statusFilter, timeRangeFilter } = useAnalysisManagerStore();

  // Fetch analysis history (with filters)
  useEffect(() => {
    if (!isAuthenticated) return;
    async function fetchAnalysisHistory() {
      try {
        setAnalysisHistoryLoading(true);
        // Build query parameters
        const params = new URLSearchParams();
        if (statusFilter !== "all") {
          params.set("status", statusFilter);
        }
        if (timeRangeFilter !== "all") {
          params.set("timeRange", timeRangeFilter);
        }
        const url = `/api/ai/analysis/history${params.toString() ? `?${params.toString()}` : ""}`;
        const history = await apiGet<AnalysisHistoryResponse>(url);
        setAnalysisHistory(history);
      } catch (err) {
        setAnalysisHistoryError(err instanceof Error ? err.message : "Failed to load analysis history");
      } finally {
        setAnalysisHistoryLoading(false);
      }
    }
    fetchAnalysisHistory();
  }, [isAuthenticated, statusFilter, timeRangeFilter]);

  const {
    history: portraits,
    historyLoading: portraitsLoading,
    historyError: portraitsError,
    refreshHistory: refreshPortraits,
    // PRD-08 新增
    quota,
    quotaLoading,
    deletePortrait,
    generateImage,
    canGenerate,
    isGenerating,
  } = usePortrait({
    fetchHistory: true,
    fetchQuota: true,
    enabled: isAuthenticated, // Only fetch when authenticated
  });

  // Debug: Log portraits data
  useEffect(() => {
    console.log("[MySpace] Auth state:", {
      isAuthenticated,
      authLoading,
      user: user?.id,
    });
    if (isAuthenticated) {
      console.log("[MySpace] Portraits data:", {
        portraits,
        portraitsLoading,
        portraitsError,
        portraitsCount: portraits?.length ?? 0,
      });
    }
  }, [isAuthenticated, authLoading, user?.id, portraits, portraitsLoading, portraitsError]);

  const { openDrawer } = usePortraitManagerStore();

  // Handle generate image from portraitId
  const handleGenerateImage = useCallback(
    async (portraitId: string): Promise<boolean> => {
      const result = await generateImage({ source: "portraitId", portraitId });
      return result !== null;
    },
    [generateImage]
  );

  // Handle open detail (Portrait)
  const handleOpenDetail = useCallback(
    (portraitId: string) => {
      openDrawer(portraitId);
    },
    [openDrawer]
  );

  // Handle open analysis detail
  const { openDrawer: openAnalysisDrawer } = useAnalysisManagerStore();
  const handleOpenAnalysisDetail = useCallback(
    (analysisId: string) => {
      openAnalysisDrawer(analysisId);
    },
    [openAnalysisDrawer]
  );

  // Handle delete analysis
  const handleDeleteAnalysis = useCallback(
    async (analysisId: string): Promise<boolean> => {
      if (!user?.id) return false;
      try {
        await apiDelete(`/api/ai/analysis/${analysisId}`);
        // Refresh history after deletion
        if (isAuthenticated) {
          const params = new URLSearchParams();
          if (statusFilter !== "all") {
            params.set("status", statusFilter);
          }
          if (timeRangeFilter !== "all") {
            params.set("timeRange", timeRangeFilter);
          }
          const url = `/api/ai/analysis/history${params.toString() ? `?${params.toString()}` : ""}`;
          const updatedHistory = await apiGet<AnalysisHistoryResponse>(url);
          setAnalysisHistory(updatedHistory);
        }
        return true;
      } catch (err) {
        console.error("Failed to delete analysis:", err);
        return false;
      }
    },
    [user?.id, isAuthenticated, statusFilter, timeRangeFilter]
  );

  // Loading state while checking auth
  if (authLoading) {
    return (
      <div data-theme="admin" className="min-h-screen bg-base-100">
        <div className="min-h-[60vh] flex items-center justify-center">
          <span className="loading loading-spinner loading-lg text-primary" />
        </div>
      </div>
    );
  }

  // Not authenticated - show login prompt
  if (!isAuthenticated) {
    return (
      <div data-theme="admin" className="min-h-screen bg-base-100">
        <div className="container mx-auto px-4 py-16">
          <div className="max-w-md mx-auto text-center">
            <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-base-200 flex items-center justify-center">
              <LogIn className="w-10 h-10 text-primary" />
            </div>
            <h1 className="text-2xl font-bold mb-4">Sign in to access My Space</h1>
            <p className="text-base-content/60 mb-6">
              My Space is your personal dashboard to manage your GitHub cards, track views, and more.
            </p>
            <Link to="/" className="btn btn-primary">
              Go to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          {user?.image && (
            <img
              src={user.image}
              alt={user.name || "User"}
              className="w-14 h-14 rounded-full"
            />
          )}
          <div>
            <h1 className="text-2xl font-bold">My Space</h1>
            <p className="text-base-content/60">
              Welcome back, {user?.name || "Developer"}
            </p>
          </div>
        </div>

        {/* Main Content - Vertical Stack */}
        <div className="space-y-6">
          {/* Impact Section - Stats Grid */}
          <ImpactSection
            links={links}
            linksLoading={linksLoading}
            linksError={linksError}
          />

          {/* Manage Section - Share Links Only */}
          <div id="manage">
            <ManageSection
              links={links}
              linksLoading={linksLoading}
              linksError={linksError}
              onRevokeLink={revokeLink}
              isRevoking={isRevoking}
              onRefreshLinks={refreshLinks}
            />
          </div>

          {/* AI Analysis Manager */}
          <div id="analysis">
            <AnalysisManager
              history={analysisHistory}
              historyLoading={analysisHistoryLoading}
              historyError={analysisHistoryError}
              onRefreshHistory={async () => {
                try {
                  setAnalysisHistoryLoading(true);
                  // Build query parameters with current filters
                  const params = new URLSearchParams();
                  if (statusFilter !== "all") {
                    params.set("status", statusFilter);
                  }
                  if (timeRangeFilter !== "all") {
                    params.set("timeRange", timeRangeFilter);
                  }
                  const url = `/api/ai/analysis/history${params.toString() ? `?${params.toString()}` : ""}`;
                  const history = await apiGet<AnalysisHistoryResponse>(url);
                  setAnalysisHistory(history);
                } catch (err) {
                  setAnalysisHistoryError(err instanceof Error ? err.message : "Failed to load");
                } finally {
                  setAnalysisHistoryLoading(false);
                }
              }}
              quota={{
                canAnalyze: aiAnalysis.status?.canRegenerate ?? false,
                lifetimeRemaining: 0, // TODO: Get from quota API
                monthlyRemaining: 0, // TODO: Get from quota API
                isPro: false, // TODO: Get from subscription
                displayText: "Analysis quota info",
                showUpgrade: false, // TODO: Get from quota API
              }}
              onViewDetail={handleOpenAnalysisDetail}
              onDelete={handleDeleteAnalysis}
            />
          </div>

          {/* AI Portrait Manager (PRD-08 - Independent Module) */}
          <div id="portrait">
            <PortraitManager
              portraits={portraits}
              isLoading={portraitsLoading}
              error={portraitsError}
              onRetry={refreshPortraits}
              quota={quota}
              quotaLoading={quotaLoading}
              onDelete={deletePortrait}
              onGenerateImage={handleGenerateImage}
              onOpenDetail={handleOpenDetail}
              canGenerate={canGenerate}
              isGenerating={isGenerating}
            />
          </div>

          {/* Dynamic Cover Manager */}
          <div id="dynamic-cover">
            <DynamicCoverManager />
          </div>
        </div>

        {/* Portrait Detail Drawer (PRD-08) */}
        <PortraitDetailDrawer />

        {/* Analysis Detail Drawer */}
        <AnalysisDetailDrawer />
      </div>
    </div>
  );
}
