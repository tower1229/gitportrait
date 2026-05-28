/**
 * Settings Page
 *
 * PRD-02: Settings page with Account, Privacy, and Data sections.
 */

import { useAuth, signIn } from "../hooks/use-auth";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { useQuota } from "../hooks/use-quota";
import { useDataValidity } from "../hooks/use-data-validity";
import { useTimeStatsFetch } from "../hooks/use-time-stats-fetch";
import { useTranslation } from "react-i18next";
import { apiPost, apiGet, isNeedsReauthApiError } from "@/lib/api-client";
import type { APIContracts } from "@/types";
import { redirectToBillingPortal } from "@/lib/stripe-client";
import toast from "react-hot-toast";
import { mutate } from "swr";
import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Shield,
  Database,
  User,
  ChevronRight,
  RefreshCw,
  Crown,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Check,
} from "lucide-react";
import { PageHeader } from "../components/admin/PageHeader";
import { AdminSection } from "../components/admin/AdminSection";
import { PageStateLoading } from "../components/admin/PageState";
import {
  formatProAiQuotaSummary,
  shouldShowAiQuotaAsProOnly,
} from "@/lib/format-ai-quota";
import { TimeStatsCapabilityChips } from "../components/settings/TimeStatsCapabilityChips";
import { TimeStatsRepoCapabilityRow } from "../components/settings/TimeStatsRepoCapabilityRow";
import { needsContinueLinesFetch } from "@/services/github/time-stats-messages";

