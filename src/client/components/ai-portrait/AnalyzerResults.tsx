/**
 * AnalyzerResults Component
 *
 * 展示 12 项结构化分析结果
 */

import { useTranslation } from "react-i18next";
import type { AnalysisItem } from "@/shared/types/ai/core";

interface AnalyzerResultsProps {
  items: AnalysisItem[];
}

/**
 * 分析项标签映射
 */
const ITEM_LABELS: Record<string, { en: string; zh: string }> = {
  commit_density: { en: "Commit Density", zh: "提交密度" },
  commit_consistency: { en: "Commit Consistency", zh: "提交一致性" },
  commit_activity_type: { en: "Activity Type", zh: "活动类型" },
  commit_sentiment: { en: "Commit Sentiment", zh: "提交情感" },
  active_hours: { en: "Active Hours", zh: "活跃时间" },
  weekend_dev: { en: "Weekend Dev", zh: "周末开发" },
  long_pause_gaps: { en: "Pause Gaps", zh: "间隔分析" },
  language_diversity: { en: "Language Diversity", zh: "语言多样性" },
  experimental_ratio: { en: "Experimental Ratio", zh: "实验项目" },
  star_to_follower_ratio: { en: "Star/Follower", zh: "Star/关注比" },
  project_type: { en: "Project Type", zh: "项目类型" },
  tech_stack_list: { en: "Tech Stack", zh: "技术栈" },
  open_source_contribution: { en: "OSS Contribution", zh: "开源贡献" },
};

/**
 * 获取分析项标签
 */
function getItemLabel(name: string, locale: string): string {
  const labels = ITEM_LABELS[name];
  if (!labels) return name;
  return locale.startsWith("zh") ? labels.zh : labels.en;
}

/**
 * 格式化分析值
 */
function formatValue(value: string): string {
  // 尝试解析 JSON 数组
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.join(", ");
    }
  } catch {
    // 不是 JSON，直接返回
  }
  return value;
}

export function AnalyzerResults({ items }: AnalyzerResultsProps) {
  const { t, i18n } = useTranslation();

  // 分组：算法分析 vs LLM 分析
  const algorithmItems = items.filter((item) => !item.usedLLM);
  const llmItems = items.filter((item) => item.usedLLM);

  return (
    <div className="bg-base-200 rounded-lg p-4">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-base-content/50 mb-3 flex items-center gap-2">
        <ChartIcon />
        {t("portrait.analyzer.label", "Multi-Item Analysis")}
        <span className="badge badge-ghost badge-xs">
          {items.length} items
        </span>
      </h4>

      <div className="space-y-4">
        {/* 算法分析项 */}
        {algorithmItems.length > 0 && (
          <div>
            <p className="text-xs text-base-content/40 mb-2">
              {t("portrait.analyzer.algorithm", "Algorithm Analysis")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {algorithmItems.map((item) => (
                <div
                  key={item.name}
                  className="flex flex-col p-2 bg-base-100 rounded text-sm"
                >
                  <span className="text-xs text-base-content/50">
                    {getItemLabel(item.name, i18n.language)}
                  </span>
                  <span className="font-medium text-base-content truncate" title={formatValue(item.value)}>
                    {formatValue(item.value)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LLM 分析项 */}
        {llmItems.length > 0 && (
          <div>
            <p className="text-xs text-base-content/40 mb-2 flex items-center gap-1">
              <SparklesIcon />
              {t("portrait.analyzer.llm", "LLM Analysis")}
            </p>
            <div className="space-y-2">
              {llmItems.map((item) => (
                <div
                  key={item.name}
                  className="p-2 bg-base-100 rounded text-sm"
                >
                  <span className="text-xs text-base-content/50 block">
                    {getItemLabel(item.name, i18n.language)}
                  </span>
                  <span className="font-medium text-base-content">
                    {formatValue(item.value)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Icons
function ChartIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
      />
    </svg>
  );
}

function SparklesIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-3 w-3"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"
      />
    </svg>
  );
}

