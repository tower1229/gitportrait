/**
 * ProTraitSummary Component
 *
 * 摘要卡片组件，显示最终优化后的文案
 */

import { useTranslation } from "react-i18next";

interface ProTraitSummaryProps {
  finalText: string;
  processingTime: number;
  pipelineVersion: string;
}

export function ProTraitSummary({
  finalText,
  processingTime,
  pipelineVersion,
}: ProTraitSummaryProps) {
  const { t } = useTranslation();

  // 格式化处理时间
  const formatTime = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  return (
    <div className="bg-gradient-to-br from-primary/10 to-secondary/10 rounded-lg p-4 border border-primary/20">
      <div className="flex items-start justify-between mb-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-primary">
          {t("portrait.summary.label", "AI Analysis")}
        </h4>
        <div className="flex items-center gap-2">
          <span className="badge badge-ghost badge-xs">
            {pipelineVersion}
          </span>
          <span className="text-xs text-base-content/50">
            {formatTime(processingTime)}
          </span>
        </div>
      </div>

      <blockquote className="text-base font-medium text-base-content leading-relaxed border-l-4 border-primary pl-4">
        {finalText}
      </blockquote>

      {/* 四阶段完成标记 */}
      <div className="flex items-center gap-1 mt-4 text-xs text-base-content/40">
        <span className="badge badge-success badge-xs">✓</span>
        <span>Analyzer</span>
        <span className="badge badge-success badge-xs">✓</span>
        <span>Deep</span>
        <span className="badge badge-success badge-xs">✓</span>
        <span>Writer</span>
        <span className="badge badge-success badge-xs">✓</span>
        <span>Critic</span>
      </div>
    </div>
  );
}

