import { useState } from "react";
import { Footer } from "@/components/footer";
import type { SharedCardResponse } from "@/types";
import { BlurFade } from "../blur-fade";
import { getImageAverageColor } from "@/lib/utils/image-color";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatProjectTypeArray, formatTechStackList } from "@/lib/utils/analyzer-formatter";
import { extractPeakTime } from "@/components/ai-analysis/field-mappings";
import type { AnalysisItem } from "@/shared/types/ai/core";

// The legacy card is read-only and receives its data from /shared/:token.
export function ProfileAIPortraitPage({ sharedData }: { sharedData: SharedCardResponse }) {
    const { userData, analysisResult, portraitResult } = sharedData;
    const imageUrl = portraitResult?.imageUrl;
    const currentImageUrl = imageUrl && /^(?:\/api\/|https?:\/\/)/.test(imageUrl)
        ? imageUrl
        : portraitResult?.id
          ? `/api/ai/portrait/view/${portraitResult.id}`
          : null;
    const [tint, setTint] = useState<{ url: string; color: string }>();
    const [failedUrl, setFailedUrl] = useState<string>();
    const backgroundColor = tint && tint.url === currentImageUrl ? tint.color : "#1a1a1a";
    const { t } = useTranslation();

    // 将十六进制颜色转换为 rgba
    const hexToRgba = (hex: string, alpha: number = 1): string => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    // 如果图片 URL 不存在，显示错误提示
    if (!currentImageUrl) {
        return (
            <div className="flex min-h-screen bg-base-100 text-base-content items-center justify-center">
                <div className="text-center max-w-md mx-auto px-4">
                    <h2 className="font-bold mb-4 text-2xl">{t("errors.noPortraitImage")}</h2>
                    <Link to="/" className="btn btn-primary mt-4">
                        {t("cta.generatePortrait")}
                    </Link>
                </div>
            </div>
        );
    }

    // 数据提取辅助函数
    const getAnalysisItem = (name: string): AnalysisItem | undefined => {
        if (!analysisResult?.analyzerOutput) return undefined;
        return analysisResult.analyzerOutput.find((item) => item.name === name);
    };

    const extractTotalCommitOutput = (): string => {
        const item = getAnalysisItem("total_commit_output");
        if (!item || !item.value || item.value === "requires_time_stats") {
            return "-";
        }
        try {
            const parsed = JSON.parse(item.value);
            if (typeof parsed === "object" && parsed.totalCommits !== undefined) {
                return Number(parsed.totalCommits).toLocaleString("zh-CN");
            }
        } catch {
            // Ignore parse errors
        }
        return "-";
    };

    // 从 busiest_day 值中提取最忙的一天和提交数
    const extractBusiestDay = (): string => {
        const item = getAnalysisItem("busiest_day");
        if (!item || !item.value) return "-";
        try {
            const parsed = JSON.parse(item.value);
            if (typeof parsed === "object" && parsed.date !== undefined) {
                const commits = parsed.commits || 0;
                return `${parsed.date} （${commits} 次提交）`;
            }
        } catch {
            // 如果解析失败，返回原始值
        }
        return "-";
    };

    // 获取用户显示名称
    const displayName = userData.name || userData.login;

    return (
        <div
            className="flex flex-col min-h-screen text-base-content pt-0 pb-4 relative sm:pb-8"
            style={{ backgroundColor }}
        >
            <div className="relative max-w-md mx-auto" >
                {/* 主要内容 */}
                {/* 图片容器 - 居中偏上1/3位置 */}
                {failedUrl === currentImageUrl ? (
                    <div className="flex items-center justify-center py-16">
                        <div className="text-center max-w-md mx-auto px-4">
                            <h2 className="font-bold mb-4 text-2xl">{t("errors.imageLoadFailed")}</h2>
                            <button
                                onClick={() => window.location.reload()}
                                className="btn btn-primary mt-4"
                            >
                                {t("common.retry")}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="relative w-full flex justify-center" >
                        <div className="relative w-full max-w-full">
                            {/* 底层：原始图片 */}
                            <img
                                src={currentImageUrl}
                                alt="AI 电影肖像"
                                className="w-full h-auto relative z-0"
                                crossOrigin="anonymous"
                                onLoad={async () => {
                                    try {
                                        const color = await getImageAverageColor(currentImageUrl);
                                        setTint({ url: currentImageUrl, color });
                                    } catch {
                                        // Keep the dark background if the image cannot be sampled.
                                    }
                                }}
                                onError={() => setFailedUrl(currentImageUrl)}
                            />

                            {/* 上层：从上到下渐变遮罩层，79%透明，剩余为背景色 */}
                            <div
                                className="absolute inset-0 z-10 pointer-events-none"
                                style={{
                                    background: `linear-gradient(to bottom,
                                        transparent 0%,
                                        transparent 79%,
                                        ${hexToRgba(backgroundColor, 1)} 100%)`,
                                }}
                            />
                        </div>
                    </div>
                )}

                {/* 信息卡片 */}
                <div className="px-4 mb-8 ">
                    {/* 标题 */}
                    <h1 className="text-xl sm:text-2xl font-bold text-center my-4">
                        {t("portrait.pageTitle", { name: displayName })}
                    </h1>

                    {/* Slogan */}
                    {analysisResult?.finalText && (
                        <p className="text-base text-center sm:text-lg md:text-xl my-4 sm:my-6 font-serif">
                            {analysisResult.finalText}
                        </p>
                    )}

                    {/* 6宫格布局：分析数据展示 */}
                    <div className="grid grid-cols-3 mt-8">
                        {/* 1. 有时间统计的仓库提交数 */}
                        <div className="p-4 border-r border-b border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                已统计仓库提交数
                            </div>
                            <div className="text-sm font-medium text-base-content">
                                {extractTotalCommitOutput()} 次
                            </div>
                        </div>

                        {/* 2. Commit 数 */}
                        <div className="p-4 border-r border-b border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                累计提交数
                            </div>
                            <div className="text-sm font-medium text-base-content">
                                {userData.commits.toLocaleString("zh-CN")} 次
                            </div>
                        </div>

                        {/* 3. 最忙的一天 */}
                        <div className="p-4 border-b border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                {t("portrait.analyzer.busiestDay", "最繁忙的一天")}
                            </div>
                            <div className="text-xs font-medium text-base-content">
                                {extractBusiestDay()}
                            </div>
                        </div>

                        {/* 4. 项目类型 */}
                        <div className="p-4 border-r border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                {t("portrait.analyzer.projectType", "项目类型")}
                            </div>
                            <div className="text-xs font-medium text-base-content">
                                {(() => {
                                    const item = getAnalysisItem("project_type");
                                    if (!item) return "-";
                                    try {
                                        return formatProjectTypeArray(item.value);
                                    } catch {
                                        return "-";
                                    }
                                })()}
                            </div>
                        </div>

                        {/* 5. 活跃时段 */}
                        <div className="p-4 border-r border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                {t("portrait.analyzer.activeHours", "活跃时段")}
                            </div>
                            <div className="text-sm font-medium text-base-content">
                                {(() => {
                                    const item = getAnalysisItem("active_hours");
                                    if (!item) return "-";
                                    const peakTime = extractPeakTime(item.value);
                                    return peakTime || "-";
                                })()}
                            </div>
                        </div>

                        {/* 6. 技术栈 */}
                        <div className="p-4">
                            <div className="text-xs text-base-content/60 mb-1">
                                {t("portrait.analyzer.techStack", "技术栈")}
                            </div>
                            <div className="text-xs font-medium text-base-content">
                                {(() => {
                                    const item = getAnalysisItem("tech_stack_list");
                                    if (!item) return "-";
                                    try {
                                        const parsed = JSON.parse(item.value);
                                        if (Array.isArray(parsed)) {
                                            return parsed.slice(0, 3).join(", ");
                                        }
                                        return formatTechStackList(item.value);
                                    } catch {
                                        // 如果不是 JSON，尝试按逗号分割并取前两项
                                        if (item.value.includes(",")) {
                                            return item.value.split(",").slice(0, 2).map(s => s.trim()).join(", ");
                                        }
                                        return item.value;
                                    }
                                })()}
                            </div>
                        </div>
                    </div>

                </div>

                {/* Footer */}
                <BlurFade delay={300}>
                    <Footer showQrcode showStyle={2} templateType="ai-portrait" />
                </BlurFade>
            </div>
        </div>
    );
}

