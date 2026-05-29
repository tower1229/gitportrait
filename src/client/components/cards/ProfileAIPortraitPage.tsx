import React, { useEffect, useState, useRef, useMemo } from "react";
import { Footer } from "@/components/footer";
import { ShareButton } from "@/components/share-button";
import { apiGet } from "@/lib/api-client";
import { CompleteUserResponse, SharedCardResponse } from "@/types";
import Loading from "@/components/loading";
import { BlurFade } from "../blur-fade";
import { cn } from "@/client/lib/utils";
import { getImageAverageColor } from "@/lib/utils/image-color";
import { useAIAnalysis } from "@/hooks/use-ai-analysis";
import { useAIPortrait } from "@/hooks/use-ai-portrait";
import { useAIPortraitState } from "@/hooks/use-ai-portrait-state";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { formatProjectTypeArray, formatTechStackList } from "@/lib/utils/analyzer-formatter";
import { extractPeakTime } from "@/components/ai-analysis/field-mappings";
import type { AnalysisItem } from "@/shared/types/ai/core";

interface ProfileAIPortraitPageProps {
    username: string;
    hideMenu?: boolean;
    sharedData?: CompleteUserResponse | SharedCardResponse;
    onDownloadStateChange?: (downloading: boolean) => void;
    backgroundId?: string;
    templateType?: string;
}

