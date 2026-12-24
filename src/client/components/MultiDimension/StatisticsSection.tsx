import React from "react";
import { cn } from "@/lib/utils";
import {
  Users,
  Star,
  GitFork,
  Calendar,
  Code,
  GitPullRequest,
  Eye,
  BookOpen,
  BookMarked,
} from "lucide-react";
import type { UserData } from '@/types';
import { formatNumber, getBestDimension } from "./utils";
import { MultiDimensionScore } from '@/types';
import { getAllDimensionConfigs } from "@/constants";

interface StatisticsSectionProps {
  multiDimensionScore: MultiDimensionScore;
  userProfile: UserData;
  isDownloading?: boolean;
  showTitle?: boolean;
  className?: string;
}

export function StatisticsSection({
  multiDimensionScore,
  userProfile,
  isDownloading,
  showTitle,
  className,
}: StatisticsSectionProps) {
  // Get the best dimension configuration
  const bestDimensionLabel = getBestDimension(multiDimensionScore);
  const bestDimensionConfig = getAllDimensionConfigs().find(
    (config) => config.label === bestDimensionLabel
  );

  // Define dimension-specific metrics
  const getDimensionMetrics = () => {
    if (!bestDimensionConfig) {
      // Fallback to default metrics if no best dimension found
      return [
        {
          value: formatNumber(userProfile.followers),
          label: "关注者",
          icon: Users,
          hasBg: true,
        },
        {
          value: formatNumber(userProfile.publicRepos),
          label: "仓库",
          icon: BookMarked,
          hasBg: true,
        },
        {
          value: formatNumber(userProfile.totalStars),
          label: "星标",
          icon: Star,
          hasBg: true,
        },
        {
          value: `${new Date().getFullYear() -
            new Date(userProfile.createdAt).getFullYear()
            } 年`,
          label: "账号年龄",
          icon: Calendar,
          hasBg: true,
        },
      ];
    }

    switch (bestDimensionConfig.key) {
      case "commit":
        // Code Architect - focus on code creation metrics
        return [
          {
            value: formatNumber(userProfile.commits || 0),
            label: "提交",
            icon: Code,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.contributedRepos || 0),
            label: "参与仓库",
            icon: GitFork,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.publicRepos),
            label: "公开仓库",
            icon: BookMarked,
            hasBg: true,
          },
          {
            value: `${new Date().getFullYear() -
              new Date(userProfile.createdAt).getFullYear()
              } 年`,
            label: "开发年限",
            icon: Calendar,
            hasBg: true,
          },
        ];

      case "collaboration":
        // Community Builder - focus on collaboration metrics
        return [
          {
            value: formatNumber(userProfile.pullRequests || 0),
            label: "拉取请求",
            icon: GitPullRequest,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.reviews || 0),
            label: "代码审查",
            icon: Eye,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.issues || 0),
            label: "议题",
            icon: GitFork,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.followers),
            label: "关注者",
            icon: Users,
            hasBg: true,
          },
        ];

      case "influence":
        // Open Source Influencer - focus on impact metrics
        return [
          {
            value: formatNumber(userProfile.totalStars),
            label: "累计星标",
            icon: Star,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.totalForks || 0),
            label: "累计派生",
            icon: GitFork,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.followers),
            label: "关注者",
            icon: Users,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.publicRepos),
            label: "公开仓库",
            icon: BookMarked,
            hasBg: true,
          },
        ];

      case "exploration":
        // Innovation Explorer - focus on learning and diversity metrics
        return [
          {
            value: formatNumber(userProfile.publicRepos),
            label: "仓库",
            icon: BookOpen,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.following),
            label: "正在关注",
            icon: Users,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.languageStats?.totalLanguages || 0),
            label: "编程语言",
            icon: Code,
            hasBg: true,
          },
          {
            value: `${new Date().getFullYear() -
              new Date(userProfile.createdAt).getFullYear()
              } 年`,
            label: "学习年限",
            icon: Calendar,
            hasBg: true,
          },
        ];

      default:
        // Default fallback
        return [
          {
            value: formatNumber(userProfile.followers),
            label: "关注者",
            icon: Users,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.publicRepos),
            label: "仓库",
            icon: GitFork,
            hasBg: true,
          },
          {
            value: formatNumber(userProfile.totalStars),
            label: "星标",
            icon: Star,
            hasBg: true,
          },
          {
            value: `${new Date().getFullYear() -
              new Date(userProfile.createdAt).getFullYear()
              } 年`,
            label: "账号年龄",
            icon: Calendar,
            hasBg: true,
          },
        ];
    }
  };

  const statisticsData = getDimensionMetrics();

  // Generate dynamic title based on best dimension
  const getDynamicTitle = () => {
    if (!bestDimensionConfig) return "GitHub 数据";

    switch (bestDimensionConfig.key) {
      case "commit":
        return "代码产出";
      case "collaboration":
        return "社区协作";
      case "influence":
        return "开源影响力";
      case "exploration":
        return "学习与探索";
      default:
        return "GitHub 数据";
    }
  };

  return (
    <div className={"space-y-3 " + (className || "")}>
      {showTitle && (
        <h4 className="font-semibold text-base text-center mb-3">
          {getDynamicTitle()}
        </h4>
      )}
      <div className="grid gap-3 grid-cols-2">
        {statisticsData.map((stat, index) => (
          <div
            key={index}
            className={cn(
              "border border-white/30 p-4 !rounded-2xl",
              stat.hasBg && "bg-white/10 backdrop-blur-sm",
              isDownloading && "bg-black/30"
            )}
          >
            <div className={cn("font-semibold text-xl")}>{stat.value}</div>
            <div className="flex space-x-1 mt-1 text-sm opacity-80 items-center">
              <stat.icon className="h-4 w-4" />
              <span>{stat.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
