import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { apiGet } from "@/lib/api-client";
import { useAuth } from "../hooks/use-auth";
import { useSettings } from "../hooks/use-settings";
import { Navbar } from "../components/layout/Navbar";
import { MultiDimensionScore } from "../components/git-insights/MultiDimensionScore";
import {
  GradeSection,
  DimensionBreakdownSection,
  LiquidGlassBlock,
} from "../components/MultiDimension";
import Loading from "../components/loading";
import type { CompleteUserResponse } from "@/types";

export default function ScorePage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { settings } = useSettings();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  // Handle unauthenticated state
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      toast.error("Please sign in to access Score");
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

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content">
      <Navbar />
      <div className="container mx-auto pt-10 pb-8 px-4">
        <div className="flex flex-col items-center justify-center">
          {/* Dimension Template Score Display (from git-card?template=dimension) */}
          <GradeSection
            multiDimensionScore={data.multiDimensionScore}
            className="mb-4"
          />
          {/* Leaderboard Entry Button */}
          <div className="mb-12">
            <Link to="/leaderboard" className="btn btn-sm btn-outline btn-primary">
              {t("cta.viewRankings", "View Rankings")}
            </Link>
          </div>
          {/* Data Version Annotation - PRD: GitHub数据版本管理与配额体系 */}
          <div className="text-center mb-4">
            <p className="text-xs text-base-content/50">
              Analysis based on: <span className="font-mono text-primary/70">{settings?.dataVersionLabel || "Initial Data"}</span>
            </p>
          </div>

          {/* 移动端显示表格，桌面端显示桑基图 */}
          {/* 多维评分模块 (已整合桑基图、评分表和基础数据) */}
          <MultiDimensionScore
            userData={data.userData}
            scores={data.multiDimensionScore}
            className="w-full mb-8"
          />


        </div>
      </div>
    </div>
  );
}