export function Settings() {
  const { user } = useAuth();
  const { isPro } = useSubscription();
  const { settings, isLoading, updateSettings, isSaving, refresh } = useSettings();
  const { quota: quotaData, isLoading: quotaLoading } = useQuota();
  const quotaIsPro = quotaData?.isPro ?? isPro;
  const { data: validityData, mutate: mutateValidity } = useDataValidity();
  const {
    trigger: triggerTimeStatsFetch,
    isFetching: isFetchingTimeStats,
    progress: timeStatsFetchProgress,
  } = useTimeStatsFetch({ validityData, mutateValidity });
  const { t, i18n } = useTranslation();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  // Remember core data validity to prevent button from hiding during loading
  const [coreDataValid, setCoreDataValid] = useState(false);

  // Update coreDataValid when validityData changes
  useEffect(() => {
    if (validityData?.extendedData.coreDataValid) {
      setCoreDataValid(true);
    }
  }, [validityData?.extendedData.coreDataValid]);
  const [isOpeningBilling, setIsOpeningBilling] = useState(false);
  const [showPrivateReposConfirm, setShowPrivateReposConfirm] = useState(false);
  const [showRetryTooltip, setShowRetryTooltip] = useState(false);
  const retryTooltipRef = useRef<HTMLDivElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);

  // Handle GitHub data refresh (Pro only)
  const handleRefresh = async () => {
    if (!isPro) return;

    try {
      setIsRefreshing(true);
      await apiPost("/api/github/data");
      // Refresh settings to update lastUpdated timestamp
      refresh();
      // 刷新完成后自动重新检测数据完整性
      await mutateValidity();
      await mutate("/api/github/extended");
      toast.success(t("settings.data.refreshSuccess"));
    } catch (e) {
      if (isNeedsReauthApiError(e)) {
        return;
      }
      const message =
        e instanceof Error ? e.message : t("settings.data.refreshError");
      toast.error(message);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Handle data retry (all users, no quota consumed)
  const handleRetry = async () => {
    if (!validityData?.requiresRetry) return;

    try {
      setIsRetrying(true);
      await apiPost("/api/github/data/retry");

      // 轮询检查数据更新状态，直到完成或失败
      const POLL_INTERVAL = 2000; // 2 秒轮询一次
      const MAX_POLL_ATTEMPTS = 60; // 最多轮询 60 次（2 分钟）
      let pollAttempts = 0;
      let isComplete = false;

      while (pollAttempts < MAX_POLL_ATTEMPTS && !isComplete) {
        // 等待轮询间隔
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));

        // 获取最新的状态数据
        const currentStatus = await apiGet<APIContracts.DataValidity.Response["data"]>(
          "/api/github/data/validity"
        );

        // 检查更新状态
        const updateStatus = currentStatus?.extendedData?.updateStatus;
        const errorMessage = currentStatus?.extendedData?.errorMessage;

        if (updateStatus === "completed") {
          isComplete = true;
          toast.success(t("settings.data.retrySuccess"));
          break;
        } else if (updateStatus === "failed") {
          isComplete = true;
          // 根据错误信息显示友好的提示
          let errorText = t("settings.data.retryError.default", "Data retry failed");
          if (errorMessage) {
            // 如果是 401 错误，显示 GitHub Token 失效的提示
            if (errorMessage.includes("401") || errorMessage.includes("Unauthorized")) {
              errorText = t("settings.data.retryError.tokenExpired");
            } else if (errorMessage.includes("Failed to fetch repositories")) {
              errorText = t("settings.data.retryError.fetchFailed");
            } else {
              // 显示原始错误信息
              errorText = `${t("settings.data.retryError.default", "Data retry failed")}: ${errorMessage}`;
            }
          }
          toast.error(errorText);
          break;
        }

        pollAttempts++;
      }

      // 如果超时仍未完成，显示提示
      if (!isComplete && pollAttempts >= MAX_POLL_ATTEMPTS) {
        console.warn("Data retry polling timeout");
        // 仍然显示成功提示，因为任务可能仍在后台进行
        toast.success(t("settings.data.retrySuccess"));
      }

      // 最终刷新一次状态（更新 UI）
      await mutateValidity();
      await mutate("/api/github/extended");
    } catch (e) {
      const message =
        e instanceof Error ? e.message : t("settings.data.retryError.default", "Data retry failed");
      // 如果是数据已完整的错误，显示特殊提示
      if (e instanceof Error && e.message.includes("already complete")) {
        toast.error(t("settings.data.alreadyComplete"));
      } else {
        toast.error(message);
      }
    } finally {
      setIsRetrying(false);
    }
  };

  const handleFetchTimeStats = async () => {
    if (!validityData?.extendedData.coreDataValid) {
      toast.error(t("settings.data.timeStats.coreDataRequired"));
      return;
    }

    const summary = validityData.extendedData.timeStatsSummary;
    const canContinueLinesFetch =
      validityData.extendedData.timeStatsExists === true &&
      needsContinueLinesFetch(summary);
    const force =
      validityData.extendedData.timeStatsExists === true && !canContinueLinesFetch;
    await triggerTimeStatsFetch(force);
  };

  const handleManageSubscription = async () => {
    if (!isPro) return;
    try {
      setIsOpeningBilling(true);
      await redirectToBillingPortal("/setting");
    } catch (e) {
      const message = e instanceof Error ? e.message : t("errors.serverError");
      toast.error(message);
    } finally {
      setIsOpeningBilling(false);
    }
  };

  const handlePrivateReposToggle = (checked: boolean) => {
    if (checked) {
      setShowPrivateReposConfirm(true);
      return;
    }
    void handleToggle("includePrivateRepos", false);
  };

  const handleConfirmPrivateReposEnable = async () => {
    setShowPrivateReposConfirm(false);
    await handleToggle("includePrivateRepos", true);
  };

  const handleToggle = async (
    field: "leaderboardVisible" | "includePrivateRepos",
    value: boolean
  ) => {
    const success = await updateSettings({ [field]: value });
    if (success && field === "includePrivateRepos" && !value) {
      toast(t("settings.privacy.privateReposDisabledHint"));
    }
    if (success) {
      await mutateValidity();
      refresh();
    }
  };

  const handleReauthorizeGitHub = () => {
    signIn.social({
      provider: "github",
      callbackURL: "/setting",
    });
  };

  // Format last updated timestamp
  const formatLastUpdated = (timestamp: number | null) => {
    if (!timestamp) return t("settings.data.never");
    const date = new Date(timestamp);
    return date.toLocaleDateString(i18n.language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Format next refresh available time
  const formatNextRefresh = (timestamp: number | null) => {
    if (!timestamp) return "";
    const now = Date.now();
    const diffMs = timestamp - now;
    const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));

    if (diffHours <= 0) return "";
    if (diffHours < 24) {
      return t("settings.quota.availableInHours", { hours: diffHours });
    }
    const date = new Date(timestamp);
    const locale = i18n.language === "zh" ? "zh-CN" : "en-US";
    return date.toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Check if refresh is allowed
  const canRefresh = settings?.canRefresh ?? false;

  // Loading state
  if (isLoading) {
    return <PageStateLoading />;
  }

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100 font-sans">
      <div className="max-w-3xl mx-auto px-4 pt-24 pb-16">
        <PageHeader 
          title={t("settings.title")} 
          align="left"
        />

        <div className="space-y-12">
          {/* Account Section */}
          <AdminSection title={t("settings.account.title")} icon={<User className="w-5 h-5" />}>
            <div className="space-y-4">
                {/* Profile Info */}
                <div className="flex items-center gap-4">
                  {user?.image && (
                    <img
                      src={user.image}
                      alt={user.name || "User"}
                      className="w-12 h-12 rounded-full"
                    />
                  )}
                  <div>
                    <p className="font-medium">{user?.name}</p>
                    <p className="text-base-content/70 text-sm">{user?.email}</p>
                  </div>
                </div>

                <div className="divider my-2"></div>

                {/* Plan Info */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className="font-medium flex items-center gap-2">
                      {isPro && <Crown className="w-4 h-4 text-warning" />}
                      {t("settings.account.currentPlan")}
                    </p>
                    <p className="text-base-content/70 text-sm">
                      {isPro
                        ? t("settings.account.proPlan")
                        : t("settings.account.freePlan")}
                    </p>
                  </div>
                  {!isPro ? (
                    <Link to="/subscription" className="btn btn-primary btn-sm gap-2">
                      <Crown className="w-4 h-4" />
                      {t("cta.upgradePro")}
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  ) : (
                    <button
                      onClick={handleManageSubscription}
                      className="btn btn-outline btn-sm gap-2"
                      disabled={isOpeningBilling}
                    >
                      <Crown className="w-4 h-4" />
                      {isOpeningBilling
                        ? t("subscription.redirecting")
                        : t("cta.manageSubscription")}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
          </AdminSection>
          {/* Usage & Quota Section - PRD: GitHub数据版本管理与配额体系 */}
          <AdminSection title={t("settings.quota.title")} icon={<Database className="w-5 h-5" />}>

              <div className="space-y-4">
                {/* GitHub Data Refresh Quota */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">
                      {t("settings.quota.githubDataRefresh", "GitHub Data Refresh")}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="font-mono text-sm">
                      {quotaIsPro ? "1/day for Pro" : "Auto"}
                    </span>
                  </div>
                </div>

                <div className="divider my-2"></div>

                {/* AI Analysis Quota */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">{t("settings.quota.aiAnalysis")}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-left sm:text-right sm:justify-end">
                    {quotaLoading ? (
                      <span className="text-sm text-base-content/50">...</span>
                    ) : quotaData?.aiAnalysis ? (
                      <>
                        <span className="font-mono text-sm">
                          {shouldShowAiQuotaAsProOnly(
                            quotaData.aiAnalysis,
                            quotaIsPro
                          )
                            ? t("settings.quota.proOnly", "Pro only")
                            : formatProAiQuotaSummary(quotaData.aiAnalysis)}
                        </span>
                        {!quotaIsPro && (
                          <Link
                            to="/subscription"
                            className="btn btn-primary btn-xs gap-1"
                          >
                            {t("settings.quota.getMore", "Get More")}
                          </Link>
                        )}
                      </>
                    ) : (
                      <span className="font-mono text-sm">
                        {quotaIsPro
                          ? "0/30/mo"
                          : t("settings.quota.proOnly", "Pro only")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="divider my-2"></div>

                {/* AI Portrait Quota */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">{t("settings.quota.aiPortrait")}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-left sm:text-right sm:justify-end">
                    {quotaLoading ? (
                      <span className="text-sm text-base-content/50">...</span>
                    ) : quotaData?.aiPortrait ? (
                      <>
                        <span className="font-mono text-sm">
                          {shouldShowAiQuotaAsProOnly(
                            quotaData.aiPortrait,
                            quotaIsPro
                          )
                            ? t("settings.quota.proOnly", "Pro only")
                            : formatProAiQuotaSummary(quotaData.aiPortrait)}
                        </span>
                        {!quotaIsPro && (
                          <Link
                            to="/subscription"
                            className="btn btn-primary btn-xs gap-1"
                          >
                            {t("settings.quota.getMore", "Get More")}
                          </Link>
                        )}
                      </>
                    ) : (
                      <span className="font-mono text-sm">
                        {quotaIsPro
                          ? "0/30/mo"
                          : t("settings.quota.proOnly", "Pro only")}
                      </span>
                    )}
                  </div>
                </div>

                {/* Upgrade CTA for Free users */}
                {!quotaIsPro && (
                  <>
                    <div className="divider my-2"></div>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <p className="text-sm text-base-content/70">
                        {t("settings.quota.upgradeHint")}
                      </p>
                      <Link to="/subscription" className="btn btn-primary btn-sm gap-2">
                        <Crown className="w-4 h-4" />
                        {t("cta.upgradePro")}
                      </Link>
                    </div>
                  </>
                )}
              </div>
          </AdminSection>

          {/* Data Section */}
          <AdminSection title={t("settings.data.title")} icon={<Database className="w-5 h-5" />}>


              <div className="space-y-4">
                {/* Refresh Policy & Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className="font-medium">{t("settings.data.refreshPolicy")}</p>
                    <p className="text-base-content/70 text-sm">
                      {isPro
                        ? t("settings.data.proPolicy")
                        : t("settings.data.freePolicy")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Retry Button with Custom Tooltip */}
                    {validityData?.requiresRetry && (
                      <div className="relative">
                        <button
                          ref={retryButtonRef}
                          onClick={handleRetry}
                          className="btn btn-outline btn-sm gap-2"
                          disabled={isRetrying}
                          onMouseEnter={() => setShowRetryTooltip(true)}
                          onMouseLeave={() => setShowRetryTooltip(false)}
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${isRetrying ? "animate-spin" : ""}`}
                          />
                          {isRetrying
                            ? t("settings.data.retrying")
                            : t("settings.data.retry")}
                        </button>

                        {/* Custom Tooltip */}
                        {showRetryTooltip && validityData && (
                          <div
                            ref={retryTooltipRef}
                            className="absolute bottom-full left-0 mb-2 w-64 p-3 bg-base-300 text-base-content shadow-lg rounded-lg border border-base-content/20 z-50"
                            onMouseEnter={() => setShowRetryTooltip(true)}
                            onMouseLeave={() => setShowRetryTooltip(false)}
                          >
                            <div className="space-y-2">
                              {/* Basic Data Status in Tooltip */}
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  {validityData.basicData.valid ? (
                                    <CheckCircle2 className="w-4 h-4 text-success" />
                                  ) : (
                                    <AlertCircle className="w-4 h-4 text-warning" />
                                  )}
                                  <span className="text-sm font-medium">
                                    {t("settings.data.basicData")}
                                  </span>
                                </div>
                                <span className={`text-xs ${validityData.basicData.valid ? "text-success" : "text-warning"}`}>
                                  {validityData.basicData.valid
                                    ? t("settings.data.statusValid")
                                    : t("settings.data.statusInvalid")}
                                </span>
                              </div>

                              {/* Extended Data Status in Tooltip */}
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  {validityData.extendedData.valid ? (
                                    <CheckCircle2 className="w-4 h-4 text-success" />
                                  ) : (
                                    <AlertCircle className="w-4 h-4 text-warning" />
                                  )}
                                  <span className="text-sm font-medium">
                                    {t("settings.data.extendedData")}
                                  </span>
                                </div>
                                <span className={`text-xs ${validityData.extendedData.valid ? "text-success" : "text-warning"}`}>
                                  {validityData.extendedData.valid
                                    ? t("settings.data.statusValid")
                                    : t("settings.data.statusInvalid")}
                                </span>
                              </div>

                              {/* Issues in Tooltip */}
                              {(validityData.basicData.issues?.length || validityData.extendedData.issues?.length) && (
                                <div className="mt-2 pt-2 border-t border-base-content/10">
                                  <p className="text-xs font-medium text-warning mb-1">
                                    {t("settings.data.issuesFound")}
                                  </p>
                                  <ul className="text-xs text-base-content/70 space-y-0.5">
                                    {validityData.basicData.issues?.map((issue, idx) => (
                                      <li key={`basic-${idx}`}>• {t("settings.data.basicData")}: {issue}</li>
                                    ))}
                                    {validityData.extendedData.issues?.map((issue, idx) => (
                                      <li key={`extended-${idx}`}>• {t("settings.data.extendedData")}: {issue}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Refresh Button - Only show when no retry is needed */}
                    {!validityData?.requiresRetry && (
                      <div
                        className="tooltip tooltip-left"
                        data-tip={
                          !isPro
                            ? t("settings.data.proOnly")
                            : !canRefresh && settings?.nextRefreshAt
                              ? formatNextRefresh(settings.nextRefreshAt)
                              : ""
                        }
                      >
                        <button
                          onClick={handleRefresh}
                          className="btn btn-outline btn-sm gap-2"
                          disabled={!isPro || !canRefresh || isRefreshing}
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
                          />
                          {isRefreshing
                            ? t("settings.data.refreshing")
                            : canRefresh
                              ? t("settings.data.refresh")
                              : formatNextRefresh(settings?.nextRefreshAt ?? null) ||
                              t("settings.data.refresh")}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Data integrity status - always visible when loaded */}
                {validityData && (
                  <>
                    <div className="divider my-2"></div>
                    <div className="p-4 bg-base-100 rounded-lg border border-base-content/10 space-y-3">
                      <p className="text-sm font-medium text-base-content/70">
                        {t("settings.data.integrityStatus")}
                      </p>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {validityData.basicData.valid ? (
                            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-warning shrink-0" />
                          )}
                          <span className="text-sm">
                            {t("settings.data.basicData")}
                          </span>
                        </div>
                        <span
                          className={`text-xs ${
                            validityData.basicData.updateStatus === "updating"
                              ? "text-warning"
                              : validityData.basicData.valid
                                ? "text-success"
                                : "text-warning"
                          }`}
                        >
                          {validityData.basicData.updateStatus === "updating"
                            ? t("settings.data.statusUpdating")
                            : validityData.basicData.valid
                              ? t("settings.data.statusValid")
                              : t("settings.data.statusInvalid")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {validityData.extendedData.valid ? (
                            <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-warning shrink-0" />
                          )}
                          <span className="text-sm">
                            {t("settings.data.extendedData")}
                          </span>
                        </div>
                        <span
                          className={`text-xs ${
                            validityData.extendedData.updateStatus === "updating"
                              ? "text-warning"
                              : validityData.extendedData.valid
                                ? "text-success"
                                : "text-warning"
                          }`}
                        >
                          {validityData.extendedData.updateStatus === "updating"
                            ? t("settings.data.statusUpdating")
                            : validityData.extendedData.valid
                              ? t("settings.data.statusValid")
                              : t("settings.data.statusInvalid")}
                        </span>
                      </div>
                      {validityData.extendedData.updateStatus === "updating" && (
                        <p className="text-xs text-warning mt-1">
                          {t("settings.data.extendedDataRequiredHint")}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {/* Last Updated */}
                <div className="divider my-2"></div>

                {/* Current Version Label */}
                {settings?.dataVersionLabel && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <p className="text-sm text-base-content/70">
                      {t("settings.data.currentVersion")}
                    </p>
                    <p className="text-sm font-medium font-mono text-primary">
                      {settings.dataVersionLabel}
                    </p>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <p className="text-sm text-base-content/70">
                    {t("settings.data.lastUpdated")}
                  </p>
                  <p className="text-sm font-medium text-base-content/70">
                    {formatLastUpdated(settings?.lastUpdated ?? null)}
                  </p>
                </div>

                {/* Update Status - 仅在实际更新中时显示，failed 不显示「数据更新中」 */}
                {settings?.updateStatus &&
                  (settings.updateStatus === "updating" ||
                    settings.updateStatus === "pending") && (
                  <div
                    className="flex items-center gap-2"
                    data-settings-update-status={settings.updateStatus}
                  >
                    <span className="loading loading-spinner loading-xs"></span>
                    <span className="text-sm text-base-content/70">
                      {t("settings.data.updating")}
                    </span>
                  </div>
                )}

                {/* Time Statistics Data */}
                {(() => {
                  const canShowButton = coreDataValid || validityData?.extendedData.coreDataValid;
                  const timeStatsSummary = validityData?.extendedData.timeStatsSummary;
                  const timeStatsState = timeStatsSummary?.state ?? "none";
                  const isTimeStatsValid = validityData?.extendedData.timeStatsValid;
                  const timeStatsFetchedAt = validityData?.extendedData.timeStatsFetchedAt;
                  const showFetchedAt =
                    timeStatsFetchedAt != null && timeStatsFetchedAt !== 0;

                  const timeStatsExists =
                    validityData?.extendedData.timeStatsExists === true;
                  const timeStatsFetchStatus =
                    validityData?.extendedData.timeStatsFetchStatus;
                  const canContinueLinesFetch =
                    timeStatsExists &&
                    needsContinueLinesFetch(timeStatsSummary) &&
                    !isFetchingTimeStats &&
                    timeStatsFetchStatus !== "fetching" &&
                    timeStatsFetchStatus !== "ready_continue";

                  const hasBehaviorOnlyReady =
                    timeStatsSummary?.behaviorReady === true &&
                    timeStatsSummary?.linesReady !== true;

                  const stateLabelKey =
                    timeStatsState === "ready"
                      ? "settings.data.timeStats.stateReady"
                      : timeStatsState === "partial" && hasBehaviorOnlyReady
                        ? "settings.data.timeStats.stateBehaviorReady"
                        : timeStatsState === "partial"
                          ? "settings.data.timeStats.statePartial"
                          : "settings.data.timeStats.stateNone";

                  const waitingRepoCount =
                    timeStatsSummary?.repos.filter(
                      (repo) =>
                        repo.capabilities.activity === "waiting_github" ||
                        repo.capabilities.lines === "waiting_github"
                    ).length ?? 0;

                  const summaryTooltip =
                    timeStatsState === "partial" && hasBehaviorOnlyReady
                      ? t("settings.data.timeStats.summaryTooltip.partialBehaviorOnly")
                      : timeStatsState === "partial" && waitingRepoCount > 0
                        ? t("settings.data.timeStats.summaryTooltip.partialWaiting", {
                            count: waitingRepoCount,
                          })
                        : undefined;

                  const repoStatusLabel = (status: string) => {
                    const key = `settings.data.timeStats.repoStatus.${status}`;
                    const translated = t(key);
                    return translated === key ? status : translated;
                  };

                  // Button state logic
                  const buttonClass =
                    isFetchingTimeStats || canContinueLinesFetch || !isTimeStatsValid
                      ? "btn-primary"
                      : "btn-outline";
                  const ButtonIcon = isFetchingTimeStats
                    ? RefreshCw
                    : isTimeStatsValid
                      ? Check
                      : RefreshCw;
                  const buttonText = isFetchingTimeStats
                    ? t("settings.data.timeStats.fetchingButton")
                    : canContinueLinesFetch
                      ? t("settings.data.timeStats.continueLinesFetch")
                      : isTimeStatsValid
                        ? t("settings.data.timeStats.refetchButton")
                        : t("settings.data.timeStats.fetchButton");

                  return (
                    <>
                      <div className="divider my-2"></div>
                      <div className="p-4 bg-base-100 rounded-lg border border-base-content/10">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                          <div className="flex-1">
                            <p className="font-medium mb-1">
                              {t("settings.data.timeStats.title")}
                            </p>
                            <p className="text-sm text-base-content/70">
                              {t("settings.data.timeStats.description")}
                            </p>
                            {isFetchingTimeStats && timeStatsFetchProgress ? (
                              <p className="text-xs text-base-content/60 mt-2">
                                {t("settings.data.timeStats.fetchProgress", {
                                  current: timeStatsFetchProgress.current,
                                  total: timeStatsFetchProgress.total,
                                })}
                                {timeStatsFetchProgress.currentRepo
                                  ? ` · ${timeStatsFetchProgress.currentRepo}`
                                  : ""}
                                {(timeStatsFetchProgress.currentPhase ??
                                  timeStatsFetchProgress.currentEndpoint)
                                  ? ` · ${t(
                                      `settings.data.timeStats.endpoint.${
                                        timeStatsFetchProgress.currentPhase ??
                                        timeStatsFetchProgress.currentEndpoint
                                      }`
                                    )}`
                                  : ""}
                              </p>
                            ) : null}
                          </div>
                          {canShowButton && (
                            <button
                              className={`btn ${buttonClass} btn-sm gap-2`}
                              onClick={handleFetchTimeStats}
                              disabled={isFetchingTimeStats}
                            >
                              <ButtonIcon
                                className={`w-4 h-4 ${isFetchingTimeStats ? "animate-spin" : ""}`}
                              />
                              {buttonText}
                            </button>
                          )}
                        </div>
                        <div className="divider my-2"></div>
                        {timeStatsSummary ? (
                          <div className="mb-3">
                            <TimeStatsCapabilityChips summary={timeStatsSummary} />
                          </div>
                        ) : null}
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <p className="text-sm font-medium">
                              {t("settings.data.timeStats.previewTitle")}
                            </p>
                            <span
                              className={`badge badge-sm ${
                                timeStatsState === "ready"
                                  ? "badge-success"
                                  : timeStatsState === "partial"
                                    ? "badge-warning"
                                    : "badge-ghost"
                              }`}
                              title={summaryTooltip}
                            >
                              {t(stateLabelKey)}
                            </span>
                          </div>
                          {timeStatsSummary?.repos?.length ? (
                            <ul className="space-y-2">
                              {timeStatsSummary.repos.map((repo) => (
                                <li
                                  key={repo.repository}
                                  className="text-sm border border-base-content/5 rounded-lg p-2"
                                >
                                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                    <span className="font-mono text-xs sm:text-sm break-all">
                                      {repo.repository}
                                      <span className="ml-2 badge badge-ghost badge-xs">
                                        {repo.source}
                                      </span>
                                    </span>
                                    <span className="text-base-content/60 text-xs">
                                      {repoStatusLabel(repo.fetchStatus)}
                                    </span>
                                  </div>
                                  <TimeStatsRepoCapabilityRow
                                    repo={repo}
                                    isCurrentRepo={
                                      timeStatsFetchProgress?.currentRepo ===
                                      repo.repository
                                    }
                                  />
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        {/* 获取日期：与数据管理「最后更新」同款展示 */}
                        {showFetchedAt && (
                          <>
                            <div className="divider my-2"></div>
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                              <p className="text-sm text-base-content/70">
                                {t("settings.data.timeStats.fetchedAt")}
                              </p>
                              <p
                                className="text-sm font-medium text-base-content/70"
                                aria-label={t("settings.data.timeStats.fetchedAt")}
                              >
                                {formatLastUpdated(timeStatsFetchedAt ?? null)}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
          </AdminSection>

          {/* Privacy Section */}
          <AdminSection title={t("settings.privacy.title")} icon={<Shield className="w-5 h-5" />}>

              {settings?.privateAccessStatus === "needs_reauth" && (
                <div className="alert alert-warning mb-4">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <div className="flex-1">
                    <p className="font-medium">{t("settings.privacy.needsReauthTitle")}</p>
                    <p className="text-sm opacity-80">
                      {t("settings.privacy.needsReauthDescription")}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={handleReauthorizeGitHub}
                  >
                    {t("settings.privacy.reauthorizeGitHub")}
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                <div className="flex-1">
                  <p className="font-medium">{t("settings.privacy.privateRepos")}</p>
                  <p className="text-base-content/70 text-sm mt-1">
                    {t("settings.privacy.privateReposDescription")}
                  </p>
                </div>
                <label className="label cursor-pointer gap-2">
                  <span className="label-text">
                    {settings?.includePrivateRepos
                      ? t("settings.privacy.privateReposEnabled")
                      : t("settings.privacy.privateReposDisabled")}
                  </span>
                  <input
                    type="checkbox"
                    className="toggle toggle-primary"
                    checked={settings?.includePrivateRepos ?? false}
                    onChange={(e) => handlePrivateReposToggle(e.target.checked)}
                    disabled={isSaving}
                  />
                </label>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex-1">
                  <p className="font-medium flex items-center gap-2">
                    {settings?.leaderboardVisible ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4" />
                    )}
                    {t("settings.privacy.leaderboardVisibility")}
                  </p>
                  <p className="text-base-content/70 text-sm mt-1">
                    {t("settings.privacy.leaderboardDescription")}
                  </p>
                </div>
                <label className="label cursor-pointer gap-2">
                  <span className="label-text">
                    {settings?.leaderboardVisible
                      ? t("settings.privacy.visible")
                      : t("settings.privacy.hidden")}
                  </span>
                  <input
                    type="checkbox"
                    className="toggle toggle-primary"
                    checked={settings?.leaderboardVisible ?? true}
                    onChange={(e) =>
                      handleToggle("leaderboardVisible", e.target.checked)
                    }
                    disabled={isSaving}
                  />
                </label>
              </div>
          </AdminSection>
        </div>
      </div>

      {/* Saving Indicator */}
      {isSaving && (
        <div className="fixed bottom-4 right-4 alert alert-info shadow-lg w-auto">
          <span className="loading loading-spinner loading-sm"></span>
          <span>{t("settings.saving")}</span>
        </div>
      )}

      <div className={`modal ${showPrivateReposConfirm ? "modal-open" : ""}`}>
        <div className="modal-box">
          <h3 className="font-bold text-lg">
            {t("settings.privacy.privateReposEnableConfirmTitle")}
          </h3>
          <p className="py-4 text-base-content/70">
            {t("settings.privacy.privateReposEnableConfirmDescription")}
          </p>
          <div className="modal-action">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowPrivateReposConfirm(false)}
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleConfirmPrivateReposEnable()}
            >
              {t("settings.privacy.privateReposEnableConfirmAction")}
            </button>
          </div>
        </div>
        <button
          type="button"
          className="modal-backdrop"
          aria-label={t("common.close", "Close")}
          onClick={() => setShowPrivateReposConfirm(false)}
        />
      </div>
    </div>
  );
}
