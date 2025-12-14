/**
 * MySpace Page
 *
 * PRD-07: User's personal growth hub - the login-only management center.
 * Displays:
 * - Today: Data refresh status and quick share actions
 * - Impact: PV summary and leaderboard snapshot
 * - Manage: Share links and AI portrait history
 * - Pinned: Featured AI portrait
 */

import { useAuth } from "../hooks/use-auth";
import { useSettings } from "../hooks/use-settings";
import { useShareStats } from "../hooks/use-share-stats";
import { useShareLinks } from "../hooks/use-share-links";
import { useLeaderboardMe } from "../hooks/use-leaderboard-me";
import { usePortrait } from "../hooks/use-portrait";
import {
  TodaySection,
  ImpactSection,
  ManageSection,
  PinnedSection,
} from "../components/my-space";
import { Link } from "react-router-dom";
import { LogIn, User } from "lucide-react";

export function MySpace() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  // Fetch all data in parallel
  const {
    settings,
    isLoading: settingsLoading,
    error: settingsError,
    refresh: refreshSettings,
  } = useSettings();

  const {
    totalPv,
    topLinks: pvTopLinks,
    isLoading: pvLoading,
    error: pvError,
    refresh: refreshPv,
  } = useShareStats();

  const {
    links,
    isLoading: linksLoading,
    error: linksError,
    revokeLink,
    isRevoking,
    refresh: refreshLinks,
    latestLink,
  } = useShareLinks();

  const {
    rank,
    grade,
    status: leaderboardStatus,
    isLoading: leaderboardLoading,
    error: leaderboardError,
    refresh: refreshLeaderboard,
  } = useLeaderboardMe();

  const {
    history: portraits,
    historyLoading: portraitsLoading,
    historyError: portraitsError,
    pinnedPortrait,
    pinnedLoading,
    pinnedError,
    pinPortrait,
    refreshHistory: refreshPortraits,
    refreshPinned,
  } = usePortrait({ fetchHistory: true, fetchPinned: true, fetchQuota: false });

  // Loading state while checking auth
  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  // Not authenticated - show login prompt
  if (!isAuthenticated) {
    return (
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
    );
  }

  return (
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
        {/* Pinned Portrait - Featured at top */}
        <PinnedSection
          pinnedPortrait={pinnedPortrait}
          isLoading={pinnedLoading}
          error={pinnedError}
        />

        {/* Today Section - Main Actions */}
        <TodaySection
          settings={settings}
          settingsLoading={settingsLoading}
          settingsError={settingsError}
          latestLink={latestLink}
          pinnedPortrait={pinnedPortrait}
          onRefreshSettings={refreshSettings}
        />

        {/* Impact Section - Stats Grid */}
        <ImpactSection
          totalPv={totalPv}
          topLinks={pvTopLinks}
          pvLoading={pvLoading}
          pvError={pvError ?? null}
          onRefreshPv={refreshPv}
          rank={rank}
          grade={grade}
          leaderboardStatus={leaderboardStatus}
          leaderboardLoading={leaderboardLoading}
          leaderboardError={leaderboardError}
          onRefreshLeaderboard={refreshLeaderboard}
        />

        {/* Manage Section - Links & Portraits */}
        <ManageSection
          links={links}
          linksLoading={linksLoading}
          linksError={linksError}
          onRevokeLink={revokeLink}
          isRevoking={isRevoking}
          onRefreshLinks={refreshLinks}
          portraits={portraits}
          portraitsLoading={portraitsLoading}
          portraitsError={portraitsError}
          onPinPortrait={pinPortrait}
          onRefreshPortraits={refreshPortraits}
        />
      </div>
    </div>
  );
}
