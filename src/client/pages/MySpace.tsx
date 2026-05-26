/**
 * MySpace Page
 *
 * PRD-07/PRD-08: User's personal growth hub - the login-only management center.
 * Displays:
 * - Impact: PV summary
 * - Manage: Share links and AI Portrait Manager (PRD-08)
 */

import { useCallback, useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../hooks/use-auth";
import { useShareLinks } from "../hooks/use-share-links";
import { usePortrait } from "../hooks/use-portrait";
import { useSubscription } from "../hooks/use-subscription";
import { useQuota } from "../hooks/use-quota";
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
import { usePortraitManagerStore } from "../stores/portrait-manager-store";
import { useAnalysisManagerStore } from "../stores/analysis-manager-store";
import type { AnalysisHistoryResponse } from "@/shared/types/ai/analysis";
import { PageHeader } from "../components/admin/PageHeader";
import { PageStateLoading, PageStateAuthRequired } from "../components/admin/PageState";

export function MySpace() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { isPro } = useSubscription();
  const { quota: quotaData } = useQuota();
  const { t } = useTranslation();

  const {
    links,
    isLoading: linksLoading,
    error: linksError,
    revokeLink,
    isRevoking,
    refresh: refreshLinks,
  } = useShareLinks();

  // AI Analysis history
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
    return <PageStateLoading />;
  }

  // Not authenticated - show login prompt
  if (!isAuthenticated) {
    return (
      <PageStateAuthRequired 
        title="Sign in to access My Space"
        message="My Space is your personal dashboard to manage your GitHub cards, track views, and more."
      />
    );
  }

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 font-sans">
      <div className="max-w-4xl mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <PageHeader 
          title="My Space" 
          subtitle={`Welcome back, ${user?.name || "Developer"}`} 
          avatar={user?.image || undefined}
          align="left"
        />

        <div className="mt-6">
          <Link to="/git-card" className="btn btn-primary btn-lg">
            {t("cta.createCard", "Create Your Card")}
          </Link>
        </div>

        {/* Main Content - Vertical Stack */}
        <div className="space-y-12">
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
                canAnalyze: quotaData?.aiAnalysis.canAnalyze ?? false,
                lifetimeRemaining: quotaData?.aiAnalysis.lifetimeRemaining ?? 0,
                monthlyRemaining: quotaData?.aiAnalysis.monthlyRemaining ?? 0,
                isPro,
                displayText: isPro
                  ? `${quotaData?.aiAnalysis.lifetimeRemaining ?? 0} remaining`
                  : t("analysis.mySpace.proOnly", "Pro feature"),
                showUpgrade: !isPro,
              }}
              isPro={isPro}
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
              canGenerate={canGenerate && isPro}
              isGenerating={isGenerating}
              isPro={isPro}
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
