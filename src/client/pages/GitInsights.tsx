import { useEffect, useState, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "../hooks/use-auth";
import { useAIAnalysis } from "../hooks/use-ai-analysis";
import { useExtendedData } from "../hooks/use-extended-data";
import { usePortrait } from "../hooks/use-portrait";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { useResponsive } from "../hooks/use-responsive";
import { Navbar } from "../components/layout/Navbar";
import { MultiDimensionScore } from "../components/git-insights/MultiDimensionScore";
import { AnalysisSection } from "../components/ai-analysis";
import { PortraitSection } from "../components/ai-portrait";
import Loading from "../components/loading";
import type { CompleteUserResponse } from "@/types";
export default function GitInsightsPage() {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { isPro } = useSubscription();
  const { settings } = useSettings();
  const { isMobile, isTablet, width } = useResponsive();
  const navigate = useNavigate();
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Extended data hook (for Analysis)
  const extendedData = useExtendedData();

  // AI Analysis hook (four-stage pipeline)
  const aiAnalysis = useAIAnalysis(isAuthenticated && !!extendedData.data);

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

  // Handle regenerate Analysis
  const handleRegenerateAnalysis = useCallback(async () => {
    if (!data || !extendedData.data) {
      toast.error("No data available for regeneration");
      return;
    }

    try {
      // Convert userData to Analysis format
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

      await aiAnalysis.trigger(userData, extendedData.data, "manual");
      toast.success("AI Analysis regeneration started");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate");
    }
  }, [data, extendedData.data, aiAnalysis]);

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
      const portraitId = portrait.currentPortraitId;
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



  // Determine if Analysis is ready for image generation
  const isAnalysisReady = aiAnalysis.status?.status === "done" && !!aiAnalysis.result?.finalText;

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <Navbar />
      <div className="container mx-auto pt-10 pb-8 px-4">
        <div className="flex flex-col items-center justify-center">
          {/* Page title and description */}
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">{t("insights.title", "Multi-dimensional Scoring")}</h1>
            {/* Data Version Annotation - PRD: GitHub数据版本管理与配额体系 */}
            <div className="text-center mt-2">
              <p className="text-xs text-base-content/50">
                Analysis based on: <span className="font-mono text-primary/70">{settings?.dataVersionLabel || "Initial Data"}</span>
              </p>
            </div>
          </div>

          {/* 移动端显示表格，桌面端显示桑基图 */}
          {/* 多维评分模块 (已整合桑基图、评分表和基础数据) */}
          <MultiDimensionScore
            userData={data.userData}
            scores={data.multiDimensionScore}
            className="w-full mt-4"
          />

          {/* AI Analysis Section (Four-stage Pipeline) */}
          <div className="w-full max-w-4xl mt-8">
            <AnalysisSection
              status={aiAnalysis.status?.status ?? "idle"}
              stage={aiAnalysis.status?.stage}
              result={aiAnalysis.result}
              error={aiAnalysis.error}
              canRegenerate={aiAnalysis.status?.canRegenerate ?? false}
              isPro={isPro}
              isGenerating={aiAnalysis.isGenerating}
              isTriggering={aiAnalysis.isTriggering}
              onRegenerate={handleRegenerateAnalysis}
              analysisDataVersion={aiAnalysis.status?.analysisDataVersion ?? null}
              currentDataVersion={settings?.dataVersionLabel ?? null}
              progress={aiAnalysis.status?.progress}
            />
          </div>

          {/* AI Portrait Draw Section (Image Generation) */}
          <div className="w-full max-w-4xl mt-8">
            <PortraitSection
              isBriefReady={isAnalysisReady}
              portraitQuota={portrait.quota}
              isPortraitGenerating={portrait.isGenerating}
              portraitStatus={portrait.currentStatus}
              portraitImageUrl={portrait.currentImageUrl}
              portraitError={portrait.generationError}
              onGenerateImage={handleGenerateImage}
              onRegenerateImage={handleRegenerateImage}
              currentPortraitId={portrait.currentPortraitId}
              isPro={isPro}
            />
          </div>

        </div>
      </div>
    </div>
  );
}
