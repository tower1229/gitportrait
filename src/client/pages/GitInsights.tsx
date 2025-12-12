import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../hooks/use-auth";
import { Navbar } from "../components/layout/Navbar";
import { SankeyChart } from "../components/charts";
import {
  generateSankeyDataFromUserData,
  generateSankeyNodeConfigs,
} from "../lib/utils/sankey-data-generator";
import Loading from "../components/loading";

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

interface GitHubDataResponse {
  success: boolean;
  data?: {
    userData: UserData;
    multiDimensionScore: MultiDimensionScore;
  };
  error?: string;
}

export default function GitInsightsPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<GitHubDataResponse["data"] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Fetch GitHub data
  useEffect(() => {
    async function fetchData() {
      if (!isAuthenticated) return;

      try {
        setIsLoading(true);
        const response = await fetch("/api/github/data");
        const result: GitHubDataResponse = await response.json();

        if (result.success && result.data) {
          setData(result.data);
        } else {
          setError(result.error || "Failed to load data");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "An error occurred");
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, [isAuthenticated]);

  // Handle unauthenticated state
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      toast.error("Please sign in to access Git Insights");
      navigate("/");
    }
  }, [isAuthenticated, authLoading, navigate]);

  // Loading state
  if (authLoading || !isAuthenticated || isLoading) {
    return (
      <div className="min-h-screen bg-base-100 text-base-content">
        <div className="container mx-auto py-16 px-4">
          <div className="flex flex-col items-center justify-center min-h-[60vh]">
            <Loading />
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen bg-base-100 text-base-content">
        <div className="container mx-auto py-16 px-4">
          <div className="flex flex-col items-center justify-center min-h-[60vh]">
            <div className="text-center">
              <h1 className="text-3xl font-bold mb-4 text-error">Load Failed</h1>
              <p className="text-lg text-base-content/70 mb-8">
                Unable to load your GitHub data: {error}
              </p>
              <button
                onClick={() => window.location.reload()}
                className="btn btn-primary"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // No data state
  if (!data) {
    return (
      <div className="min-h-screen bg-base-100 text-base-content">
        <div className="container mx-auto py-16 px-4">
          <div className="flex flex-col items-center justify-center min-h-[60vh]">
            <div className="text-center">
              <h1 className="text-3xl font-bold mb-4">No Data</h1>
              <p className="text-lg text-base-content/70 mb-8">
                Your GitHub data is being processed, please try again later
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Generate Sankey chart data and node configs
  const sankeyData = generateSankeyDataFromUserData(
    data.userData,
    data.multiDimensionScore
  );
  const nodeConfigs = generateSankeyNodeConfigs(
    data.userData,
    data.multiDimensionScore
  );

  return (
    <div className="min-h-screen bg-base-100 text-base-content">
      <Navbar />
      <div className="container mx-auto py-16 px-4">
        <div className="flex flex-col items-center justify-center">
          {/* Page title and description */}
          <div className="text-center mb-4 py-10">
            <h1 className="text-4xl font-bold mb-4">Git Insights</h1>
            <p className="text-lg text-base-content/70 max-w-2xl">
              Multi-dimensional analysis Sankey diagram shows how your GitHub
              contribution data transforms into four dimension scores:
              <span className="font-semibold text-primary"> Code Architect</span>、
              <span className="font-semibold text-warning"> Community Builder</span>、
              <span className="font-semibold text-secondary"> Open Source Pioneer</span>、
              <span className="font-semibold text-accent"> Innovation Explorer</span>.
              Hover over the connections to see detailed calculation formulas
              and weights.
            </p>
          </div>

          {/* Sankey Chart */}
          <SankeyChart
            data={sankeyData}
            nodeConfigs={nodeConfigs}
            userData={data.userData}
            fullUserData={data.userData}
            scores={data.multiDimensionScore}
            showTooltip={true}
            config={{
              width: 1100,
              height: 780,
              nodeWidth: 60,
              nodePadding: 12,
              minLinkWidth: 3,
              leftMargin: 180,
              rightMargin: 180,
              topMargin: 80,
              bottomMargin: 80,
            }}
          />

          {/* Data statistics panel */}
          <div className="mt-8 w-full max-w-6xl">
            <h3 className="text-xl font-semibold mb-6 text-center">
              Key Metrics Overview
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="stat bg-base-200 rounded-lg">
                <div className="stat-title">Total Commits</div>
                <div className="stat-value text-primary">
                  {data.userData.commits.toLocaleString()}
                </div>
              </div>
              <div className="stat bg-base-200 rounded-lg">
                <div className="stat-title">Contributed Repos</div>
                <div className="stat-value text-warning">
                  {data.userData.contributedRepos}
                </div>
              </div>
              <div className="stat bg-base-200 rounded-lg">
                <div className="stat-title">Pull Requests</div>
                <div className="stat-value text-secondary">
                  {data.userData.pullRequests}
                </div>
              </div>
              <div className="stat bg-base-200 rounded-lg">
                <div className="stat-title">Total Stars</div>
                <div className="stat-value text-accent">
                  {data.userData.totalStars.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
