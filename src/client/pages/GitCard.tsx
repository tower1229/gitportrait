
import { useEffect, Suspense, useState, useCallback, useRef, lazy } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Link } from "react-router-dom";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "../hooks/use-auth";
import Loading from "../components/loading";
import { Navbar } from "../components/layout";
import { ProfileStatisticsPage } from "../components/cards/ProfileStatisticsPage";
import { useBackgroundStore, useShareLinksStore, generateShareLink, loadShareLinks } from "@/stores";
import type { CompleteUserResponse } from "@/types";

// Template types
const TEMPLATE_TYPES = [
  "contribute",
  "linktree",
  "flomo",
  "multidimension",
  "activity",
  "dimension",
  "statistics",
] as const;

type TemplateType = (typeof TEMPLATE_TYPES)[number];

function isValidTemplateType(value: string): value is TemplateType {
  return TEMPLATE_TYPES.includes(value as TemplateType);
}

// Dynamic imports with loading fallbacks
const ProfileContributePage = lazy(
  () => import("../components/cards/ProfileContributePage").then((mod) => ({
    default: mod.ProfileContributePage,
  }))
);

const ProfileLinktreePage = lazy(
  () => import("../components/cards/ProfileLinktreePage").then((mod) => ({
    default: mod.ProfileLinktreePage,
  }))
);

const ProfileFlomoPage = lazy(
  () => import("../components/cards/ProfileFlomoPage").then((mod) => ({
    default: mod.ProfileFlomoPage,
  }))
);

const ProfileMultiDimensionPage = lazy(
  () => import("../components/cards/ProfileMultidimensionPage").then((mod) => ({
    default: mod.ProfileMultiDimensionPage,
  }))
);

const ProfileActivityPage = lazy(
  () => import("../components/cards/ProfileActivityPage").then((mod) => ({
    default: mod.ProfileActivityPage,
  }))
);

const ProfileDimensionPage = lazy(
  () => import("../components/cards/ProfileDimensionPage").then((mod) => ({
    default: mod.ProfileDimensionPage,
  }))
);

// Template mapping
const templates: Record<TemplateType, React.LazyExoticComponent<React.ComponentType<any>>> = {
  contribute: ProfileContributePage,
  linktree: ProfileLinktreePage,
  flomo: ProfileFlomoPage,
  multidimension: ProfileMultiDimensionPage,
  activity: ProfileActivityPage,
  dimension: ProfileDimensionPage,
  statistics: lazy(() => Promise.resolve({ default: ProfileStatisticsPage })),
};

