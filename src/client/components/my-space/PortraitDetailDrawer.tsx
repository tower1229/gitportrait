/**
 * PortraitDetailDrawer Component (PRD-08)
 *
 * Detail drawer for viewing AI Portrait information:
 * - Overview: tagline, created time, versions
 * - Analysis: finalText, insight/portrait, analyzerOutput (collapsible)
 * - Image: large preview + download/copy
 * - Debug: errorMessage, processingTime, imagePrompt (collapsible)
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import {
  X,
  Download,
  Copy,
  ExternalLink,
  Clock,
  Calendar,
  Tag,
  Brain,
  Image as ImageIcon,
  Bug,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Check,
  Loader2,
} from "lucide-react";
import { usePortraitManagerStore } from "../../stores/portrait-manager-store";
import { usePortrait, type PortraitDetailItem } from "../../hooks/use-portrait";

export function PortraitDetailDrawer() {
  const { i18n } = useTranslation();
  const isZh = i18n.language?.startsWith("zh");

  const {
    isDrawerOpen,
    selectedPortraitId,
    detailData,
    isLoadingDetail,
    closeDrawer,
    setDetailData,
    setIsLoadingDetail,
  } = usePortraitManagerStore();

  const { fetchDetail } = usePortrait({ fetchQuota: false });

  // Fetch detail when drawer opens
  useEffect(() => {
    if (isDrawerOpen && selectedPortraitId && !detailData) {
      setIsLoadingDetail(true);
      fetchDetail(selectedPortraitId).then((data) => {
        setDetailData(data);
      });
    }
  }, [isDrawerOpen, selectedPortraitId, detailData, fetchDetail, setDetailData, setIsLoadingDetail]);

  const handleDownload = async () => {
    if (!detailData?.imageUrl) return;

    try {
      const response = await fetch(detailData.imageUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `portrait-${detailData.portraitId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(isZh ? "下载成功" : "Downloaded");
    } catch {
      toast.error(isZh ? "下载失败" : "Download failed");
    }
  };

  const handleCopyUrl = async () => {
    if (!detailData?.imageUrl) return;
    try {
      await navigator.clipboard.writeText(detailData.imageUrl);
      toast.success(isZh ? "已复制 URL" : "URL copied");
    } catch {
      toast.error(isZh ? "复制失败" : "Failed to copy");
    }
  };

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
        id="portrait-detail-drawer"
        type="checkbox"
        className="drawer-toggle"
        checked={isDrawerOpen}
        onChange={() => {}}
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
              {isZh ? "画像详情" : "Portrait Details"}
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

                {/* Image Section */}
                {detailData.imageUrl && (
                  <ImageSection
                    imageUrl={detailData.imageUrl}
                    onDownload={handleDownload}
                    onCopyUrl={handleCopyUrl}
                    isZh={isZh}
                  />
                )}

                {/* Analysis Section */}
                {detailData.result && (
                  <AnalysisSection
                    result={detailData.result}
                    onCopy={handleCopyText}
                    isZh={isZh}
                  />
                )}

                {/* Debug Section */}
                <DebugSection
                  data={detailData}
                  onCopy={handleCopyText}
                  isZh={isZh}
                />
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
  data: PortraitDetailItem;
  isZh?: boolean;
}

