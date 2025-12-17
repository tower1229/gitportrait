/**
 * ProTraitSummary Component
 *
 * 摘要卡片组件，显示最终优化后的文案
 */

import { useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";

interface ProTraitSummaryProps {
  finalText?: string | null;
  processingTime?: number | null;
  pipelineVersion?: string | null;
}

export function ProTraitSummary({
  finalText,
  processingTime,
  pipelineVersion,
}: ProTraitSummaryProps) {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");

  // 格式化处理时间（处理空值）
  const formatTime = (ms: number | null | undefined): string => {
    if (ms == null || isNaN(ms)) return "-";
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  // 空数据状态
  if (!finalText) {
    return (
      <div className="bg-base-200 rounded-lg p-6 text-center">
        <AlertCircle className="w-8 h-8 mx-auto mb-3 text-base-content/30" />
        <p className="text-sm text-base-content/50">
          {isZh ? "暂无分析结果" : "No analysis result available"}
        </p>
        <p className="text-xs text-base-content/30 mt-1">
          {isZh
            ? "这可能是旧版本数据，请点击下方按钮重新生成"
            : "This may be legacy data. Please regenerate below."}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-base-200 rounded-lg p-4">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 text-xs text-base-content/50">
          {pipelineVersion && (
            <span className="badge badge-ghost badge-xs">{pipelineVersion}</span>
          )}
          {processingTime != null && !isNaN(processingTime) && (
            <span>{formatTime(processingTime)}</span>
          )}
        </div>
      </div>

      <p className="text-sm text-base-content/80 leading-relaxed whitespace-pre-wrap">
        {finalText}
      </p>
    </div>
  );
}