export function ProfileAIPortraitPage({
    username,
    hideMenu = false,
    sharedData,
    onDownloadStateChange,
    templateType = "ai-portrait",
}: ProfileAIPortraitPageProps) {
    const [isDownloading, setIsDownloading] = useState(false);
    const [data, setData] = useState<CompleteUserResponse | null>(null);
    const [isLoading, setIsLoading] = useState(!sharedData);
    const [error, setError] = useState<string | null>(null);
    const [backgroundColor, setBackgroundColor] = useState<string>("#1a1a1a");
    const [imageLoadState, setImageLoadState] = useState<"loading" | "loaded" | "error">("loading");
    const imageRef = useRef<HTMLImageElement>(null);
    const { t, i18n } = useTranslation();

    // Forward downloading state to parent component if the prop exists
    useEffect(() => {
        onDownloadStateChange?.(isDownloading);
    }, [isDownloading, onDownloadStateChange]);

    // 获取用户数据
    useEffect(() => {
        if (!sharedData && username) {
            const fetchUserData = async () => {
                try {
                    setIsLoading(true);
                    setError(null);

                    const result = await apiGet<CompleteUserResponse>("/api/github/data");
                    setData(result);
                } catch (err) {
                    console.error("Error fetching user data:", err);
                    setError(
                        err instanceof Error ? err.message : "Failed to fetch user data"
                    );
                } finally {
                    setIsLoading(false);
                }
            };

            fetchUserData();
        } else if (sharedData) {
            // 如果有共享数据，直接构建数据结构
            setData(sharedData);
        }
    }, [username, sharedData]);

    // 将十六进制颜色转换为 rgba
    const hexToRgba = (hex: string, alpha: number = 1): string => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    // 动态色值计算将在图片加载完成后执行（见下方 useEffect）

    // ========== 所有 Hooks 必须在条件返回之前调用 ==========
    // 判断是否为分享卡片场景（在 hook 调用之前确定，避免违反 Hooks 规则）
    // 使用 useMemo 确保值稳定，避免在渲染过程中改变
    // 判断逻辑：检查是否为 SharedCardResponse（有 templateType 或 portraitResult/analysisResult）
    const isSharedCard = useMemo(
        () => !!sharedData && (
            "templateType" in sharedData ||
            "portraitResult" in sharedData ||
            "analysisResult" in sharedData
        ),
        [sharedData]
    );

    // 获取 AI 分析数据
    // 普通卡片场景：使用 useAIAnalysis hook（enabled=true）
    // 分享卡片场景：禁用 hook（enabled=false），使用 sharedData.analysisResult
    // 注意：必须始终调用 hook，不能条件调用，只能通过 enabled 参数控制行为
    // 使用 useMemo 确保 enabled 参数稳定
    const shouldEnableAnalysis = useMemo(() => !isSharedCard, [isSharedCard]);
    const {
        status: analysisStatus,
        result: analysisResultFromHook,
        fetchDetail: fetchAnalysisDetail,
    } = useAIAnalysis(shouldEnableAnalysis);

    // 获取 AI Portrait 数据（普通卡片场景）
    // 普通卡片场景：使用 useAIPortrait hook（enabled=true）
    // 分享卡片场景：禁用 hook（enabled=false），使用 sharedData.portraitResult
    const shouldEnablePortrait = useMemo(() => !isSharedCard, [isSharedCard]);
    const {
        status: portraitStatus,
        fetchDetail: fetchPortraitDetail,
    } = useAIPortrait(shouldEnablePortrait);

    // 使用 AI Portrait State 管理（仅普通卡片场景）
    const {
        currentAnalysisId,
        currentPortraitId,
        hasNewVersion,
        hasUnsavedChanges,
        updateAnalysis,
        applyToLink,
        isLoading: isAIPortraitStateLoading,
    } = useAIPortraitState(templateType, shouldEnableAnalysis && shouldEnablePortrait);

    // 获取 portraitId
    const portraitId = useMemo(() => {
        if (isSharedCard) {
            // 分享卡片场景：使用 portraitResult.id
            const portraitResult = (sharedData as SharedCardResponse)?.portraitResult;
            return portraitResult?.id || null;
        } else {
            // 普通卡片场景：优先使用 currentPortraitId（来自状态管理），否则使用 hook 返回的 portraitId
            return currentPortraitId || portraitStatus?.portraitId || null;
        }
    }, [isSharedCard, sharedData, portraitStatus, currentPortraitId]);

    // 当 currentAnalysisId 或 currentPortraitId 变化时，获取对应的详情数据
    useEffect(() => {
        if (isSharedCard) return; // 分享卡片场景不需要

        if (currentAnalysisId && currentAnalysisId !== analysisStatus?.analysisId) {
            // 如果 currentAnalysisId 与 status 中的不同，需要获取对应的详情
            // fetchDetail accepts optional ID parameter
            (fetchAnalysisDetail as (id?: string) => Promise<void>)(currentAnalysisId).catch((err) => {
                console.error("[ProfileAIPortraitPage] Failed to fetch analysis detail:", err);
            });
        }

        if (currentPortraitId && currentPortraitId !== portraitStatus?.portraitId) {
            // 如果 currentPortraitId 与 status 中的不同，需要获取对应的详情
            // fetchDetail accepts optional ID parameter
            (fetchPortraitDetail as (id?: string) => Promise<void>)(currentPortraitId).catch((err) => {
                console.error("[ProfileAIPortraitPage] Failed to fetch portrait detail:", err);
            });
        }
    }, [
        isSharedCard,
        currentAnalysisId,
        currentPortraitId,
        analysisStatus?.analysisId,
        portraitStatus?.portraitId,
        fetchAnalysisDetail,
        fetchPortraitDetail,
    ]);

    // 动态图片 URL 获取逻辑
    // 普通卡片场景（已登录）：优先使用 view 接口
    // 分享卡片场景：优先使用 R2 URL，如果不存在则使用 view 接口
    const currentImageUrl = useMemo(() => {
        // 分享卡片场景：优先使用 portraitResult.imageUrl，如果不存在则使用 view 接口
        if (isSharedCard) {
            const portraitResult = (sharedData as SharedCardResponse)?.portraitResult;
            // 如果有 imageUrl，检查格式
            if (portraitResult?.imageUrl) {
                const imageUrl = portraitResult.imageUrl;
                // 兼容旧数据：如果 imageUrl 是 R2 key 格式（不以 /api/ 或 http(s):// 开头），转换为 view 接口
                if (!imageUrl.startsWith("/api/") && !imageUrl.startsWith("http://") && !imageUrl.startsWith("https://") && portraitId) {
                    console.warn("[ProfileAIPortraitPage] Legacy imageUrl format detected, converting to view endpoint:", imageUrl);
                    return `/api/ai/portrait/view/${portraitId}`;
                }
                return imageUrl;
            }
            // 如果没有 imageUrl 但有 portraitId，使用 view 接口
            if (portraitId) {
                return `/api/ai/portrait/view/${portraitId}`;
            }
            return null;
        }

        // 普通卡片场景（已登录）：优先使用 view 接口
        if (portraitId) {
            return `/api/ai/portrait/view/${portraitId}`;
        }

        // 否则使用 portraitStatus 中的 imageUrl
        return portraitStatus?.imageUrl || null;
    }, [isSharedCard, sharedData, portraitStatus, portraitId]);

    // 当图片 URL 变化时，重置加载状态
    useEffect(() => {
        if (currentImageUrl) {
            setImageLoadState("loading");
        }
    }, [currentImageUrl]);

    // 动态色值计算：图片加载完成后计算平均色值
    useEffect(() => {
        const calculateColor = async () => {
            if (imageLoadState === "loaded" && currentImageUrl) {
                try {
                    const avgColor = await getImageAverageColor(currentImageUrl);
                    setBackgroundColor(avgColor);
                } catch (err) {
                    console.error("Failed to calculate average color:", err);
                    // 使用默认背景色
                    setBackgroundColor("#1a1a1a");
                }
            }
        };

        calculateColor();
    }, [imageLoadState, currentImageUrl]);

    // 图片加载成功处理
    const handleImageLoad = () => {
        setImageLoadState("loaded");
    };

    // 图片加载失败处理
    const handleImageError = () => {
        setImageLoadState("error");
    };

    // 如果正在加载，显示加载状态
    if (isLoading) {
        return <Loading />;
    }

    // 如果有错误，显示错误状态
    if (error || !data) {
        return (
            <div className="flex min-h-screen bg-base-100 text-base-content items-center justify-center">
                <div className="text-center">
                    <h2 className="font-bold mb-4 text-2xl">Failed to Load Data</h2>
                    <p className="mb-4 text-gray-400">
                        {error || "Unable to retrieve user data"}
                    </p>
                    <button
                        onClick={() => window.location.reload()}
                        className="btn btn-primary"
                    >
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    // 如果图片 URL 不存在，显示错误提示
    if (!currentImageUrl) {
        return (
            <div className="flex min-h-screen bg-base-100 text-base-content items-center justify-center">
                <div className="text-center max-w-md mx-auto px-4">
                    <h2 className="font-bold mb-4 text-2xl">{t("errors.noPortraitImage")}</h2>
                    <Link to="/" className="btn btn-primary mt-4">
                        {t("cta.generatePortrait", "Generate AI Portrait")}
                    </Link>
                </div>
            </div>
        );
    }

    // 直接使用统一数据结构
    const { userData } = data;

    // 确定使用的 AI 分析数据
    const analysisResult = isSharedCard
        ? (sharedData as SharedCardResponse).analysisResult
        : analysisResultFromHook;

    // 判断是否有 AI 分析结果（用于控制分享按钮）
    const hasAnalysisResult = isSharedCard
        ? !!(sharedData as SharedCardResponse).analysisResult
        : analysisStatus?.status === "done" && !!analysisStatus.analysisId;

    // 数据提取辅助函数
    const getAnalysisItem = (name: string): AnalysisItem | undefined => {
        if (!analysisResult?.analyzerOutput) return undefined;
        return analysisResult.analyzerOutput.find((item) => item.name === name);
    };

    // 从 commit_consistency 值中提取天数
    const extractStreakDays = (value: string): string => {
        if (!value) return "-";
        const match = value.match(/streak:\s*(\d+)\s*days?/i);
        if (match) {
            return `${match[1]} 天`;
        }
        // 处理其他格式
        if (value.toLowerCase().includes("consistent daily activity")) {
            return "持续活跃";
        }
        if (value.toLowerCase().includes("seasonal")) {
            return "季节性";
        }
        if (value.toLowerCase().includes("random")) {
            return "随机";
        }
        return value;
    };

    // 从 commit_density 值中提取 PerDay 数值
    const extractPerDay = (value: string): string => {
        if (!value) return "-";
        const match = value.match(/(\d+\.?\d*)\s*PerDay/i);
        if (match) {
            return match[1];
        }
        return "-";
    };

    const extractTotalCommitOutput = (): string => {
        const item = getAnalysisItem("total_commit_output");
        if (!item || !item.value || item.value === "requires_time_stats") {
            return "-";
        }
        try {
            const parsed = JSON.parse(item.value);
            if (typeof parsed === "object" && parsed.totalCommits !== undefined) {
                return Number(parsed.totalCommits).toLocaleString();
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
                return `${parsed.date} (${commits} commits)`;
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
            className={cn(
                "flex flex-col min-h-screen text-base-content pb-4 relative sm:pb-8",
                hideMenu ? "pt-0" : (isDownloading ? "pt-0" : "pt-16")
            )}
            style={{ backgroundColor }}
        >
            <div className="relative max-w-md mx-auto" >
                {/* 导航栏 */}
                {!hideMenu && !isDownloading && (
                    <div className="flex h-10 absolute right-2 top-4 overflow-hidden justify-end z-50">
                        <ShareButton
                            templateType="ai-portrait"
                            setIsDownloadingAction={setIsDownloading}
                            hasAnalysisResult={hasAnalysisResult}
                            hasNewVersion={hasNewVersion}
                            hasUnsavedChanges={hasUnsavedChanges}
                            onUpdateAnalysis={updateAnalysis}
                            onApplyToLink={applyToLink}
                            isAIPortraitLoading={isAIPortraitStateLoading}
                        />
                    </div>
                )}
                {/* 主要内容 */}
                {/* 图片容器 - 居中偏上1/3位置 */}
                {imageLoadState === "error" ? (
                    <div className="flex items-center justify-center py-16">
                        <div className="text-center max-w-md mx-auto px-4">
                            <h2 className="font-bold mb-4 text-2xl">{t("errors.imageLoadFailed")}</h2>
                            <button
                                onClick={() => window.location.reload()}
                                className="btn btn-primary mt-4"
                            >
                                {t("common.retry", "Retry")}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="relative w-full flex justify-center" >
                        <div className="relative w-full max-w-full">
                            {/* 底层：原始图片 */}
                            {currentImageUrl && (
                                <img
                                    ref={imageRef}
                                    src={currentImageUrl}
                                    alt="AI Portrait"
                                    className="w-full h-auto relative z-0"
                                    crossOrigin="anonymous"
                                    onLoad={handleImageLoad}
                                    onError={handleImageError}
                                />
                            )}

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
                        {/* 1. 总新增代码行数 */}
                        <div className="p-4 border-r border-b border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                {t("portrait.analyzer.totalLinesOfCode", "新增代码")}
                            </div>
                            <div className="text-sm font-medium text-base-content">
                                {extractTotalCommitOutput()} commits
                            </div>
                        </div>

                        {/* 2. Commit 数 */}
                        <div className="p-4 border-r border-b border-base-content/20">
                            <div className="text-xs text-base-content/60 mb-1">
                                {t("portrait.data.commits", "提交数")}
                            </div>
                            <div className="text-sm font-medium text-base-content">
                                {userData.commits.toLocaleString()} Commits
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
                                        return formatProjectTypeArray(item.value, i18n.language);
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

                    {/* 第五行：Generate Mine 按钮 */}
                    {/* <Link
                        to="/"
                        className="btn btn-primary btn-lg w-full mt-8 sm:mt-10"
                    >
                        Generate Mine
                    </Link> */}
                </div>

                {/* Footer */}
                <BlurFade delay={300}>
                    <Footer showQrcode showStyle={2} templateType={templateType} />
                </BlurFade>
            </div>
        </div>
    );
}

