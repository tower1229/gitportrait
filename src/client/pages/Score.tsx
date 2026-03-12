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
import type { CompleteUserResponse } from "@/types";
import { PageStateLoading, PageStateError, PageStateEmpty } from "../components/admin/PageState";
import { PageHeader } from "../components/admin/PageHeader";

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
    return <PageStateLoading />;
  }

  // Error state
  if (error) {
    return <PageStateError error={error} />;
  }

  // No data state
  if (!data) {
    return (
      <PageStateEmpty 
        title="No Data" 
        message="Your GitHub data is being processed, please try again later" 
      />
    );
  }

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 text-base-content font-sans">
      <Navbar />
      <div className="max-w-4xl mx-auto pt-24 pb-20 px-4">
        <PageHeader 
          title="Developer Score" 
          subtitle="A comprehensive evaluation of your GitHub impact and coding habits."
          align="center"
        />

        <div className="flex flex-col items-center justify-center space-y-12">
          {/* Dimension Template Score Display (from git-card?template=dimension) */}
          <div className="w-full">
            <GradeSection
              multiDimensionScore={data.multiDimensionScore}
              className="mb-8"
            />
            {/* Leaderboard Entry Button */}
            <div className="flex justify-center mb-12">
              <Link to="/leaderboard" className="btn btn-outline">
                {t("cta.viewRankings", "View Rankings")}
              </Link>
            </div>
            {/* Data Version Annotation - PRD: GitHub数据版本管理与配额体系 */}
            <div className="text-center mb-4">
              <p className="text-xs text-base-content/50">
                Analysis based on: <span className="font-mono text-primary/70">{settings?.dataVersionLabel || "Initial Data"}</span>
              </p>
            </div>
          </div>

          {/* 移动端显示表格，桌面端显示桑基图 */}
          {/* 多维评分模块 (已整合桑基图、评分表和基础数据) */}
          <div className="w-full">
            <MultiDimensionScore
              userData={data.userData}
              scores={data.multiDimensionScore}
              className="w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

