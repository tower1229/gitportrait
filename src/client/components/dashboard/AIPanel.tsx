// V5.1 Dashboard Feature - AIPanel Component (V5 Reconstruction)
// Created: 2025-01-30
// Purpose: AI 功能面板 - V5 重构占位符


import React from "react";
import { DashboardCard } from "./DashboardLayout";
import {
  Construction,
  Sparkles,
  Crown,
  Brain,
  Zap,
  Bot,
  Rocket,
  AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
// Card components replaced with DaisyUI classes
// Badge component replaced with DaisyUI badge class // Badge component replaced with DaisyUI badge class;

interface AIPanelProps {
  userId: string;
  username: string;
  className?: string;
  loading?: boolean;
  error?: string;
  isMobile?: boolean;
  isPro?: boolean; // 从父组件传递subscription状态
}

export function AIPanel({
  userId,
  username,
  className,
  loading = false,
  error,
  isMobile = false,
  isPro = false,
}: AIPanelProps) {
  const isProUser = isPro;

  return (
    <DashboardCard
      title="AI Profile Description"
      description="V5 Architecture Under Development"
      icon={
        <div className="flex items-center gap-1">
          <Construction className="h-4 w-4 text-amber-500" />
          {isProUser && <Crown className="h-3 w-3 text-amber-500" />}
        </div>
      }
      loading={loading}
      error={error}
      className={cn("lg:col-span-2", className)}
    >
      {!loading && !error && (
        <div className="space-y-4">
          {/* V5 重构通知 */}
          <div className="border border-dashed border-amber-300 bg-amber-50 card">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <h3 className="font-medium text-amber-800">
                  AI Description Generation
                </h3>
              </div>
              <p className="text-sm text-amber-700 mb-4">
                Generate AI-powered descriptions for your GitHub profile using our advanced analysis.
              </p>
              <div className="grid grid-cols-2 gap-2 mb-4">
                <div className="flex flex-col items-center gap-1 p-2 bg-white rounded border">
                  <div className="text-xs font-medium text-gray-600">Commit</div>
                  <div className="text-sm font-bold text-gray-900">✓</div>
                </div>
                <div className="flex flex-col items-center gap-1 p-2 bg-white rounded border">
                  <div className="text-xs font-medium text-gray-600">Collaboration</div>
                  <div className="text-sm font-bold text-gray-900">✓</div>
                </div>
                <div className="flex flex-col items-center gap-1 p-2 bg-white rounded border">
                  <div className="text-xs font-medium text-gray-600">Influence</div>
                  <div className="text-sm font-bold text-gray-900">✓</div>
                </div>
                <div className="flex flex-col items-center gap-1 p-2 bg-white rounded border">
                  <div className="text-xs font-medium text-gray-600">Exploration</div>
                  <div className="text-sm font-bold text-gray-900">✓</div>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-amber-700">
                    Analysis Progress
                  </span>
                  <span className="text-amber-700">
                    60%
                  </span>
                </div>
                <div className="w-full bg-amber-200 rounded-full h-1.5">
                  <div
                    className="bg-amber-600 h-1.5 rounded-full transition-all duration-300"
                    style={{ width: "60%" }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* AI 分析结果 */}
          <div className="w-full bg-blue-50 rounded border border-blue-200 p-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-medium text-blue-800">
                AI Analysis Result
              </span>
            </div>
            <p className="text-xs text-blue-700 mt-1">
              Based on your GitHub activity patterns, you are a collaborative developer with strong code quality focus.
            </p>
          </div>

          {/* AI 建议 */}
          <div className="p-3 bg-blue-50 rounded border">
            <div className="text-lg font-bold text-blue-600">
              AI Suggestions
            </div>
            <div className="text-xs text-blue-700">
              Consider contributing to more open source projects to increase your influence score.
            </div>
          </div>
          <div className="p-3 bg-purple-50 rounded border">
            <div className="text-lg font-bold text-purple-600">
              {isProUser ? "Pro" : "Free"}
            </div>
            <div className="text-xs text-purple-700">
              Plan Type
            </div>
          </div>
          <div className="p-3 bg-green-50 rounded border">
            <div className="text-lg font-bold text-green-600">
              16d
            </div>
            <div className="text-xs text-green-700">
              Est. Completion
            </div>
          </div>
        </div>
      )}
    </DashboardCard>
  );
}
