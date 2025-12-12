// V5.1 Dashboard Feature - QuickStats Component (VoidZero Style)
// Updated: 2025-01-30
// Purpose: 展示GitHub关键数据指标的快速统计卡片 - VoidZero美学升级


import React from "react";
import { NumberTicker } from "@/components/magicui/dynamic-imports";
import {
  Star,
  GitFork,
  Users,
  BookOpen,
  GitCommit,
  Calendar,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface QuickStatsProps {
  stats: {
    totalStars: number;
    totalForks: number;
    followers: number;
    publicRepos: number;
    totalCommits: number;
    accountAge: number;
  };
  className?: string;
  loading?: boolean;
  error?: string;
}

interface StatItemProps {
  icon: React.ReactNode;
  value: number | string;
  label: string;
  gradient?: string;
  animated?: boolean;
}

function StatItem({
  icon,
  value,
  label,
  gradient = "from-primary/20 to-secondary/10",
  animated = true,
}: StatItemProps) {
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-lg border border-base-300",
        "bg-gradient-to-br from-bg-secondary/50 to-bg-primary/30",
        "hover:border-gray-600 transition-all duration-300",
        "hover:shadow-lg hover:shadow-primary/5"
      )}
    >
      {/* Geometric accent line */}
      <div
        className={cn(
          "absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r opacity-60",
          gradient
        )}
      />

      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "p-2 rounded-lg bg-gradient-to-br border border-base-300/50",
                gradient,
                "group-hover:scale-105 transition-transform duration-200"
              )}
            >
              <div className="text-primary">{icon}</div>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="metric-number-small text-primary">
            {animated && typeof value === "number" ? (
              <NumberTicker value={value} />
            ) : (
              value
            )}
          </div>
          <div className="metric-label text-base-content/70">{label}</div>
        </div>
      </div>

      {/* Hover glow effect */}
      <div
        className={cn(
          "absolute inset-0 bg-gradient-to-br opacity-0 group-hover:opacity-5 transition-opacity duration-300",
          gradient
        )}
      />
    </div>
  );
}

export function QuickStats({
  stats,
  className,
  loading = false,
  error,
}: QuickStatsProps) {
  const statsItems = [
    {
      icon: <Star className="h-5 w-5" />,
      value: stats.totalStars,
      label: "Total Stars",
      gradient: "from-yellow-500/20 to-yellow-600/10",
    },
    {
      icon: <GitFork className="h-5 w-5" />,
      value: stats.totalForks,
      label: "Total Forks",
      gradient: "from-blue-500/20 to-blue-600/10",
    },
    {
      icon: <Users className="h-5 w-5" />,
      value: stats.followers,
      label: "Followers",
      gradient: "from-green-500/20 to-green-600/10",
    },
    {
      icon: <BookOpen className="h-5 w-5" />,
      value: stats.publicRepos,
      label: "Public Repos",
      gradient: "from-purple-500/20 to-purple-600/10",
    },
    {
      icon: <GitCommit className="h-5 w-5" />,
      value: stats.totalCommits,
      label: "Total Commits",
      gradient: "from-primary/20 to-secondary/10",
    },
    {
      icon: <Calendar className="h-5 w-5" />,
      value: `${stats.accountAge} Years`,
      label: "Account Age",
      gradient: "from-cyan-500/20 to-cyan-600/10",
      animated: false,
    },
  ];

  if (loading) {
    return (
      <div className={cn("space-y-4", className)}>
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 rounded-lg  border border-base-300">
            <TrendingUp className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h3 className="title-card text-primary">GitHub Statistics</h3>
            <p className="text-sm text-neutral-content">
              Key metrics from your GitHub profile
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="rounded-lg border border-base-300 /50 p-4"
            >
              <div className="animate-pulse space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 bg-base-100 rounded-lg" />
                </div>
                <div className="space-y-2">
                  <div className="h-6 bg-base-100 rounded w-16" />
                  <div className="h-4 bg-base-100 rounded w-20" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn("space-y-4", className)}>
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 rounded-lg  border border-base-300">
            <TrendingUp className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h3 className="title-card text-primary">GitHub Statistics</h3>
            <p className="text-sm text-neutral-content">
              Key metrics from your GitHub profile
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-error/20 bg-destructive/5 p-4">
          <div className="flex items-center gap-2 text-sm text-destructive">
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            {error}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("space-y-6", className)}>
      {/* Header - VoidZero Style */}
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-gradient-to-br from-primary/20 to-secondary/10 border border-base-300">
          <TrendingUp className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h3 className="title-card text-primary">GitHub Statistics</h3>
          <p className="text-sm text-neutral-content">
            Key metrics from your GitHub profile
          </p>
        </div>
      </div>

      {/* Stats Grid - VoidZero Style */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {statsItems.map((item, index) => (
          <StatItem
            key={index}
            icon={item.icon}
            value={item.value}
            label={item.label}
            gradient={item.gradient}
            animated={item.animated}
          />
        ))}
      </div>
    </div>
  );
}
