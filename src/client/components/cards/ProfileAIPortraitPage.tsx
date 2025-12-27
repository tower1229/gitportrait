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
import { LiquidGlassBlock } from "@/components/MultiDimension";
import { OptimizedImage } from "@/components/ui/OptimizedImage";
import { AnalyzerResults } from "@/components/ai-portrait";
import { formatNumber } from "@/components/MultiDimension/utils";
import { Link } from "react-router-dom";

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
    backgroundId,
    templateType = "ai-portrait",
}: ProfileAIPortraitPageProps) {
    const [isDownloading, setIsDownloading] = useState(false);
    const [data, setData] = useState<CompleteUserResponse | null>(null);
    const [isLoading, setIsLoading] = useState(!sharedData);
    const [error, setError] = useState<string | null>(null);
    const [backgroundColor, setBackgroundColor] = useState<string>("#1a1a1a");
    const [imageLoaded, setImageLoaded] = useState(false);
    const imageRef = useRef<HTMLImageElement>(null);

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

    // 计算图片平均色值
    useEffect(() => {
        const calculateAverageColor = async () => {
            const imageUrl = "/images/ai-portrait-demo.jpeg";
            try {
                const avgColor = await getImageAverageColor(imageUrl);
                setBackgroundColor(avgColor);
            } catch (err) {
                console.error("Failed to calculate average color:", err);
                // 使用默认背景色
                setBackgroundColor("#1a1a1a");
            }
        };

        if (imageLoaded) {
            calculateAverageColor();
        }
    }, [imageLoaded]);

    // ========== 所有 Hooks 必须在条件返回之前调用 ==========
    // 判断是否为分享卡片场景（在 hook 调用之前确定，避免违反 Hooks 规则）
    // 使用 useMemo 确保值稳定，避免在渲染过程中改变
    const isSharedCard = useMemo(
        () => !!sharedData && "analysisResult" in sharedData,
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
        isLoading: isAnalysisLoading,
    } = useAIAnalysis(shouldEnableAnalysis);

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

    // 直接使用统一数据结构
    const { userData, multiDimensionScore } = data;

    // 确定使用的 AI 分析数据
    const analysisResult = isSharedCard
        ? (sharedData as SharedCardResponse).analysisResult
        : analysisResultFromHook;

    // 判断是否有 AI 分析结果（用于控制分享按钮）
    const hasAnalysisResult = isSharedCard
        ? !!(sharedData as SharedCardResponse).analysisResult
        : analysisStatus?.status === "done" && !!analysisStatus.analysisId;

    return (
        <div
            className={cn(
                "flex flex-col min-h-screen text-base-content pb-4 relative sm:pb-8",
                isDownloading ? "pt-4" : "pt-16"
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
                        />
                    </div>
                )}
                {/* 主要内容 */}
                {/* 图片容器 - 居中偏上1/3位置 */}
                <div className="relative w-full flex justify-center" >
                    <div className="relative w-full max-w-full">
                        {/* 底层：原始图片 */}
                        <img
                            ref={imageRef}
                            src="/images/ai-portrait-demo.jpeg"
                            alt="AI Portrait"
                            className="w-full h-auto relative z-0"
                            onLoad={() => setImageLoaded(true)}
                        />

                        {/* 上层：中间透明、四周为图片平均色的遮罩层 */}
                        <div
                            className="absolute inset-0 z-10 pointer-events-none"
                            style={{
                                background: `radial-gradient(ellipse 50% 50% at center,
                                    transparent 0%,
                                    transparent 50%,
                                    ${hexToRgba(backgroundColor, 1)} 100%)`,
                            }}
                        />
                    </div>
                </div>

                {/* 信息卡片 */}
                <div className="px-4 mb-8 ">
                    {/* Slogan */}
                    {analysisResult?.finalText && (
                        <p className="text-base text-center sm:text-lg md:text-xl my-6 sm:my-8 font-serif">
                            {analysisResult.finalText}
                        </p>
                    )}
                    <div className="p-3 max-w-2xl w-full rounded-lg border border-base-content/50 bg-base-200/20 mb-8">
                        {/* 第一行：头像 + GitHub 名称 */}
                        <div className="flex items-center gap-4">
                            <OptimizedImage
                                src={userData.avatarUrl}
                                alt={userData.login}
                                className="w-15 h-15 rounded-full object-cover"
                            />
                            <div className="flex-1">
                                <h2 className="semibold">
                                    {userData.name}
                                </h2>
                                {/* 第二行：三组数据 */}
                                <div className="flex items-center gap-6 sm:gap-8">
                                    {/* 综合等级 */}
                                    <div className="flex flex-col flex-1">
                                        <span className="text-sm text-primary">
                                            {userData.totalStars}
                                        </span>
                                        <span className="text-xs text-base-content/70">Stars</span>
                                    </div>
                                    {/* Commit 数 */}
                                    <div className="flex flex-col flex-1">
                                        <span className="text-sm text-primary">
                                            {formatNumber(userData.commits)}
                                        </span>
                                        <span className="text-xs text-base-content/70">Commits</span>
                                    </div>
                                    {/* 仓库数 */}
                                    <div className="flex flex-col flex-1">
                                        <span className="text-sm text-primary">
                                            {formatNumber(userData.contributedRepos)}
                                        </span>
                                        <span className="text-xs text-base-content/70">Repos</span>
                                    </div>
                                    {/* followers */}
                                    <div className="flex flex-col flex-1">
                                        <span className="text-sm text-primary">
                                            {formatNumber(userData.followers)}
                                        </span>
                                        <span className="text-xs text-base-content/70">Followers</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                    </div>

                    {/* 第四行：Multi-Item Analysis */}
                    {analysisResult?.analyzerOutput &&
                        analysisResult.analyzerOutput.length > 0 && (
                            <AnalyzerResults
                                items={analysisResult.analyzerOutput}
                                lightMode
                            />
                        )}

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

