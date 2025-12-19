import { useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "../hooks/use-auth";
import { useAIPortrait } from "../hooks/use-ai-portrait";
import { useExtendedData } from "../hooks/use-extended-data";
import { usePortrait } from "../hooks/use-portrait";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { useResponsive } from "../hooks/use-responsive";
import { Navbar } from "../components/layout/Navbar";
import { SankeyChart } from "../components/charts";
import { PortraitSection } from "../components/ai-portrait";
import { DimensionCalculationTable } from "../components/dimension";
import {
  generateSankeyDataFromUserData,
  generateSankeyNodeConfigs,
} from "../lib/utils/sankey-data-generator";
import Loading from "../components/loading";
import type { CompleteUserResponse } from "@/types";
import type { SankeyConfig } from "../components/charts/SankeyChart";

export default function GitInsightsPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { isPro } = useSubscription();
  const { settings } = useSettings();
  const { isMobile, isTablet, width } = useResponsive();
  const navigate = useNavigate();
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Extended data hook (for Portrait)
  const extendedData = useExtendedData();

  // AI Portrait hook (four-stage pipeline)
  const aiPortrait = useAIPortrait(isAuthenticated && !!extendedData.data);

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

  // Handle regenerate Portrait
  const handleRegenerate = useCallback(async () => {
    if (!data || !extendedData.data) {
      toast.error("No data available for regeneration");
      return;
    }

    try {
      // Convert userData to Portrait format
      const userData = {
        ...data.userData,
        languageStats: data.userData.languageStats
          ? data.userData.languageStats.languages.reduce((acc, lang) => {
            const pct = Math.round(
              (lang.totalBytes / data.userData.languageStats!.totalBytes) * 100
            );
            return { ...acc, [lang.language]: pct };
          }, {} as Record<string, number>)
          : undefined,
      };

      await aiPortrait.trigger(userData, extendedData.data, "manual");
      toast.success("AI Portrait regeneration started");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate");
    }
  }, [data, extendedData.data, aiPortrait]);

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
      const portraitId = portrait.currentPortraitId ?? aiPortrait.status?.portraitId;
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
  }, [portrait, aiPortrait.status?.portraitId]);

  // Handle unauthenticated state
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      toast.error("Please sign in to access Git Insights");
      navigate("/");
    }
  }, [isAuthenticated, authLoading, navigate]);

  // 响应式桑基图配置 - 必须在所有条件返回之前调用
  const sankeyConfig = useMemo<SankeyConfig>(() => {
    if (isMobile) {
      // 移动端配置：使用屏幕宽度，减小边距和节点尺寸
      const chartWidth = Math.max(width - 32, 320); // 最小宽度 320px，左右各留 16px 边距
      const chartHeight = Math.min(chartWidth * 1.2, 600); // 高度为宽度的 1.2 倍，最大 600px

      return {
        width: chartWidth,
        height: chartHeight,
        nodeWidth: 30, // 减小节点宽度
        nodePadding: 6, // 减小节点间距
        minLinkWidth: 1.5, // 减小最小连接线宽度
        leftMargin: 60, // 大幅减小左边距
        rightMargin: 60, // 大幅减小右边距
        topMargin: 40, // 减小上边距
        bottomMargin: 40, // 减小下边距
      };
    } else if (isTablet) {
      // 平板配置：中等尺寸
      const chartWidth = Math.min(width - 64, 900); // 最大宽度 900px，左右各留 32px 边距
      const chartHeight = Math.min(chartWidth * 0.7, 650);

      return {
        width: chartWidth,
        height: chartHeight,
        nodeWidth: 45,
        nodePadding: 10,
        minLinkWidth: 2,
        leftMargin: 120,
        rightMargin: 120,
        topMargin: 60,
        bottomMargin: 60,
      };
    } else {
      // 桌面端配置：使用原始配置
      return {
        width: 1100,
        height: 780,
        nodeWidth: 60,
        nodePadding: 12,
        minLinkWidth: 3,
        leftMargin: 180,
        rightMargin: 180,
        topMargin: 80,
        bottomMargin: 80,
      };
    }
  }, [isMobile, isTablet, width]);

  // Loading state
  if (authLoading || !isAuthenticated || isLoading) {
    return (
      <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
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
      <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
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
      <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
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

  // Determine if Portrait is ready for image generation
  const isPortraitReady = aiPortrait.status?.status === "done" && !!aiPortrait.result?.finalText;

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <Navbar />
      <div className="container mx-auto pt-10 pb-8 px-4">
        <div className="flex flex-col items-center justify-center">
          {/* Page title and description */}
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Git Insights</h1>
            {/* Data Version Annotation - PRD: GitHub数据版本管理与配额体系 */}
            <div className="text-center mt-2">
              <p className="text-xs text-base-content/50">
                Analysis based on: <span className="font-mono text-primary/70">{settings?.dataVersionLabel || "Initial Data"}</span>
              </p>
            </div>
          </div>

          {/* 移动端显示表格，桌面端显示桑基图 */}
          {isMobile ? (
            <div className="w-full">
              <DimensionCalculationTable
                userData={data.userData}
                scores={data.multiDimensionScore}
              />
            </div>
          ) : (
            <div className="w-full flex justify-center">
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
                config={sankeyConfig}
              />
            </div>
          )}

          {/* AI Portrait Section (Four-stage Pipeline) */}
          <div className="w-full max-w-4xl">
            <PortraitSection
              status={aiPortrait.status?.status ?? null}
              analysisStatus={aiPortrait.status?.analysisStatus ?? null}
              stage={aiPortrait.status?.stage}
              result={aiPortrait.result}
              error={aiPortrait.error}
              canRegenerate={aiPortrait.status?.canRegenerate ?? false}
              isPro={isPro}
              isGenerating={aiPortrait.isGenerating}
              isTriggering={aiPortrait.isTriggering}
              onRegenerate={handleRegenerate}
              // Data version info (PRD: AI分析配额优化与数据版本提示)
              analysisDataVersion={aiPortrait.status?.analysisDataVersion ?? null}
              currentDataVersion={settings?.dataVersionLabel ?? null}
              // AI 生图相关 props
              isBriefReady={isPortraitReady}
              portraitQuota={portrait.quota}
              isPortraitGenerating={portrait.isGenerating}
              portraitStatus={portrait.currentStatus}
              portraitImageUrl={portrait.currentImageUrl}
              portraitError={portrait.generationError}
              onGenerateImage={handleGenerateImage}
              onRegenerateImage={handleRegenerateImage}
              currentPortraitId={portrait.currentPortraitId}
            />
          </div>

          {/* Data statistics panel */}
          <div className="mt-8 w-full max-w-4xl">
            <h3 className="text-xl font-semibold mb-6 text-center">
              Key Metrics Overview
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="stat bg-base-200 border-dashed-neutral rounded-lg">
                <div className="stat-title">Total Commits</div>
                <div className="stat-value text-primary">
                  {data.userData.commits.toLocaleString()}
                </div>
              </div>
              <div className="stat bg-base-200 border-dashed-neutral rounded-lg">
                <div className="stat-title">Contributed Repos</div>
                <div className="stat-value text-warning">
                  {data.userData.contributedRepos}
                </div>
              </div>
              <div className="stat bg-base-200 border-dashed-neutral rounded-lg">
                <div className="stat-title">Pull Requests</div>
                <div className="stat-value text-secondary">
                  {data.userData.pullRequests}
                </div>
              </div>
              <div className="stat bg-base-200 border-dashed-neutral rounded-lg">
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
