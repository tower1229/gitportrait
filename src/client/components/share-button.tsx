import {
  EllipsisVertical,
  ImageDown as ImageIcon,
  Copy as CopyIcon,
  RefreshCcw as RefreshIcon,
  Palette,
  ExternalLink,
  ArrowLeft,
  Check,
  Image as ImageCoverIcon,
} from "lucide-react";

import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  DrawerClose,
} from "@/components/ui/drawer";

import { useNavigate } from "react-router-dom";
import { toCanvas } from "html-to-image";
import toast from "react-hot-toast";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription } from "@/hooks/use-subscription";
import { useBackgroundStore, useShareLinksStore, generateShareLink } from "@/stores";
import { useState, useEffect } from "react";
import { TEMPLATES } from "@/constants/templates";
import { useTranslation } from "react-i18next";
import { apiPost } from "@/lib/api-client";

// Helper function to download image
function downloadImage(canvas: HTMLCanvasElement) {
  const link = document.createElement("a");
  link.download = `gitportrait-${Date.now()}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function ShareButton({
  setIsDownloadingAction,
  templateType,
  hasAnalysisResult,
  hasNewVersion,
  hasUnsavedChanges,
  onUpdateAnalysis,
  onApplyToLink,
  isAIPortraitLoading,
}: {
  setIsDownloadingAction: (isDownloading: boolean) => void;
  templateType: string;
  hasAnalysisResult?: boolean;
  hasNewVersion?: boolean;
  hasUnsavedChanges?: boolean;
  onUpdateAnalysis?: () => Promise<void>;
  onApplyToLink?: () => Promise<void>;
  isAIPortraitLoading?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { isPro } = useSubscription();

  // Use Zustand stores - per template
  const getShareLink = useShareLinksStore((state) => state.getShareLink);
  const refreshBackground = useBackgroundStore((state) => state.refreshBackground);
  // Subscribe directly to the specific template's background to trigger re-render on changes
  const backgroundId = useBackgroundStore((state) => state.backgrounds[templateType] ?? null);

  // Get share link for current template
  const shareLink = getShareLink(templateType);

  // Local state
  const [isMainDrawerOpen, setIsMainDrawerOpen] = useState(false);
  const [isThemePanelOpen, setIsThemePanelOpen] = useState(false);
  const [isChangingBackground, setIsChangingBackground] = useState(false);
  const [isSettingDynamicCover, setIsSettingDynamicCover] = useState(false);

  // Handle change background with loading feedback
  // Loading state is cleared when backgroundId changes from refresh-xxx to real ID
  const handleChangeBackground = () => {
    setIsChangingBackground(true);
    refreshBackground(templateType);
  };

  // Watch for background loading completion
  // When backgroundId changes from refresh-xxx to a real ID, loading is complete
  useEffect(() => {
    if (isChangingBackground && backgroundId && !backgroundId.startsWith("refresh-")) {
      // Use queueMicrotask to avoid synchronous setState in effect
      queueMicrotask(() => {
        setIsChangingBackground(false);
        setIsMainDrawerOpen(false);
        toast.success(t("share.backgroundChanged", "Background changed!"));
      });
    }
  }, [backgroundId, isChangingBackground, t]);

  // Handle template selection
  const handleTemplateSelect = (templateValue: string) => {
    navigate(`/git-card?template=${templateValue}`);
    setIsThemePanelOpen(false);
  };

  const saveAsImage = () => {
    setIsDownloadingAction(true);
    setTimeout(() => {
      const node = document.body;
      if (node) {
        // 检测是否为移动设备（宽度 < 768px）
        const isMobile = window.innerWidth < 768;

        // 根据设备类型设置像素密度
        // 移动端：保持高质量（pixelRatio = 1.5-2）
        // PC 端：降低像素密度以减少文件体积（pixelRatio = 1）
        const pixelRatio = isMobile
          ? Math.min(window.devicePixelRatio, 2)
          : 1;

        toCanvas(node, {
          canvasHeight: node.clientHeight * pixelRatio,
          canvasWidth: node.clientWidth * pixelRatio,
        })
          .then(function (canvas: HTMLCanvasElement) {
            downloadImage(canvas);
          })
          .catch(function (error) {
            console.error("Error saving image:", error);
          })
          .finally(() => {
            setIsDownloadingAction(false);
          });
      } else {
        throw new Error("Node not found");
      }
    }, 50);
  };

  const handleGenerateAndCopyLink = async (needUpdate = false) => {
    // Check if user is authenticated first
    if (!isAuthenticated) {
      toast.error(t("auth.signInRequired", "Please sign in to continue"));
      return;
    }

    // F8: Check if AI analysis is required for ai-portrait template
    if (templateType === "ai-portrait" && !hasAnalysisResult) {
      toast.error(t("gitCard.error.missingAnalysis"));
      return;
    }

    // If we already have a share URL, just copy it
    if (shareLink?.shareLink) {
      const fullUrl = `${shareLink.shareLink}`;
      navigator.clipboard.writeText(fullUrl);
      toast.success(t("share.linkCopied", "Link copied to clipboard!"));
      // Update background if needed
      if (needUpdate) {
        try {
          // CRITICAL: Get the latest backgroundId directly from store at execution time
          // This ensures we use the most recent value, not a stale closure value
          const currentBackgroundId = useBackgroundStore.getState().backgrounds[templateType];

          if (!currentBackgroundId || currentBackgroundId.startsWith("refresh-")) {
            toast.error(t("share.waitForBackground", "Please wait for background to finish loading"));
            return;
          }

          if (import.meta.env.DEV) {
            console.log("🔗 [ShareButton] Applying background with ID:", currentBackgroundId);
          }

          // Don't use forceUpdate=true here - we want to UPDATE existing link, not delete and recreate
          // The backend will automatically update the backgroundId if it differs (see share.ts line 162-177)
          await generateShareLink(templateType, currentBackgroundId, null, null, false);
        } catch (error) {
          console.error("Failed to regenerate share link:", error);
        }
      }
    }
  };

  const openShareLink = () => {
    if (!isAuthenticated) {
      toast.error(t("auth.signInRequired", "Please sign in to continue"));
      return;
    }

    // F8: Check if AI analysis is required for ai-portrait template
    if (templateType === "ai-portrait" && !hasAnalysisResult) {
      toast.error(t("gitCard.error.missingAnalysis"));
      return;
    }

    if (shareLink?.shareLink) {
      window.open(shareLink.shareLink, "_blank");
    } else {
      toast.error(t("errors.notFound", "The requested resource was not found"));
    }
  };

  // Check if share link is available and not expired
  const hasAvailableShareLink =
    shareLink && shareLink.expiresAt > Date.now();

  // Handle set as dynamic cover
  const handleSetAsDynamicCover = async () => {
    if (!isAuthenticated) {
      toast.error(t("auth.signInRequired", "Please sign in to continue"));
      return;
    }

    if (!hasAvailableShareLink || !shareLink) {
      toast.error(t("dynamicCover.setButton.noShareLink", "Please create share link first"));
      return;
    }

    try {
      setIsSettingDynamicCover(true);
      await apiPost("/api/dynamic-cover/set", {
        linkToken: shareLink.linkToken,
      });
      toast.success(t("dynamicCover.success", "Dynamic cover is being rendered..."));
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Failed to set dynamic cover";
      toast.error(
        t("dynamicCover.error.shareLinkNotFound", errorMessage) ||
          errorMessage
      );
    } finally {
      setIsSettingDynamicCover(false);
    }
  };

  return (
    <>
      {/* 主功能面板 */}
      <div className="flex items-center gap-2">
        {/* Save as Image 图标按钮 */}
        <button
          onClick={saveAsImage}
          className=" p-2 rounded-full bg-white/40 hover:bg-white/10 backdrop-blur-sm transition-all duration-200 hover:scale-105 shadow-lg hover:shadow-xl"
          title={t("share.saveAsImage", "Save as Image")}
        >
          <ImageIcon size={24} strokeWidth={2.5} />
        </button>

        {/* 菜单按钮 */}
        <Drawer open={isMainDrawerOpen} onOpenChange={setIsMainDrawerOpen}>
          <DrawerTrigger asChild>
            <button
              className="p-2 rounded-full bg-white/40 hover:bg-white/10 backdrop-blur-sm transition-all duration-200 hover:scale-105 shadow-lg hover:shadow-xl"
              title="Share"
            >
              <EllipsisVertical size={24} strokeWidth={2.5} />
            </button>
          </DrawerTrigger>

          <DrawerContent data-theme="admin" className="bg-base-200">
            <div className="mx-auto w-full max-w-sm">
              <DrawerHeader className="relative overflow-hidden">
                <DrawerTitle className="text-center relative z-10 text-xl font-semibold text-base-content">
                  {t("share.title", "Share Options")}
                </DrawerTitle>
                <div className="absolute top-0 left-[50%] h-1 w-20 bg-base-300 -ml-10"></div>
              </DrawerHeader>

              <div className="px-6 pb-6 space-y-8 relative">
                {/* Share 功能组 */}
                <div className="space-y-4 relative z-10">
                  <div className="divider text-primary font-medium">Share</div>

                  <div className="space-y-3">
                    <DrawerClose asChild>
                      <button
                        onClick={() => handleGenerateAndCopyLink(false)}
                        className="btn btn-block btn-neutral text-base-content/80"
                        disabled={
                          !shareLink ||
                          (templateType === "ai-portrait" && !hasAnalysisResult)
                        }
                        title={
                          templateType === "ai-portrait" && !hasAnalysisResult
                            ? t("gitCard.error.missingAnalysis")
                            : undefined
                        }
                      >
                        <div className="p-1 rounded-md bg-gray-700/30 text-primary/80">
                          <CopyIcon size={16} />
                        </div>
                        <div className="w-36 text-left">{t("share.copyLink", "Copy Link")}</div>
                      </button>
                    </DrawerClose>

                    <DrawerClose asChild>
                      <button
                        onClick={openShareLink}
                        disabled={
                          !shareLink ||
                          (templateType === "ai-portrait" && !hasAnalysisResult)
                        }
                        className="btn btn-block btn-neutral text-base-content/80"
                        title={
                          templateType === "ai-portrait" && !hasAnalysisResult
                            ? t("gitCard.error.missingAnalysis")
                            : undefined
                        }
                      >
                        <div className="p-1 rounded-md bg-gray-700/30 text-primary/80">
                          <ExternalLink size={16} />
                        </div>
                        <div className="w-36 text-left">{t("share.openShareLink", "Open Share Link")}</div>
                      </button>
                    </DrawerClose>

                    {/* Set as Dynamic Cover button (Pro only) */}
                    {isPro && (
                    <DrawerClose asChild>
                      <button
                        onClick={handleSetAsDynamicCover}
                        disabled={
                          !isAuthenticated ||
                          !hasAvailableShareLink ||
                          isSettingDynamicCover ||
                          (templateType === "ai-portrait" && !hasAnalysisResult)
                        }
                        className={`btn btn-block ${
                          hasAvailableShareLink && !isSettingDynamicCover
                            ? "btn-primary text-base-content/80"
                            : "btn-neutral btn-disabled text-base-content/40"
                        }`}
                        title={
                          !hasAvailableShareLink
                            ? t("dynamicCover.setButton.noShareLink", "Please create share link first")
                            : templateType === "ai-portrait" && !hasAnalysisResult
                            ? t("gitCard.error.missingAnalysis")
                            : undefined
                        }
                      >
                        <div
                          className={`p-1 rounded-md ${
                            hasAvailableShareLink && !isSettingDynamicCover
                              ? "bg-gray-700/30 text-primary/80"
                              : "bg-gray-700/20 text-primary/40"
                          }`}
                        >
                          <ImageCoverIcon
                            size={16}
                            className={isSettingDynamicCover ? "animate-spin" : ""}
                          />
                        </div>
                        <div className="w-36 text-left">
                          {isSettingDynamicCover
                            ? t("dynamicCover.setButton.loading", "Setting...")
                            : !hasAvailableShareLink
                            ? t("dynamicCover.setButton.noShareLink", "Please create share link first")
                            : t("dynamicCover.setButton", "Set as Dynamic Cover")}
                        </div>
                      </button>
                    </DrawerClose>
                    )}
                  </div>
                </div>

                {/* Theme 功能组 */}
                <div className="space-y-4 relative z-10">
                  <div className="divider text-primary font-medium">Theme</div>

                  {/* AI Portrait template specific buttons */}
                  {templateType === "ai-portrait" && (
                    <>
                      {/* Update Analysis button - always show, disabled when no new version */}
                      {onUpdateAnalysis && (
                        <DrawerClose asChild>
                          <button
                            onClick={onUpdateAnalysis}
                            disabled={!hasNewVersion || isAIPortraitLoading}
                            className={`btn btn-block ${hasNewVersion
                              ? "btn-primary text-base-content/80"
                              : "btn-neutral btn-disabled text-base-content/40"
                              }`}
                            title={
                              !hasNewVersion
                                ? t("gitCard.tooltip.noNewRecords", "No new records available")
                                : undefined
                            }
                          >
                            <div className={`p-1 rounded-md ${hasNewVersion
                              ? "bg-gray-700/30 text-primary/80"
                              : "bg-gray-700/20 text-primary/40"
                              }`}>
                              <RefreshIcon
                                size={16}
                                className={isAIPortraitLoading ? "animate-spin" : ""}
                              />
                            </div>
                            <div className="w-36 text-left">
                              {t("gitCard.updateAnalysis", "Update Analysis")}
                            </div>
                          </button>
                        </DrawerClose>
                      )}

                      {/* Apply to Link button - always show, disabled when no unsaved changes */}
                      {onApplyToLink && (
                        <DrawerClose asChild>
                          <button
                            onClick={onApplyToLink}
                            disabled={!hasUnsavedChanges || isAIPortraitLoading}
                            className={`btn btn-block ${hasUnsavedChanges
                              ? "btn-accent text-base-content/80"
                              : "btn-neutral btn-disabled text-base-content/40"
                              }`}
                            title={
                              !hasUnsavedChanges
                                ? t("gitCard.tooltip.noUnsavedChanges", "No unsaved changes")
                                : undefined
                            }
                          >
                            <div className={`p-1 rounded-md ${hasUnsavedChanges
                              ? "bg-gray-700/30 text-primary/80"
                              : "bg-gray-700/20 text-primary/40"
                              }`}>
                              <Check
                                size={16}
                                className={isAIPortraitLoading ? "animate-spin" : ""}
                              />
                            </div>
                            <div className="w-36 text-left">
                              {t("gitCard.applyToLink", "Apply to Link")}
                            </div>
                          </button>
                        </DrawerClose>
                      )}
                    </>
                  )}

                  {/* Change Background - hide for ai-portrait template */}
                  {templateType !== "ai-portrait" && (
                    <>
                      <button
                        onClick={handleChangeBackground}
                        disabled={isChangingBackground}
                        className="btn btn-block btn-neutral text-base-content/80"
                      >
                        <div className="p-1 rounded-md bg-gray-700/30 text-primary/80">
                          <RefreshIcon size={16} className={isChangingBackground ? "animate-spin" : ""} />
                        </div>
                        <div className="w-36 text-left">
                          {isChangingBackground
                            ? t("share.changingBackground", "Changing...")
                            : t("share.changeBackground", "Change Background")}
                        </div>
                      </button>

                      {shareLink && (
                        <DrawerClose asChild>
                          <button
                            onClick={() => handleGenerateAndCopyLink(true)}
                            className="btn btn-block btn-neutral text-base-content/80"
                          >
                            <div className="p-1 rounded-md bg-gray-700/30 text-primary/80">
                              <Check size={16} />
                            </div>
                            <div className="w-36 text-left">{t("share.applyBackground", "Apply background")}</div>
                          </button>
                        </DrawerClose>
                      )}
                    </>
                  )}

                  <button
                    onClick={() => setIsThemePanelOpen(true)}
                    className="btn btn-block btn-neutral text-base-content/80"
                  >
                    <div className="p-1 rounded-md bg-gray-700/30 text-primary/80">
                      <Palette size={16} />
                    </div>
                    <div className="w-36 text-left">{t("share.changeTheme", "Change Theme")}</div>
                  </button>
                </div>
              </div>
            </div>
          </DrawerContent>
        </Drawer>
      </div>

      {/* Theme 独立界面 */}
      <Drawer open={isThemePanelOpen} onOpenChange={setIsThemePanelOpen}>
        <DrawerContent data-theme="admin" className="bg-base-200">
          <div className="mx-auto w-full max-w-sm h-full flex flex-col max-h-[90vh] bg-base-100">
            <DrawerHeader className="relative overflow-hidden shrink-0">
              <div className="flex items-center gap-3 relative z-10">
                <button
                  onClick={() => setIsThemePanelOpen(false)}
                  className="btn btn-ghost"
                >
                  <ArrowLeft size={20} />
                </button>
                <DrawerTitle className="text-xl font-bold text-base-content">
                  {t("share.selectTheme", "Select Theme")}
                </DrawerTitle>
              </div>
            </DrawerHeader>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 relative">
              {/* 背景装饰 */}
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(120,119,198,0.05),transparent_50%)] pointer-events-none" />

              {/* 主题选择区域 */}
              <div className="space-y-4 relative z-10 flex-1 overflow-auto">
                <div className="text-center mb-4">
                  <h4 className="text-sm font-medium text-gray-300 mb-2">
                    Select a template to customize your card
                  </h4>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {TEMPLATES.map((template) => (
                    <div
                      key={template.value}
                      onClick={() => handleTemplateSelect(template.value)}
                      className="relative group cursor-pointer transition-all duration-200"
                    >
                      {/* 主题卡片 */}
                      <div
                        className={`relative aspect-square rounded-lg overflow-hidden border shadow-md hover:shadow-lg transform hover:scale-[1.02] transition-all duration-200 backdrop-blur-sm ${templateType === template.value
                          ? "border-secondary"
                          : "border-base-300"
                          }`}
                      >
                        {/* 背景图片 */}
                        <div
                          className="absolute inset-0 bg-cover bg-center opacity-60 group-hover:opacity-80 transition-opacity duration-200"
                          style={{
                            backgroundImage: `url(${template.image})`,
                          }}
                        />

                        {/* 卡片tag - 右上角显示，hover时展开 */}
                        {template.tag && (
                          <div className="absolute top-2 right-2 max-w-[calc(100%-4rem)]">
                            <div
                              className="px-2 py-1 rounded-lg backdrop-blur-sm border transition-all duration-200 overflow-hidden
                                 bg-base-100/50 text-primary text-xs"
                            >
                              {template.tag}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 底部标签 */}
                      <div className="mt-2 text-center">
                        <span
                          className={`text-xs ${templateType === template.value
                            ? "text-primary font-medium"
                            : "text-gray-400"
                            }`}
                        >
                          {template.name}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => setIsThemePanelOpen(false)}
                  className="btn btn-outline btn-block btn-neutral"
                >
                  Close Panel
                </button>
              </div>
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
