/**
 * AnalysisDetailDrawer Component
 *
 * Detail drawer for viewing AI Analysis information:
 * - Overview: status, created/updated time, versions
 * - Analysis Result: finalText, insight/portrait, analyzerOutput (collapsible)
 * - Processing metrics
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  X,
  Copy,
  Clock,
  Calendar,
  Tag,
  Brain,
  ChevronDown,
  ChevronRight,
  Check,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { useAnalysisManagerStore } from "../../stores/analysis-manager-store";
import { apiGet } from "../../lib/api-client";
import type { AnalysisDetailResponse, AnalysisResult } from "@/shared/types/ai/analysis";

export function AnalysisDetailDrawer() {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");

  const {
    isDrawerOpen,
    selectedAnalysisId,
    detailData,
    isLoadingDetail,
    closeDrawer,
    setDetailData,
    setIsLoadingDetail,
  } = useAnalysisManagerStore();

  // Fetch detail when drawer opens
  useEffect(() => {
    if (isDrawerOpen && selectedAnalysisId && !detailData) {
      setIsLoadingDetail(true);
      apiGet<AnalysisDetailResponse>(
        `/api/ai/analysis/detail?analysisId=${selectedAnalysisId}`
      )
        .then((data) => {
          setDetailData(data);
        })
        .catch((error) => {
          console.error("[AnalysisDetailDrawer] Fetch detail failed:", error);
          toast.error(isZh ? "加载详情失败" : "Failed to load details");
          setIsLoadingDetail(false);
        });
    }
  }, [isDrawerOpen, selectedAnalysisId, detailData, setDetailData, setIsLoadingDetail, isZh]);

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(isZh ? "已复制" : "Copied");
    } catch {
      toast.error(isZh ? "复制失败" : "Failed to copy");
    }
  };

  return (
    <div className="drawer drawer-end z-50">
      <input
        id="analysis-detail-drawer"
        type="checkbox"
        className="drawer-toggle"
        checked={isDrawerOpen}
        onChange={() => { }}
      />
      <div className="drawer-side">
        <label
          className="drawer-overlay"
          onClick={closeDrawer}
        />
        <div className="menu bg-base-100 w-[400px] max-w-[90vw] min-h-full p-0">
          {/* Header */}
          <div className="sticky top-0 bg-base-100 z-10 p-4 border-b border-base-300 flex items-center justify-between">
            <h3 className="text-lg font-semibold">
              {isZh ? "分析详情" : "Analysis Details"}
            </h3>
            <button onClick={closeDrawer} className="btn btn-ghost btn-sm btn-circle">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Content */}
          <div className="p-4 space-y-4 overflow-y-auto">
            {isLoadingDetail ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : detailData ? (
              <>
                {/* Overview Section */}
                <OverviewSection data={detailData} isZh={isZh} />

                {/* Analysis Result Section */}
                {detailData.result && (
                  <AnalysisResultSection
                    result={detailData.result}
                    onCopy={handleCopyText}
                    isZh={isZh}
                  />
                )}

                {/* Error Section */}
                {detailData.error && (
                  <ErrorSection error={detailData.error} isZh={isZh} />
                )}
              </>
            ) : (
              <div className="text-center py-12 text-base-content/50">
                {isZh ? "无法加载详情" : "Failed to load details"}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// =================================================================
// Sub-components
// =================================================================

interface OverviewSectionProps {
  data: AnalysisDetailResponse;
  isZh?: boolean;
}

function OverviewSection({ data, isZh }: OverviewSectionProps) {
  const getStatusBadge = () => {
    if (data.status === "generating" || data.status === "analyzer" || data.status === "insight" || data.status === "gaze" || data.status === "writer") {
      return (
        <span className="badge badge-info badge-sm gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          {isZh ? "进行中" : "In Progress"}
        </span>
      );
    }
    if (data.status === "failed") {
      return (
        <span className="badge badge-error badge-sm gap-1">
          <AlertTriangle className="w-3 h-3" />
          {isZh ? "失败" : "Failed"}
        </span>
      );
    }
    return (
      <span className="badge badge-success badge-sm gap-1">
        <Check className="w-3 h-3" />
        {isZh ? "完成" : "Done"}
      </span>
    );
  };

  return (
    <div className="bg-base-200 rounded-lg p-4 space-y-3">
      <h4 className="font-medium flex items-center gap-2">
        <Tag className="w-4 h-4" />
        {isZh ? "概览" : "Overview"}
      </h4>

      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="flex items-center gap-2 text-base-content/60">
          <Calendar className="w-3 h-3" />
          {isZh ? "创建时间" : "Created"}
        </div>
        <div>{new Date(data.createdAt).toLocaleString(isZh ? "zh-CN" : "en-US")}</div>

        <div className="flex items-center gap-2 text-base-content/60">
          <Clock className="w-3 h-3" />
          {isZh ? "更新时间" : "Updated"}
        </div>
        <div>{new Date(data.updatedAt).toLocaleString(isZh ? "zh-CN" : "en-US")}</div>

        <div className="text-base-content/60">{isZh ? "状态" : "Status"}</div>
        <div>{getStatusBadge()}</div>

        {data.result?.pipelineVersion && data.result.pipelineVersion !== "unknown" && (
          <>
            <div className="text-base-content/60">{isZh ? "流水线版本" : "Pipeline Version"}</div>
            <div className="font-mono text-xs">{data.result.pipelineVersion}</div>
          </>
        )}

        {data.result?.analysisDataVersion && (
          <>
            <div className="text-base-content/60">{isZh ? "数据版本" : "Data Version"}</div>
            <div className="font-mono text-xs">{data.result.analysisDataVersion}</div>
          </>
        )}

        {data.result?.processingTime !== undefined && data.result.processingTime > 0 && (
          <>
            <div className="text-base-content/60">{isZh ? "处理时间" : "Processing Time"}</div>
            <div className="text-xs">{(data.result.processingTime / 1000).toFixed(1)}s</div>
          </>
        )}
      </div>
    </div>
  );
}

interface AnalysisResultSectionProps {
  result: AnalysisResult;
  onCopy: (text: string) => void;
  isZh?: boolean;
}

function AnalysisResultSection({ result, onCopy, isZh }: AnalysisResultSectionProps) {
  return (
    <div className="bg-base-200 rounded-lg p-4 space-y-3">
      <h4 className="font-medium flex items-center gap-2">
        <Brain className="w-4 h-4" />
        {isZh ? "分析结果" : "Analysis Result"}
      </h4>

      {/* Final Text */}
      {result.finalText && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-sm text-base-content/60">
              {isZh ? "最终文案" : "Final Text"}
            </span>
            <button
              onClick={() => onCopy(result.finalText)}
              className="btn btn-ghost btn-xs"
            >
              <Copy className="w-3 h-3" />
            </button>
          </div>
          <div className="bg-base-300 rounded p-3 text-sm whitespace-pre-wrap">
            {result.finalText}
          </div>
        </div>
      )}

      {/* Collapsible: Writer Text */}
      {result.writerText && result.writerText !== result.finalText && (
        <details className="collapse collapse-arrow bg-base-300 rounded-lg">
          <summary className="collapse-title text-sm font-medium min-h-0 py-2">
            {isZh ? "Writer 原始文案" : "Writer Original Text"}
          </summary>
          <div className="collapse-content">
            <div className="text-sm whitespace-pre-wrap">{result.writerText}</div>
          </div>
        </details>
      )}

      {/* Collapsible: Insight Text */}
      {result.insightText && (
        <details className="collapse collapse-arrow bg-base-300 rounded-lg">
          <summary className="collapse-title text-sm font-medium min-h-0 py-2">
            {isZh ? "洞见分析" : "Insight Analysis"}
          </summary>
          <div className="collapse-content">
            <div className="text-sm whitespace-pre-wrap">{result.insightText}</div>
          </div>
        </details>
      )}

      {/* Collapsible: Portrait Text */}
      {result.portraitText && (
        <details className="collapse collapse-arrow bg-base-300 rounded-lg">
          <summary className="collapse-title text-sm font-medium min-h-0 py-2">
            {isZh ? "凝视画像" : "Portrait Text"}
          </summary>
          <div className="collapse-content">
            <div className="text-sm whitespace-pre-wrap">{result.portraitText}</div>
          </div>
        </details>
      )}

      {/* Collapsible: Analyzer Output */}
      {result.analyzerOutput && (
        <details className="collapse collapse-arrow bg-base-300 rounded-lg">
          <summary className="collapse-title text-sm font-medium min-h-0 py-2">
            {isZh ? "12项分析" : "Analyzer Output"}
          </summary>
          <div className="collapse-content">
            <pre className="text-xs overflow-x-auto">
              {String(
                typeof result.analyzerOutput === "string"
                  ? result.analyzerOutput
                  : JSON.stringify(result.analyzerOutput, null, 2)
              )}
            </pre>
          </div>
        </details>
      )}
    </div>
  );
}

interface ErrorSectionProps {
  error: string;
  isZh?: boolean;
}

function ErrorSection({ error, isZh }: ErrorSectionProps) {
  return (
    <div className="bg-error/10 border border-error/20 rounded-lg p-4">
      <h4 className="font-medium flex items-center gap-2 text-error mb-2">
        <AlertTriangle className="w-4 h-4" />
        {isZh ? "错误信息" : "Error"}
      </h4>
      <p className="text-sm text-error/80">{error}</p>
    </div>
  );
}

