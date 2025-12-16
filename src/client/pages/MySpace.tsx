/**
 * MySpace Page
 *
 * PRD-07: User's personal growth hub - the login-only management center.
 * Displays:
 * - Impact: PV summary
 * - Manage: Share links and AI portrait history
 * - Pinned: Featured AI portrait
 */

import { useAuth } from "../hooks/use-auth";
import { useShareLinks } from "../hooks/use-share-links";
import { usePortrait } from "../hooks/use-portrait";
import {
  ImpactSection,
  ManageSection,
  PinnedSection,
} from "../components/my-space";
import { Link } from "react-router-dom";
import { LogIn } from "lucide-react";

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
          {/* Pinned Portrait - Featured at top */}
          <PinnedSection
            pinnedPortrait={pinnedPortrait}
            isLoading={pinnedLoading}
            error={pinnedError}
          />

          {/* Impact Section - Stats Grid */}
          <ImpactSection
            links={links}
            linksLoading={linksLoading}
            linksError={linksError}
          />

          {/* Manage Section - Links & Portraits */}
          <div id="manage">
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
      </div>
    </div>
  );
}
