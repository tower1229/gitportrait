import { useParams, Link } from "react-router-dom";
import { useEffect, useState, useRef, lazy, Suspense } from "react";
import { apiGet } from "@/lib/api-client";
import Loading from "../components/loading";
import { GenerateMineButton } from "../components/auth/GenerateMineButton";

// Types
interface SharedCardResponse {
  userData: {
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
  };
  multiDimensionScore: {
    codeArchitect: { score: number; percentage: number };
    communityBuilder: { score: number; percentage: number };
    openSourcePioneer: { score: number; percentage: number };
    innovationExplorer: { score: number; percentage: number };
    overallScore: number;
    overallGrade: string;
  };
  user?: {
    username: string;
    displayName?: string;
    avatarUrl?: string;
  };
  username?: string;
  templateType: string;
  backgroundId?: string;
  expiresAt: number;
  linkToken: string;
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

// Dynamic imports for templates
const ProfileContributePage = lazy(
  () =>
    import("../components/cards/ProfileContributePage").then((mod) => ({
      default: mod.ProfileContributePage,
    }))
);

const ProfileLinktreePage = lazy(
  () =>
    import("../components/cards/ProfileLinktreePage").then((mod) => ({
      default: mod.ProfileLinktreePage,
    }))
);

const ProfileFlomoPage = lazy(
  () =>
    import("../components/cards/ProfileFlomoPage").then((mod) => ({
      default: mod.ProfileFlomoPage,
    }))
);

const ProfileMultiDimensionPage = lazy(
  () =>
    import("../components/cards/ProfileMultidimensionPage").then((mod) => ({
      default: mod.ProfileMultiDimensionPage,
    }))
);

const ProfileActivityPage = lazy(
  () =>
    import("../components/cards/ProfileActivityPage").then((mod) => ({
      default: mod.ProfileActivityPage,
    }))
);

const ProfileDimensionPage = lazy(
  () =>
    import("../components/cards/ProfileDimensionPage").then((mod) => ({
      default: mod.ProfileDimensionPage,
    }))
);

const ProfileStatisticsPage = lazy(
  () =>
    import("../components/cards/ProfileStatisticsPage").then((mod) => ({
      default: mod.ProfileStatisticsPage,
    }))
);

// Template mapping
const templates: Record<
  TemplateType,
  React.LazyExoticComponent<React.ComponentType<any>>
> = {
  contribute: ProfileContributePage,
  linktree: ProfileLinktreePage,
  flomo: ProfileFlomoPage,
  multidimension: ProfileMultiDimensionPage,
  activity: ProfileActivityPage,
  dimension: ProfileDimensionPage,
  statistics: ProfileStatisticsPage,
};

export function SharedCard() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<SharedCardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // PRD-01: Prevent duplicate tracking (React StrictMode protection)
  const hasTracked = useRef(false);

  // PRD-01: PV Tracking - Fire-and-forget after successful data load
  useEffect(() => {
    if (data && token && !hasTracked.current) {
      hasTracked.current = true;
      // Silent tracking - don't await, don't block rendering
      fetch("/api/pv/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }).catch(() => {
        // Silent failure - tracking errors must not affect UX
      });
    }
  }, [data, token]);

  useEffect(() => {
    if (!token) {
      setError("Invalid share link");
      setLoading(false);
      return;
    }

    async function fetchShareData() {
      try {
        const cardData = await apiGet<SharedCardResponse>(
          `/api/share-links/${token}`
        );
        console.log("Share link data received:", cardData);
        setData(cardData);
      } catch (err) {
        console.error("Error fetching share data:", err);
        setError(
          err instanceof Error ? err.message : "An unknown error occurred"
        );

        // Redirect to home after 4 seconds on error
        setTimeout(() => {
          window.location.href = "/";
        }, 4000);
      } finally {
        setLoading(false);
      }
    }

    fetchShareData();
  }, [token]);

  // Loading state
  if (loading) {
    return <Loading />;
  }

  // Error state
  if (error) {
    return (
      <div className="flex flex-col min-h-screen bg-base-100 text-base-content p-4 items-center justify-center">
        <div className="rounded-lg max-w-md bg-base-200 shadow-md w-full p-6">
          <h1 className="font-bold text-center mb-4 text-2xl text-error">
            Error
          </h1>
          <p className="text-center mb-6">{error}</p>
          <p className="text-center text-base-content/60 text-sm mb-4">
            Redirecting to home page...
          </p>
          <div className="flex justify-center">
            <Link to="/" className="btn btn-primary">
              Return to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // No data state
  if (!data) {
    return (
      <div className="flex flex-col min-h-screen bg-base-100 text-base-content p-4 items-center justify-center">
        <div className="rounded-lg max-w-md bg-base-200 shadow-md w-full p-6">
          <h1 className="font-bold text-center mb-4 text-2xl">
            No Data Available
          </h1>
          <p className="text-center mb-6">
            The shared GitPortrait card data could not be found.
          </p>
          <div className="flex justify-center">
            <Link to="/" className="btn btn-primary">
              Return to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Check if link has expired
  if (data.expiresAt < Date.now()) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base-100">
        <div className="card bg-base-200 shadow-xl max-w-md">
          <div className="card-body text-center">
            <h2 className="card-title justify-center text-error text-2xl">
              Link Expired
            </h2>
            <p className="text-base-content/70 mt-2">
              This share link expired on{" "}
              <span className="font-semibold">
                {new Date(data.expiresAt).toLocaleDateString()}
              </span>
            </p>
            <div className="card-actions justify-center mt-6">
              <Link to="/" className="btn btn-primary">
                Create Your Own Card
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Get template type and component
  const templateType = isValidTemplateType(data.templateType)
    ? data.templateType
    : "contribute";
  const TemplateComponent = templates[templateType];
  const username = data.user?.username || data.username || "Unknown";

  // Render the template with CTA
  return (
    <>
      <Suspense fallback={<Loading />}>
        {/* Add bottom padding to prevent CTA from overlapping content */}
        <div className="pb-20">
          <TemplateComponent
            username={username}
            sharedData={data}
            hideMenu={true}
            backgroundId={data.backgroundId}
            templateType={templateType}
          />
        </div>
      </Suspense>

      {/* PRD-04: Floating CTA bar for visitor conversion */}
      <div className="fixed bottom-0 left-0 right-0 bg-base-100/90 backdrop-blur-sm border-t border-base-200 p-3 z-50">
        <div className="flex items-center justify-center gap-3 max-w-lg mx-auto">
          <span className="text-sm text-base-content/70 hidden sm:inline">
            Create your own GitPortrait card
          </span>
          <GenerateMineButton variant="primary" size="sm" />
        </div>
      </div>
    </>
  );
}