function OverviewSection({ data, isZh }: OverviewSectionProps) {
  const getStatusBadge = () => {
    if (data.analysisStatus === "generating" || data.imageStatus === "generating") {
      return (
        <span className="badge badge-info badge-sm gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          {isZh ? "进行中" : "In Progress"}
        </span>
      );
    }
    if (data.analysisStatus === "failed" || data.imageStatus === "failed") {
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

        {data.promptVersion && (
          <>
            <div className="text-base-content/60">{isZh ? "提示词版本" : "Prompt Version"}</div>
            <div className="font-mono text-xs">{data.promptVersion}</div>
          </>
        )}

        {data.result?.pipelineVersion && (
          <>
            <div className="text-base-content/60">{isZh ? "流水线版本" : "Pipeline Version"}</div>
            <div className="font-mono text-xs">{data.result.pipelineVersion}</div>
          </>
        )}
      </div>
    </div>
  );
}

interface ImageSectionProps {
  imageUrl: string;
  onDownload: () => void;
  onCopyUrl: () => void;
  isZh?: boolean;
}

function ImageSection({ imageUrl, onDownload, onCopyUrl, isZh }: ImageSectionProps) {
  return (
    <div className="bg-base-200 rounded-lg p-4 space-y-3">
      <h4 className="font-medium flex items-center gap-2">
        <ImageIcon className="w-4 h-4" />
        {isZh ? "图片" : "Image"}
      </h4>

      {/* Image Preview */}
      <div className="relative rounded-lg overflow-hidden bg-base-300">
        <img src={imageUrl} alt="Portrait" className="w-full" loading="lazy" />
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <button onClick={onDownload} className="btn btn-sm btn-outline flex-1 gap-1">
          <Download className="w-4 h-4" />
          {isZh ? "下载" : "Download"}
        </button>
        <button onClick={onCopyUrl} className="btn btn-sm btn-outline flex-1 gap-1">
          <Copy className="w-4 h-4" />
          {isZh ? "复制 URL" : "Copy URL"}
        </button>
        <a
          href={imageUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm btn-outline gap-1"
        >
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}

interface AnalysisResult {
  finalText: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  analyzerOutput?: any;
  insightText?: string;
  portraitText?: string;
  writerText?: string;
  pipelineVersion?: string;
  processingTime?: number;
  locale?: string;
}

interface AnalysisSectionProps {
  result: AnalysisResult;
  onCopy: (text: string) => void;
  isZh?: boolean;
}

function AnalysisSection({ result, onCopy, isZh }: AnalysisSectionProps) {
  return (
    <div className="bg-base-200 rounded-lg p-4 space-y-3">
      <h4 className="font-medium flex items-center gap-2">
        <Brain className="w-4 h-4" />
        {isZh ? "分析结果" : "Analysis"}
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

      {/* Collapsible: Insight Text */}
      {result.insightText ? (
        <details className="collapse collapse-arrow bg-base-300 rounded-lg">
          <summary className="collapse-title text-sm font-medium min-h-0 py-2">
            {isZh ? "洞见分析" : "Insight Analysis"}
          </summary>
          <div className="collapse-content">
            <div className="text-sm whitespace-pre-wrap">{result.insightText}</div>
          </div>
        </details>
      ) : null}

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

      {/* Processing Time */}
      {result.processingTime && (
        <div className="text-xs text-base-content/50 flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {isZh ? "处理时间" : "Processing time"}: {(result.processingTime / 1000).toFixed(1)}s
        </div>
      )}
    </div>
  );
}

interface DebugSectionProps {
  data: PortraitDetailItem;
  onCopy: (text: string) => void;
  isZh?: boolean;
}

function DebugSection({ data, onCopy, isZh }: DebugSectionProps) {
  const hasDebugInfo = data.error || data.imagePrompt;

  if (!hasDebugInfo) return null;

  return (
    <details className="collapse collapse-arrow bg-base-200 rounded-lg">
      <summary className="collapse-title font-medium flex items-center gap-2 min-h-0 py-3">
        <Bug className="w-4 h-4" />
        {isZh ? "调试信息" : "Debug Info"}
      </summary>
      <div className="collapse-content space-y-3">
        {/* Error Message */}
        {data.error && (
          <div className="space-y-1">
            <div className="text-sm text-error flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              {isZh ? "错误信息" : "Error"}
            </div>
            <div className="bg-error/10 text-error rounded p-2 text-sm">
              {data.error}
            </div>
          </div>
        )}

        {/* Image Prompt */}
        {data.imagePrompt && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm text-base-content/60">
                {isZh ? "图片提示词" : "Image Prompt"}
              </span>
              <button
                onClick={() => onCopy(data.imagePrompt!)}
                className="btn btn-ghost btn-xs"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
            <div className="bg-base-300 rounded p-2 text-xs font-mono whitespace-pre-wrap max-h-32 overflow-y-auto">
              {data.imagePrompt}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