function GitCardContent() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isDownloading, setIsDownloading] = useState(false);
  const [userData, setUserData] = useState<CompleteUserResponse | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);

  // Get template from URL params
  const template = searchParams.get("template") || "linktree";
  const templateType = isValidTemplateType(template) ? template : "linktree";
  const SelectedComponent = templates[templateType];

  // Use Zustand stores for background and share links - per template
  // Subscribe directly to the specific template's background to trigger re-render on changes
  const backgroundId = useBackgroundStore((state) => state.backgrounds[templateType] ?? null);
  const getShareLink = useShareLinksStore((state) => state.getShareLink);
  const shareLinkLoading = useShareLinksStore((state) => state.isLoading);

  // Get share link for current template
  const shareLink = getShareLink(templateType);

  // Ref to track if share link generation was attempted for current template
  const shareLinkAttemptedRef = useRef<string | null>(null);
  // Ref to track if share links loading was attempted
  const shareLinksLoadAttemptedRef = useRef<boolean>(false);

  // Callback for download state change
  const handleDownloadStateChange = useCallback((downloading: boolean) => {
    setIsDownloading(downloading);
  }, []);

  // Fetch user data
  const fetchUserData = useCallback(async () => {
    try {
      setIsLoading(true);
      const result = await apiGet<CompleteUserResponse>("/api/github/data");
      if (result?.userData) {
        console.log("result", result);
        setUserData(result);
      } else {
        console.error("Error in API response: no userData");
      }
    } catch (error: unknown) {
      console.error("Error fetching user data:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Handle auth and data fetching
  useEffect(() => {
    if (import.meta.env.DEV) {
      console.log("🔧 [DEV] Git Card page - Auth status:", {
        authLoading,
        isAuthenticated,
        hasUserData: !!userData,
        username: user?.username,
      });
    }

    // Redirect if not authenticated
    if (!authLoading && !isAuthenticated) {
      if (import.meta.env.DEV) {
        console.log("🔧 [DEV] Git Card page - Redirecting to home (unauthenticated)");
      }
      navigate("/");
      return;
    }

    // Fetch data when authenticated
    if (isAuthenticated && !userData) {
      fetchUserData();
    }
  }, [authLoading, isAuthenticated, user, userData, navigate, fetchUserData]);

  // Load share links when authenticated (only once)
  useEffect(() => {
    if (isAuthenticated && !shareLinkLoading && !shareLinksLoadAttemptedRef.current) {
      // Try loading share links from API
      shareLinksLoadAttemptedRef.current = true;
      loadShareLinks().catch((error) => {
        console.error("Failed to load share links:", error);
        // Reset flag on error so we can retry if needed
        shareLinksLoadAttemptedRef.current = false;
        // Continue with fallback logic - allow creating new link
      });
    }
  }, [isAuthenticated, shareLinkLoading]);

  // Handle share link and background initialization
  // Key behaviors:
  // 1. Wait for share links to load from API
  // 2. If existing share link has backgroundId, use it
  // 3. Only create new link if no existing link
  // 4. Don't regenerate when backgroundId changes (Change Background)
  useEffect(() => {
    if (import.meta.env.DEV) {
      console.log("🔗 [DEV] Share link check:", {
        isAuthenticated,
        backgroundId,
        shareLinkLoading,
        hasShareLink: !!shareLink,
        shareLinkBackgroundId: shareLink?.backgroundId,
        shareLinkTemplateType: shareLink?.templateType,
        currentTemplateType: templateType,
        attemptedRef: shareLinkAttemptedRef.current,
      });
    }

    // Wait for share links to finish loading
    if (shareLinkLoading) {
      return;
    }

    // Get current template's share link
    const currentShareLink = getShareLink(templateType);

    // If existing share link has backgroundId, use it
    if (currentShareLink?.backgroundId) {
      const setBackgroundId = useBackgroundStore.getState().setBackgroundId;
      const currentBgId = useBackgroundStore.getState().backgrounds[templateType];

      // Only update if different (avoid unnecessary updates)
      if (currentBgId !== currentShareLink.backgroundId) {
        if (import.meta.env.DEV) {
          console.log("🔗 [DEV] Using existing share link backgroundId:", currentShareLink.backgroundId);
        }
        setBackgroundId(templateType, currentShareLink.backgroundId);
      }
      // Don't call generateShareLink - link already exists
      return;
    }

    // If no share link exists, wait for backgroundId then create new link
    const hasValidBackgroundId = backgroundId && !backgroundId.startsWith("refresh-");
    const needsShareLink = !currentShareLink;
    const notAttemptedYet = shareLinkAttemptedRef.current !== templateType;

    const shouldGenerateLink =
      isAuthenticated &&
      hasValidBackgroundId &&
      !shareLinkLoading &&
      notAttemptedYet &&
      needsShareLink;

    if (shouldGenerateLink) {
      shareLinkAttemptedRef.current = templateType; // Mark as attempted BEFORE async call

      if (import.meta.env.DEV) {
        console.log("🔗 [DEV] Generating new share link for template:", templateType, "backgroundId:", backgroundId);
      }

      generateShareLink(templateType, backgroundId).catch((error) => {
        console.error("Failed to generate share link:", error);
        // Reset attempt on error so user can retry
        shareLinkAttemptedRef.current = null;
      });
    }
  }, [isAuthenticated, backgroundId, shareLinkLoading, shareLink, templateType, getShareLink]);

  // Reset attempt ref when templateType changes
  useEffect(() => {
    shareLinkAttemptedRef.current = null;
  }, [templateType]);

  // Loading state
  if (authLoading || (isAuthenticated && (isLoading || !userData))) {
    return <Loading />;
  }

  // Render main content
  return user?.username ? (
    <div className="min-h-screen bg-base-100 text-base-content">
      {/* Hide Navbar during download/screenshot mode */}
      {!isDownloading && <Navbar />}
      <Suspense fallback={<Loading />}>
        <SelectedComponent
          username={user.username}
          onDownloadStateChange={handleDownloadStateChange}
          sharedData={userData}
          backgroundId={backgroundId}
          templateType={templateType}
        />
      </Suspense>
    </div>
  ) : (
    <div className="min-h-screen bg-base-100 text-base-content">
      <Navbar />
      <div className="container mx-auto py-16 px-4">
        <div className="mx-auto max-w-md text-center">
          <h2 className="font-bold mb-4 text-3xl">Login Required</h2>
          <p className="mb-8 text-base-content/70">
            You need to sign in with GitHub to access this page.
          </p>
          <Link to="/">
            <button className="btn bg-primary">Go Back to Home</button>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function GitCardPage() {
  return (
    <Suspense fallback={<Loading />}>
      <GitCardContent />
    </Suspense>
  );
}
