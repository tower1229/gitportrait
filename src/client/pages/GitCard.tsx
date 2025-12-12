
import { useEffect, Suspense, useState, useCallback, useRef, lazy } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/use-auth";
import Loading from "../components/loading";
import { Navbar } from "../components/layout";
import { ProfileStatisticsPage } from "../components/cards/ProfileStatisticsPage";
import { useBackgroundStore, useShareLinksStore, generateShareLink } from "@/stores";

// Types
interface UserData {
  commits: number;
  contributedRepos: number;
  pullRequests: number;
  reviews: number;
  issues: number;
  totalStars: number;
  totalForks: number;
  followers: number;
  following: number;
  publicRepos: number;
  languageStats?: {
    topLanguages?: Array<{ name: string; percentage: number }>;
    totalLanguages?: number;
  };
}

interface MultiDimensionScore {
  codeArchitect: { score: number; percentage: number };
  communityBuilder: { score: number; percentage: number };
  openSourcePioneer: { score: number; percentage: number };
  innovationExplorer: { score: number; percentage: number };
  overallScore: number;
  overallGrade: string;
}

interface CompleteUserResponse {
  userData: UserData;
  multiDimensionScore: MultiDimensionScore;
  user?: {
    username: string;
    displayName?: string;
    avatarUrl?: string;
  };
}

interface GitHubDataResponse {
  success: boolean;
  data?: CompleteUserResponse;
  error?: string;
}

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

  // Use Zustand stores for background and share links
  const backgroundId = useBackgroundStore((state) => state.backgroundId);
  const shareLink = useShareLinksStore((state) => state.shareLink);
  const shareLinkLoading = useShareLinksStore((state) => state.isLoading);

  // Ref to track if share link generation was attempted for current template
  const shareLinkAttemptedRef = useRef<string | null>(null);

  // Get template from URL params
  const template = searchParams.get("template") || "contribute";
  const templateType = isValidTemplateType(template) ? template : "contribute";
  const SelectedComponent = templates[templateType];

  // Callback for download state change
  const handleDownloadStateChange = useCallback((downloading: boolean) => {
    setIsDownloading(downloading);
  }, []);

  // Fetch user data
  const fetchUserData = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/github/data");
      const result: GitHubDataResponse = await res.json();
      if (result.success && result.data && result.data.userData) {
        console.log("result.data", result.data);
        setUserData(result.data);
      } else {
        console.error("Error in API response:", result);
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

  // Auto-generate share link when authenticated
  useEffect(() => {
    if (import.meta.env.DEV) {
      console.log("🔗 [DEV] Share link check:", {
        isAuthenticated,
        backgroundId,
        shareLinkLoading,
        hasShareLink: !!shareLink,
        shareLinkTemplateType: shareLink?.templateType,
        currentTemplateType: templateType,
        attemptedRef: shareLinkAttemptedRef.current,
      });
    }

    // Strategy to prevent infinite loops:
    // 1. Check if loading
    // 2. Check if already attempted for current templateType
    // 3. Only generate when shareLink doesn't exist or templateType doesn't match
    const shouldGenerateLink =
      isAuthenticated &&
      backgroundId &&
      !shareLinkLoading &&
      shareLinkAttemptedRef.current !== templateType &&
      (!shareLink || shareLink.templateType !== templateType);

    if (shouldGenerateLink) {
      shareLinkAttemptedRef.current = templateType; // Mark as attempted
      if (import.meta.env.DEV) {
        console.log("🔗 [DEV] Generating share link for template:", templateType, "backgroundId:", backgroundId);
      }
      generateShareLink(templateType, backgroundId).catch((error) => {
        console.error("Failed to generate share link:", error);
        // Don't auto-retry to avoid infinite loops
      });
    }
  }, [isAuthenticated, backgroundId, shareLinkLoading, shareLink, templateType]);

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
