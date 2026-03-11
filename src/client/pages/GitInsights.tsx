import { useEffect, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "../hooks/use-auth";
import { useAIAnalysis } from "../hooks/use-ai-analysis";
import { useExtendedData } from "../hooks/use-extended-data";
import { useDataValidity } from "../hooks/use-data-validity";
import { usePortrait } from "../hooks/use-portrait";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { Navbar } from "../components/layout/Navbar";
import { AnalysisSection } from "../components/ai-analysis";
import { PortraitSection } from "../components/ai-portrait";
import Loading from "../components/loading";
import type { CompleteUserResponse } from "@/types";

export default function GitInsightsPage() {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { isPro } = useSubscription();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Extended data hook (for Analysis)
  const extendedData = useExtendedData();
  const { data: validityData, mutate: mutateValidity } = useDataValidity();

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
    if (!data) {
      toast.error(t("analysis.noDataForRegeneration", "No data available for analysis"));
      return;
    }
    if (!extendedData.data) {
      const isUpdating = validityData?.extendedData?.updateStatus === "updating";
      toast.error(
        isUpdating
          ? t("analysis.extendedDataUpdating", "Extended data is updating. Please try again in 1–2 minutes.")
          : t("analysis.noDataForRegeneration", "No data available for analysis")
      );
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
      toast.success(t("analysis.regenerateStarted", "AI analysis started"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("analysis.regenerateFailed", "Reanalysis failed"));
    }
  }, [data, extendedData.data, aiAnalysis, validityData?.extendedData?.updateStatus, t]);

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
  // Always use "brief" source to regenerate prompt for randomness
  // Backend will handle concurrent generation check
  const handleRegenerateImage = useCallback(async () => {
    try {
      const result = await portrait.generateImage({ source: "brief" });
      if (result) {
        toast.success("Regenerating image...");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate image");
    }
  }, [portrait]);

  // Handle retry portrait image (for timeout/failed states, supports state recovery)
  const handleRetryImage = useCallback(
    async (portraitId: string) => {
      try {
        const result = await portrait.generateImage({
          source: "portraitId",
          portraitId,
        });
        if (result) {
          toast.success("Retrying image generation...");
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to retry image generation"
        );
      }
    },
    [portrait]
  );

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

  // Check if AI analysis result is available
  const hasAnalysisResult = aiAnalysis.status?.status === "done" && !!aiAnalysis.status?.analysisId;

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <Navbar />
      <div className="container mx-auto pt-10 pb-8 px-4">
        <div className="flex flex-col items-center justify-center">
          {/* Banner: Extended data is updating */}
          {!extendedData.data &&
            validityData?.extendedData?.updateStatus === "updating" && (
              <div className="w-full max-w-4xl mb-4 alert alert-warning shadow-sm">
                <span>
                  {t("analysis.extendedDataUpdating", "Extended data is updating. Please try again in 1–2 minutes.")}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={async () => {
                    await Promise.all([extendedData.refresh(), mutateValidity()]);
                  }}
                  disabled={extendedData.isLoading}
                >
                  {extendedData.isLoading ? t("analysis.retrying", "Retrying...") : t("settings.data.refresh", "Refresh")}
                </button>
              </div>
            )}
          {/* AI Analysis Section (Four-stage Pipeline) */}
          <div className="w-full max-w-4xl">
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

          {/* AI Portrait Draw Section (Image Generation) - Only show when analysis result is available */}
          {hasAnalysisResult && (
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
                onRetryImage={handleRetryImage}
                currentPortraitId={portrait.currentPortraitId}
                isPro={isPro}
                hasAnalysisResult={hasAnalysisResult}
              />
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
