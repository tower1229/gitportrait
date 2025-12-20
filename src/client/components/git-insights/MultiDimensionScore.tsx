import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useResponsive } from "@/client/hooks/use-responsive";
import { SankeyChart, type SankeyConfig } from "@/client/components/charts/SankeyChart";
import { DimensionCalculationTable } from "@/client/components/dimension/DimensionCalculationTable";
import { GitHubDataTable } from "./GitHubDataTable";
import {
    generateSankeyDataFromUserData,
    generateSankeyNodeConfigs,
} from "@/client/lib/utils/sankey-data-generator";
import type { UserData } from "@/shared/types/core/user";
import type { MultiDimensionScore } from "@/types";
import { BarChart3, Table, Database } from "lucide-react";

interface MultiDimensionScoreProps {
    userData: UserData;
    scores: MultiDimensionScore;
    className?: string;
}

type TabType = "sankey" | "analysis" | "data";

export function MultiDimensionScore({ userData, scores, className = "" }: MultiDimensionScoreProps) {
    const { t } = useTranslation();
    const { isMobile, isTablet, width } = useResponsive();
    const [activeTab, setActiveTab] = useState<TabType>(isMobile ? "analysis" : "sankey");

    // Sankey Data Generation
    const sankeyData = useMemo(() =>
        generateSankeyDataFromUserData(userData, scores),
        [userData, scores]);

    const nodeConfigs = useMemo(() =>
        generateSankeyNodeConfigs(userData, scores),
        [userData, scores]);

    // Responsive Sankey Config
    const sankeyConfig = useMemo<SankeyConfig>(() => {
        if (isMobile) {
            const chartWidth = Math.max(width - 32, 320);
            const chartHeight = Math.min(chartWidth * 1.2, 600);
            return {
                width: chartWidth,
                height: chartHeight,
                nodeWidth: 30,
                nodePadding: 6,
                minLinkWidth: 1.5,
                leftMargin: 60,
                rightMargin: 60,
                topMargin: 40,
                bottomMargin: 40,
            };
        } else if (isTablet) {
            const chartWidth = Math.min(width - 64, 900);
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

    // Tab definitions
    const tabs: { id: TabType; label: string; icon: React.ReactNode; available: boolean }[] = [
        {
            id: "sankey",
            label: t("insights.tabs.sankey", "Sankey Chart"),
            icon: <BarChart3 className="w-5 h-5" />,
            available: !isMobile
        },
        {
            id: "analysis",
            label: t("insights.tabs.analysis", "Score Analysis"),
            icon: <Table className="w-5 h-5" />,
            available: true
        },
        {
            id: "data",
            label: t("insights.tabs.data", "GitHub Data"),
            icon: <Database className="w-5 h-5" />,
            available: true
        },
    ];

    const availableTabs = tabs.filter(tab => tab.available);

    // Ensure active tab is valid when switching viewports
    if (activeTab === "sankey" && isMobile) {
        setActiveTab("analysis");
    }

    return (
        <div className={`card bg-base-100 shadow-sm ${className}`}>
            <div className="flex flex-col items-center gap-6">
                {/* Module Title */}
                <h2 className="text-2xl font-bold flex items-center gap-2">
                    <BarChart3 className="w-8 h-8 text-primary" />
                    {t("insights.title", "Multi-dimensional Scoring")}
                </h2>

                {/* Tabs */}
                <div role="tablist" className="tabs tabs-boxed bg-base-200/50 justify-center md:justify-center border border-base-content/20 md:border-0 rounded-lg w-full max-w-2xl overflow-hidden *:m-0 gap-0">
                    {availableTabs.map((tab, index) => (
                        <button
                            key={tab.id}
                            role="tab"
                            className={`tab tab-sm flex items-center justify-center md:justify-start gap-1.5 transition-all flex-1 md:flex-none m-0 px-2 md:px-4 py-2
                ${index === 0 ? "ml-0" : ""}
                ${index === availableTabs.length - 1 ? "mr-0" : ""}
                ${activeTab === tab.id
                                    ? "tab-active bg-primary text-primary-content font-semibold shadow-sm scale-105"
                                    : "hover:bg-base-300/50"
                                }
                ${index < availableTabs.length - 1 ? "border-r border-base-content/10" : ""}`}
                            onClick={() => setActiveTab(tab.id)}
                            title={tab.label}
                        >
                            <span className={`shrink-0 ${activeTab === tab.id ? "scale-110" : ""}`}>
                                {tab.icon}
                            </span>
                            <span className="hidden md:inline">{tab.label}</span>
                        </button>
                    ))}
                </div>

                {/* Content Area */}
                <div className="w-full min-h-[400px] animate-in fade-in duration-200">
                    {activeTab === "sankey" && !isMobile && (
                        <div className="w-full flex justify-center overflow-x-auto">
                            <SankeyChart
                                data={sankeyData}
                                nodeConfigs={nodeConfigs}
                                userData={{
                                    commits: userData.commits,
                                    contributedRepos: userData.contributedRepos,
                                    pullRequests: userData.pullRequests,
                                    reviews: userData.reviews,
                                    issues: userData.issues,
                                    totalStars: userData.totalStars,
                                    totalForks: userData.totalForks,
                                    followers: userData.followers,
                                    following: userData.following,
                                    publicRepos: userData.publicRepos,
                                }}
                                fullUserData={userData}
                                scores={scores}
                                showTooltip={true}
                                config={sankeyConfig}
                            />
                        </div>
                    )}

                    {activeTab === "analysis" && (
                        <DimensionCalculationTable
                            userData={userData}
                            scores={scores}
                            className="mt-4"
                        />
                    )}

                    {activeTab === "data" && (
                        <div className="w-full max-w-4xl mx-auto mt-4 px-4 overflow-x-auto">
                            <GitHubDataTable userData={userData} />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
