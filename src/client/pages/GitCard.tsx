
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
import { useAIAnalysis } from "@/hooks/use-ai-analysis";
import { useAIPortrait } from "@/hooks/use-ai-portrait";
import { useSubscription } from "@/hooks/use-subscription";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";

// Template types
const TEMPLATE_TYPES = [
  "contribute",
  "linktree",
  "flomo",
  "multidimension",
  "activity",
  "dimension",
  "statistics",
  "ai-portrait",
  "github-profile",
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

const ProfileAIPortraitPage = lazy(
  () => import("../components/cards/ProfileAIPortraitPage").then((mod) => ({
    default: mod.ProfileAIPortraitPage,
  }))
);

const ProfileGitHubPage = lazy(
  () => import("../components/cards/ProfileGitHubPage").then((mod) => ({
    default: mod.ProfileGitHubPage,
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
  "ai-portrait": ProfileAIPortraitPage,
  "github-profile": ProfileGitHubPage,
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
  const { t } = useTranslation();
  const { isPro, isLoading: subscriptionLoading } = useSubscription();

  // Get share link for current template
  const shareLink = getShareLink(templateType);

  // Ref to track if share link generation was attempted for current template
  const shareLinkAttemptedRef = useRef<string | null>(null);
  // Ref to track if share links loading was attempted
  const shareLinksLoadAttemptedRef = useRef<boolean>(false);

  // AI Portrait template: Get AI Analysis and Portrait status
  const isAIPortraitTemplate = templateType === "ai-portrait";

  useEffect(() => {
    if (
      isAIPortraitTemplate &&
      isAuthenticated &&
      !authLoading &&
      !subscriptionLoading &&
      !isPro
    ) {
      toast.error(
        t(
          "gitCard.aiPortraitProOnly",
          "AI Portrait card template is available on Pro."
        )
      );
      navigate("/git-card?template=linktree", { replace: true });
    }
  }, [
    isAIPortraitTemplate,
    isAuthenticated,
    authLoading,
    subscriptionLoading,
    isPro,
    navigate,
    t,
  ]);

  const {
    status: analysisStatus,
    isLoading: analysisLoading,
  } = useAIAnalysis(isAIPortraitTemplate && isAuthenticated);
  const {
    status: portraitStatus,
    isLoading: portraitLoading,
  } = useAIPortrait(isAIPortraitTemplate && isAuthenticated);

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

  // Load share links when authenticated (only once per template)
  // CRITICAL: This must complete BEFORE allowing share link creation
  useEffect(() => {
    if (isAuthenticated && !shareLinkLoading && !shareLinksLoadAttemptedRef.current) {
      // Try loading share links from API
      shareLinksLoadAttemptedRef.current = true;
      loadShareLinks()
        .then(() => {
          // After share links loaded, check if we should set backgroundId from share link
          const currentShareLink = getShareLink(templateType);
          if (currentShareLink?.backgroundId) {
            const setBackgroundId = useBackgroundStore.getState().setBackgroundId;
            const currentBgId = useBackgroundStore.getState().backgrounds[templateType];

            // CRITICAL: Only set backgroundId from share link in specific cases:
            // 1. Initial load (currentBgId is null)
            // 2. Refresh request (currentBgId starts with "refresh-")
            // 3. Already matches (no-op)
            // DO NOT override if user has already selected a new backgroundId
            const isInitialLoad = !currentBgId;
            const isRefreshRequest = currentBgId?.startsWith("refresh-");
            const matchesShareLink = currentBgId === currentShareLink.backgroundId;

            if (isInitialLoad || isRefreshRequest || matchesShareLink) {
              if (currentBgId !== currentShareLink.backgroundId) {
                if (import.meta.env.DEV) {
                  console.log("🔗 [DEV] Setting backgroundId from share link:", currentShareLink.backgroundId, "replacing:", currentBgId);
                }
                setBackgroundId(templateType, currentShareLink.backgroundId);
              } else {
                if (import.meta.env.DEV) {
                  console.log("🔗 [DEV] BackgroundId already matches share link:", currentShareLink.backgroundId);
                }
              }
            } else {
              // User has selected a new backgroundId, don't override it
              if (import.meta.env.DEV) {
                console.log("🔗 [DEV] User has selected new background (", currentBgId, "), not overriding with share link (", currentShareLink.backgroundId, ")");
              }
            }
          } else {
            if (import.meta.env.DEV) {
              console.log("🔗 [DEV] Share link exists but has no backgroundId, allowing BingImg to use random background");
            }
          }
        })
        .catch((error) => {
          console.error("Failed to load share links:", error);
          // Reset flag on error so we can retry if needed
          shareLinksLoadAttemptedRef.current = false;
          // Continue with fallback logic - allow creating new link
        });
    }
  }, [isAuthenticated, shareLinkLoading, templateType, getShareLink]);

  // Handle share link creation (only when no existing link)
  // Key behaviors:
  // 1. Wait for share links to load from API
  // 2. Only create new link if no existing link AND we have a valid backgroundId
  // 3. Don't create if existing link already has backgroundId (handled in loadShareLinks effect)
  // 4. Don't regenerate when backgroundId changes (Change Background)
  useEffect(() => {
    if (import.meta.env.DEV) {
      console.log("🔗 [DEV] Share link creation check:", {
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

    // Handle ai-portrait template differently
    if (templateType === "ai-portrait") {
      // For ai-portrait template, check if we have valid analysis and portrait IDs
      if (currentShareLink?.aiAnalysisId && currentShareLink?.aiPortraitId) {
        // Share link already exists with AI IDs, skip creation
        if (import.meta.env.DEV) {
          console.log("🔗 [DEV] Share link exists with AI IDs, skipping creation");
        }
        return;
      }

      // Check if analysis and portrait data are ready
      const hasAnalysisId = analysisStatus?.analysisId && analysisStatus.status === "done";
      const hasPortraitId = portraitStatus?.portraitId && portraitStatus.status === "done";

      // Wait for loading to complete
      if (analysisLoading || portraitLoading || !shareLinksLoadAttemptedRef.current) {
        return;
      }

      const needsShareLink = !currentShareLink;
      const notAttemptedYet = shareLinkAttemptedRef.current !== templateType;

      if (needsShareLink && hasAnalysisId && hasPortraitId && notAttemptedYet) {
        shareLinkAttemptedRef.current = templateType;

        if (import.meta.env.DEV) {
          console.log("🔗 [DEV] Generating new share link for ai-portrait template:", {
            analysisId: analysisStatus.analysisId,
            portraitId: portraitStatus.portraitId,
          });
        }

        generateShareLink(
          templateType,
          null,
          analysisStatus.analysisId!,
          portraitStatus.portraitId!
        ).catch((error) => {
          console.error("Failed to generate share link:", error);
          shareLinkAttemptedRef.current = null;
        });
      } else if (needsShareLink && (!hasAnalysisId || !hasPortraitId)) {
        // Show error if missing required data
        if (!hasAnalysisId && !hasPortraitId) {
          toast.error(t("gitCard.error.missingBoth"));
        } else if (!hasAnalysisId) {
          toast.error(t("gitCard.error.missingAnalysis"));
        } else if (!hasPortraitId) {
          toast.error(t("gitCard.error.missingPortrait"));
        }
      }

      return;
    }

    // For non-ai-portrait templates, use backgroundId logic
    // If existing share link already has backgroundId, don't create/update
    // (backgroundId was already set in loadShareLinks effect)
    if (currentShareLink?.backgroundId) {
      if (import.meta.env.DEV) {
        console.log("🔗 [DEV] Share link exists with backgroundId, skipping creation");
      }
      return;
    }

    // If no share link exists, wait for backgroundId then create new link
    // CRITICAL: Only create if share links have been loaded (to avoid race condition)
    // If share links haven't loaded yet, BingImg might have fetched a random background,
    // but we should wait for share links to load before deciding to create a new link
    const hasValidBackgroundId = backgroundId && !backgroundId.startsWith("refresh-");
    const needsShareLink = !currentShareLink;
    const notAttemptedYet = shareLinkAttemptedRef.current !== templateType;

    // CRITICAL CHECK: Only create link AFTER share links have been loaded
    // This prevents creating link with random backgroundId when share link actually exists
    // but hasn't loaded yet (race condition)
    if (!shareLinksLoadAttemptedRef.current) {
      if (import.meta.env.DEV) {
        console.log("🔗 [DEV] Waiting for share links to load before creating new link");
      }
      return;
    }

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

      generateShareLink(templateType, backgroundId, null, null).catch((error) => {
        console.error("Failed to generate share link:", error);
        // Reset attempt on error so user can retry
        shareLinkAttemptedRef.current = null;
      });
    }
  }, [
    isAuthenticated,
    backgroundId,
    shareLinkLoading,
    shareLink,
    templateType,
    getShareLink,
    analysisStatus,
    portraitStatus,
    analysisLoading,
    portraitLoading,
    t,
  ]);

  // Reset attempt ref when templateType changes
  useEffect(() => {
    shareLinkAttemptedRef.current = null;
    // Also reset share links load attempt when template changes (to reload for new template)
    shareLinksLoadAttemptedRef.current = false;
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
