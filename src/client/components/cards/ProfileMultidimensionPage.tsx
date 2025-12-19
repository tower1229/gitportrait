
import { Footer } from "@/components/footer";
import { useEffect, useState } from "react";
import { ShareButton } from "@/components/share-button";
import { MultiDimensionCard } from "@/components/cards/MultiDimensionCard";
import { apiGet } from "@/lib/api-client";
import { CompleteUserResponse } from "@/types";
import { BingImg } from "@/components/bing-img";
import { BlurFade } from "../blur-fade";
import { cn } from "@/client/lib/utils";

interface ProfileMultiDimensionPageProps {
  username: string;
  hideMenu?: boolean;
  sharedData?: CompleteUserResponse;
  onDownloadStateChange?: (downloading: boolean) => void;
  backgroundId?: string;
  templateType?: string;
}

export function ProfileMultiDimensionPage({
  username,
  hideMenu = false,
  sharedData,
  onDownloadStateChange,
  backgroundId,
  templateType = "multidimension",
}: ProfileMultiDimensionPageProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  // CompleteUserResponse
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [isLoading, setIsLoading] = useState(!sharedData);
  const [loadingStage, setLoadingStage] = useState<string>("初始化...");
  const [error, setError] = useState<string | null>(null);
  const [performanceInfo, setPerformanceInfo] = useState<{
    responseTime: number;
    cached: boolean;
    version: string;
  } | null>(null);

  // Forward downloading state to parent component if the prop exists
  useEffect(() => {
    onDownloadStateChange?.(isDownloading);
  }, [isDownloading, onDownloadStateChange]);

  // 增强用户体验的数据获取
  useEffect(() => {
    if (!sharedData && username) {
      const fetchData = async () => {
        const startTime = Date.now();
        try {
          setIsLoading(true);
          setError(null);
          setLoadingStage("连接服务器...");

          setLoadingStage("获取数据中...");
          const result = await apiGet<CompleteUserResponse>("/api/github/data");

          setLoadingStage("处理数据...");

          // 收集性能信息
          const clientResponseTime = Date.now() - startTime;
          const serverResponseTime = result.metadata?.responseTime || 0;
          const cached = result.metadata?.cached || false;
          const version = result.metadata?.version || "unknown";

          setPerformanceInfo({
            responseTime: Math.max(clientResponseTime, serverResponseTime),
            cached,
            version,
          });

          setLoadingStage("渲染界面...");

          // 短暂延迟让用户看到"渲染界面"状态
          await new Promise((resolve) => setTimeout(resolve, 200));

          // 直接使用最优结构的返回数据
          setData(result);

          // 性能提示（仅在开发模式下显示）
          if (import.meta.env.DEV) {
            console.log(
              `🚀 页面加载完成: ${clientResponseTime}ms (${cached ? "缓存命中" : "新数据"
              })`
            );
          }
        } catch (err) {
          console.error("Error fetching GitHub data:", err);
          setError(
            err instanceof Error ? err.message : "网络连接错误，请检查网络连接"
          );
        } finally {
          setIsLoading(false);
          setLoadingStage("初始化...");
        }
      };

      fetchData();
    } else if (sharedData) {
      // 如果有共享数据，直接构建数据结构（无需适配器转换）
      setData(sharedData);
    }
  }, [username, sharedData]);

  // 增强的加载体验
  if (isLoading) {
    return (
      <div className="bg-gradient-to-b flex flex-col min-h-screen from-base-300 via-neutral to-base-100 text-base-content py-4 px-4 relative justify-center items-center">
        {/* 背景图片 */}
        <BingImg
          className="h-full object-cover w-full top-0 left-0 fixed"
          backgroundId={backgroundId}
          templateType={templateType}
        />

        {/* 增强的加载界面 */}
        <div className="text-center z-10 relative">
          <div className="mb-8">
            {/* 加载动画 */}
            <div className="border-t-primary-content rounded-full mx-auto border-4 border-primary-content/20 h-16 mb-4 animate-spin w-16"></div>

            {/* 加载阶段显示 */}
            <h2 className="font-semibold text-xl mb-2">正在生成多维度卡片</h2>
            <p className="text-sm mb-4 text-base-content/80">
              {loadingStage}
            </p>

            {/* 技术提示 */}
            <div className="space-y-1 text-xs text-base-content/60">
              <p>🚀 使用智能缓存技术，大幅提升加载速度</p>
              <p>📊 实时计算四维度评分数据</p>
              <p>✨ 统一数据类型优化版本</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 增强的错误处理体验
  if (error || !data) {
    const handleRetry = () => {
      setError(null);
      setIsLoading(true);
      setLoadingStage("重新连接...");

      // 触发重新获取数据
      setTimeout(() => {
        window.location.reload();
      }, 300);
    };

    const handleForceRefresh = async () => {
      setError(null);
      setIsLoading(true);
      setLoadingStage("强制刷新缓存...");

      try {
        // 强制刷新缓存
        const result = await apiGet<CompleteUserResponse>(
          "/api/github/data?invalidateCache=true"
        );
        setData(result);
        setIsLoading(false);
      } catch (err) {
        console.error("Force refresh failed:", err);
        setError(
          err instanceof Error ? err.message : "强制刷新失败，请稍后再试"
        );
        setIsLoading(false);
      }
      setLoadingStage("初始化...");
    };

    return (
      <div className="bg-gradient-to-b flex flex-col min-h-screen from-base-300 via-neutral to-base-100 text-base-content py-4 px-4 relative justify-center items-center">
        {/* 背景图片 */}
        <BingImg
          className="h-full object-cover w-full top-0 left-0 fixed"
          backgroundId={backgroundId}
          templateType={templateType}
        />

        {/* 增强的错误界面 */}
        <div className="max-w-md text-center z-10 relative">
          <div className="border rounded-lg bg-base-200/30 border-primary-content/20 mb-8 p-6 backdrop-blur-sm">
            {/* 错误图标 */}
            <div className="mb-4 text-red-400 text-4xl">⚠️</div>

            <h2 className="font-bold text-xl mb-4">数据加载失败</h2>
            <p className="text-sm mb-6 leading-relaxed text-base-content/80">
              {error || "无法获取用户数据，可能是网络连接问题或服务暂时不可用"}
            </p>

            {/* 操作按钮 */}
            <div className="space-y-3">
              <button
                onClick={handleRetry}
                className="btn btn-primary"
                disabled={isLoading}
              >
                {isLoading ? "重试中..." : "🔄 重新加载"}
              </button>

              <button
                onClick={handleForceRefresh}
                className="btn btn-primary"
                disabled={isLoading}
              >
                ⚡ 强制刷新缓存
              </button>
            </div>

            {/* 帮助提示 */}
            <div className="space-y-1 mt-6 text-xs text-base-content/60">
              <p>💡 建议：检查网络连接或稍后再试</p>
              <p>🔧 如果问题持续，请尝试强制刷新缓存</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 直接使用统一数据结构
  const { userData, multiDimensionScore } = data;

  return (
    <div className={cn("bg-gradient-to-b flex flex-col min-h-screen from-base-300 via-neutral to-base-100 text-base-content pb-4 px-4 relative justify-center sm:pb-8", isDownloading ? "pt-4" : "pt-20")}>
      {/* 背景图片 */}
      <BingImg
        className={
          "h-full object-cover w-full top-0 left-0 " +
          (isDownloading ? "absolute" : "fixed")
        }
        backgroundId={backgroundId}
        templateType={templateType}
      />

      {/* 主要内容 */}
      <div className="mx-auto w-content max-w-[100%] z-10 relative">
        {/* 导航栏 */}
        {!hideMenu && !isDownloading && (
          <div className="flex h-10 relative overflow-hidden justify-end">
            <ShareButton
              templateType="multidimension"
              setIsDownloadingAction={setIsDownloading}
            />
          </div>
        )}

        {/* 多维度卡片 */}
        <BlurFade delay={200}>
          {/* 性能反馈提示 */}
          {performanceInfo && performanceInfo.responseTime > 0 && (
            <div className="border rounded-lg bg-base-200/20 border-primary-content/10 mb-4 p-3 backdrop-blur-sm">
              <div className="flex text-sm items-center justify-between">
                <div className="flex gap-2 items-center">
                  {performanceInfo.cached ? (
                    <span className="text-green-400">⚡ 缓存命中</span>
                  ) : (
                    <span className="text-blue-400">🔄 实时数据</span>
                  )}
                  <span className="text-base-content/70">
                    加载时间: {performanceInfo.responseTime}ms
                  </span>
                </div>
                <div className="text-xs text-base-content/50">
                  {performanceInfo.version}
                </div>
              </div>
            </div>
          )}

          <MultiDimensionCard
            userProfile={userData}
            multiDimensionScore={multiDimensionScore}
            showUserStats={true}
            showDimensionBreakdown={true}
            showActivityChart={true}
            isDownloading={isDownloading}
            className="mt-4 mb-10"
          />
        </BlurFade>

        {/* Footer */}
        <BlurFade delay={1300}>
          <Footer showQrcode showStyle={2} templateType={templateType} />
        </BlurFade>
      </div>
    </div>
  );
}
