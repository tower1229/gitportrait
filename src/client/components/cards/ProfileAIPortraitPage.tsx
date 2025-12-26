import React from "react";
import { Footer } from "@/components/footer";
import { useEffect, useState, useRef } from "react";
import { ShareButton } from "@/components/share-button";
import { apiGet } from "@/lib/api-client";
import { CompleteUserResponse } from "@/types";
import Loading from "@/components/loading";
import { BlurFade } from "../blur-fade";
import { cn } from "@/client/lib/utils";
import { getImageAverageColor } from "@/lib/utils/image-color";

interface ProfileAIPortraitPageProps {
    username: string;
    hideMenu?: boolean;
    sharedData?: CompleteUserResponse;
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
    const { userData } = data;

    return (
        <div
            className={cn(
                "flex flex-col min-h-screen text-base-content pb-4 px-4 relative sm:pb-8",
                isDownloading ? "pt-4" : "pt-20"
            )}
            style={{ backgroundColor }}
        >
            {/* 主要内容 */}
            <div className="mx-auto w-full max-w-full z-10 relative">
                {/* 导航栏 */}
                {!hideMenu && !isDownloading && (
                    <div className="flex h-10 relative overflow-hidden justify-end mb-4">
                        <ShareButton
                            templateType="ai-portrait"
                            setIsDownloadingAction={setIsDownloading}
                        />
                    </div>
                )}

                {/* 图片容器 - 居中偏上1/3位置 */}
                <div className="relative w-full flex justify-center" style={{ marginTop: "calc(33vh - 10rem)" }}>
                    <div className="relative w-full max-w-full">
                        {/* 模糊遮罩层 - 四周半透明模糊效果 */}
                        <div className="absolute inset-0 z-10 pointer-events-none">
                            {/* 顶部模糊 */}
                            <div
                                className="absolute top-0 left-0 right-0 h-32"
                                style={{
                                    background: `linear-gradient(to bottom, ${hexToRgba(backgroundColor, 1)}, ${hexToRgba(backgroundColor, 0)})`,
                                    backdropFilter: "blur(20px)",
                                }}
                            />
                            {/* 底部模糊 */}
                            <div
                                className="absolute bottom-0 left-0 right-0 h-32"
                                style={{
                                    background: `linear-gradient(to top, ${hexToRgba(backgroundColor, 1)}, ${hexToRgba(backgroundColor, 0)})`,
                                    backdropFilter: "blur(20px)",
                                }}
                            />
                            {/* 左侧模糊 */}
                            <div
                                className="absolute top-0 bottom-0 left-0 w-32"
                                style={{
                                    background: `linear-gradient(to right, ${hexToRgba(backgroundColor, 1)}, ${hexToRgba(backgroundColor, 0)})`,
                                    backdropFilter: "blur(20px)",
                                }}
                            />
                            {/* 右侧模糊 */}
                            <div
                                className="absolute top-0 bottom-0 right-0 w-32"
                                style={{
                                    background: `linear-gradient(to left, ${hexToRgba(backgroundColor, 1)}, ${hexToRgba(backgroundColor, 0)})`,
                                    backdropFilter: "blur(20px)",
                                }}
                            />
                        </div>

                        {/* 图片 */}
                        <img
                            ref={imageRef}
                            src="/images/ai-portrait-demo.jpeg"
                            alt="AI Portrait"
                            className="w-full h-auto relative z-0"
                            onLoad={() => setImageLoaded(true)}
                            style={{
                                display: "block",
                            }}
                        />
                    </div>
                </div>

                {/* Footer */}
                <BlurFade delay={300}>
                    <Footer showQrcode showStyle={2} templateType={templateType} />
                </BlurFade>
            </div>
        </div>
    );
}

