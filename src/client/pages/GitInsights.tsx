import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "../hooks/use-auth";
import { useAIBrief } from "../hooks/use-ai-brief";
import { usePortrait } from "../hooks/use-portrait";
import { useSubscription } from "../hooks/use-subscription";
import { Navbar } from "../components/layout/Navbar";
import { SankeyChart } from "../components/charts";
import { AIBriefSection } from "../components/ai-brief";
import { AIDrawSection } from "../components/ai-draw";
import {
  generateSankeyDataFromUserData,
  generateSankeyNodeConfigs,
} from "../lib/utils/sankey-data-generator";
import Loading from "../components/loading";
import type { CompleteUserResponse } from "@/types";
import type { GitHubUserInput, MultiDimensionScoreInput } from "../../services/ai-brief/pipeline/types";

export default function GitInsightsPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { isPro } = useSubscription();
  const navigate = useNavigate();
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // AI Brief hook
  const aiBrief = useAIBrief({ enabled: isAuthenticated });

  // AI Portrait Draw hook (PRD-06)
  const portrait = usePortrait({ fetchQuota: isAuthenticated });

  // Fetch GitHub data
  useEffect(() => {
    async function fetchData() {
      if (!isAuthenticated) return;

      try {
        setIsLoading(true);
        const result = await apiGet<CompleteUserResponse>("/api/github/data");
        setData(result ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "An error occurred");
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, [isAuthenticated]);

  // Convert data to pipeline input format
  const getPipelineInput = useCallback((): { userData: GitHubUserInput; scores: MultiDimensionScoreInput } | null => {
    if (!data) return null;

    const userData: GitHubUserInput = {
      login: data.userData.login,
      name: data.userData.name || undefined,
      bio: data.userData.bio || undefined,
      location: data.userData.location || undefined,
      blog: data.userData.blog || undefined,
      publicRepos: data.userData.publicRepos,
      followers: data.userData.followers,
      following: data.userData.following,
      totalStars: data.userData.totalStars,
      totalForks: data.userData.totalForks,
      commits: data.userData.commits,
      pullRequests: data.userData.pullRequests,
      issues: data.userData.issues,
      reviews: data.userData.reviews,
      contributedRepos: data.userData.contributedRepos,
      // Convert LanguageStatsSummary to Record<string, number> (language -> percentage)
      languageStats: data.userData.languageStats
        ? data.userData.languageStats.languages.reduce((acc, lang) => {
          const pct = Math.round((lang.totalBytes / data.userData.languageStats!.totalBytes) * 100);
          return { ...acc, [lang.language]: pct };
        }, {} as Record<string, number>)
        : undefined,
      userCreatedAt: data.userData.createdAt,
    };

    const scores: MultiDimensionScoreInput = {
      commitScore: data.multiDimensionScore.commitScore,
      collaborationScore: data.multiDimensionScore.collaborationScore,
      influenceScore: data.multiDimensionScore.influenceScore,
      explorationScore: data.multiDimensionScore.explorationScore,
      overallGrade: data.multiDimensionScore.overallGrade,
      totalScore: data.multiDimensionScore.totalScore,
    };

    return { userData, scores };
  }, [data]);

  // Handle regenerate AI Brief
  const handleRegenerate = useCallback(async () => {
    const input = getPipelineInput();
    if (!input) {
      toast.error("No data available for regeneration");
      return;
    }

    try {
      await aiBrief.trigger(input.userData, input.scores, "manual");
      toast.success("AI Brief regeneration started");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate");
    }
  }, [getPipelineInput, aiBrief]);

  // Handle generate portrait image (PRD-06)
  const handleGenerateImage = useCallback(async () => {
    try {
      const result = await portrait.generateImage({ source: "brief" });
      if (result) {
        toast.success("Image generation started");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate image");
    }
  }, [portrait]);

  // Handle regenerate portrait image
  const handleRegenerateImage = useCallback(async () => {
    try {
      // Use existing portraitId if available, otherwise use brief source
      const portraitId = portrait.currentPortraitId ?? aiBrief.portraitId;
      const result = await portrait.generateImage(
        portraitId
          ? { source: "portraitId", portraitId }
          : { source: "brief" }
      );
      if (result) {
        toast.success("Regenerating image...");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate image");
    }
  }, [portrait, aiBrief.portraitId]);

  // Handle pin portrait
  const handlePinPortrait = useCallback(async (pinned: boolean) => {
    if (!portrait.currentPortraitId) return;
    const success = await portrait.pinPortrait(portrait.currentPortraitId, pinned);
    if (!success) {
      throw new Error("Failed to pin portrait");
    }
  }, [portrait]);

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
            userData={{
              commits: data.userData.commits,
              contributedRepos: data.userData.contributedRepos,
              pullRequests: data.userData.pullRequests,
              reviews: data.userData.reviews,
              issues: data.userData.issues,
              totalStars: data.userData.totalStars,
              totalForks: data.userData.totalForks,
              followers: data.userData.followers,
              following: data.userData.following,
              publicRepos: data.userData.publicRepos,
            }}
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

          {/* AI Brief Section */}
          <div className="mt-8 w-full max-w-xl">
            <AIBriefSection
              status={aiBrief.status}
              brief={aiBrief.brief}
              error={aiBrief.error}
              canRegenerate={aiBrief.canRegenerate}
              nextRegenerateAt={aiBrief.nextRegenerateAt}
              isPro={isPro}
              isGenerating={aiBrief.isGenerating}
              isTriggering={aiBrief.isTriggering}
              onRegenerate={handleRegenerate}
            />
          </div>

          {/* AI Portrait Draw Section (PRD-06) */}
          <div className="mt-4 w-full max-w-xl">
            <AIDrawSection
              isBriefReady={aiBrief.isReady}
              isPro={isPro}
              quota={portrait.quota}
              isGenerating={portrait.isGenerating}
              currentStatus={portrait.currentStatus ?? (aiBrief.isDone ? "done" : null)}
              currentImageUrl={portrait.currentImageUrl ?? aiBrief.imageUrl}
              generationError={portrait.generationError}
              onGenerate={handleGenerateImage}
              onRegenerate={handleRegenerateImage}
              onPin={handlePinPortrait}
              currentPortraitId={portrait.currentPortraitId ?? aiBrief.portraitId}
              quotaLoading={portrait.quotaLoading}
            />
          </div>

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
