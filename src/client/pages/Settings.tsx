/**
 * Settings Page
 *
 * PRD-02: Settings page with Account, Privacy, and Data sections.
 */

import { useAuth } from "../hooks/use-auth";
import { useSubscription } from "../hooks/use-subscription";
import { useSettings } from "../hooks/use-settings";
import { useQuota } from "../hooks/use-quota";
import { useDataValidity } from "../hooks/use-data-validity";
import { useTranslation } from "react-i18next";
import { apiPost, apiGet } from "@/lib/api-client";
import type { APIContracts } from "@/types";
import { redirectToBillingPortal } from "@/lib/stripe-client";
import toast from "react-hot-toast";
import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";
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
} from "lucide-react";

interface DataUpdateHistory {
  history: Array<{
    id: string;
    versionLabel: string;
    triggerType: "auto" | "manual";
    status: "success" | "failed";
    errorMessage?: string | null;
    createdAt: number;
  }>;
}

export function Settings() {
  const { user } = useAuth();
  const { isPro } = useSubscription();
  const { settings, isLoading, updateSettings, isSaving, refresh } = useSettings();
  const { quota: quotaData, isLoading: quotaLoading } = useQuota();
  const { data: validityData, isLoading: validityLoading, mutate: mutateValidity } = useDataValidity();
  const { t, i18n } = useTranslation();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isFetchingTimeStats, setIsFetchingTimeStats] = useState(false);
  const [isOpeningBilling, setIsOpeningBilling] = useState(false);
  const [showRetryTooltip, setShowRetryTooltip] = useState(false);
  const retryTooltipRef = useRef<HTMLDivElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);

  // Fetch data update history
  const { data: historyData } = useSWR<DataUpdateHistory>(
    user?.id ? "/api/settings/data-history" : null,
    fetcher,
    {
      ...swrConfigs.default,
      revalidateOnFocus: false,
    }
  );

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
      toast.success(t("settings.data.refreshSuccess"));
    } catch (e) {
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

        if (updateStatus === "completed") {
          isComplete = true;
          toast.success(t("settings.data.retrySuccess"));
          break;
        } else if (updateStatus === "failed") {
          isComplete = true;
          toast.error(t("settings.data.retryError"));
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
    } catch (e) {
      const message =
        e instanceof Error ? e.message : t("settings.data.retryError");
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

  // Handle time stats data fetch
  const handleFetchTimeStats = async () => {
    if (!validityData?.extendedData.coreDataValid) {
      toast.error("核心扩展数据是必需的，请先获取核心扩展数据");
      return;
    }

    if (validityData.extendedData.timeStatsValid) {
      toast.error("时间统计数据已存在，无需重复获取");
      return;
    }

    try {
      setIsFetchingTimeStats(true);
      await apiPost("/api/github/extended/time-stats");

      // Poll for completion status
      const POLL_INTERVAL = 5000; // 5 seconds
      const MAX_POLL_ATTEMPTS = 10; // 10 times (50 seconds)
      let pollAttempts = 0;
      let isComplete = false;

      while (pollAttempts < MAX_POLL_ATTEMPTS && !isComplete) {
        // Wait for poll interval
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));

        // Get latest status
        const currentStatus = await apiGet<
          APIContracts.DataValidity.Response["data"]
        >("/api/github/data/validity");

        // Check completion status
        const timeStatsValid = currentStatus?.extendedData?.timeStatsValid;
        const updateStatus = currentStatus?.extendedData?.updateStatus;

        if (timeStatsValid === true) {
          isComplete = true;
          toast.success("时间统计数据获取成功");
          break;
        } else if (updateStatus === "failed") {
          isComplete = true;
          toast.error("时间统计数据获取失败，请稍后重试");
          break;
        }

        pollAttempts++;
      }

      // If timeout, show timeout message
      if (!isComplete && pollAttempts >= MAX_POLL_ATTEMPTS) {
        console.warn("Time stats polling timeout");
        toast.error("获取超时，请稍后重试");
      }

      // Final refresh to update UI
      await mutateValidity();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "获取时间统计数据失败";
      // Check for specific error codes
      if (e instanceof Error) {
        if (message.includes("CORE_DATA_REQUIRED")) {
          toast.error("核心扩展数据是必需的，请先获取核心扩展数据");
        } else if (message.includes("ALREADY_EXISTS")) {
          toast.error("时间统计数据已存在，无需重复获取");
        } else {
          toast.error(message);
        }
      } else {
        toast.error(message);
      }
    } finally {
      setIsFetchingTimeStats(false);
    }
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

  // Handle toggle changes
  const handleToggle = async (field: "leaderboardVisible", value: boolean) => {
    await updateSettings({ [field]: value });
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

  // Format history timestamp
  const formatHistoryTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const locale = i18n.language === "zh" ? "zh-CN" : "en-US";
    return date.toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Format trigger type
  const formatTriggerType = (type: "auto" | "manual") => {
    return type === "auto"
      ? t("settings.quota.auto", "Auto")
      : t("settings.quota.manual", "Manual");
  };

  // Check if refresh is allowed
  const canRefresh = settings?.canRefresh ?? false;

  // Loading state
  if (isLoading) {
    return (
      <div data-theme="admin" className="min-h-screen bg-base-100">
        <div className="container mx-auto px-4 py-8 max-w-4xl">
          <h1 className="text-3xl font-bold mb-6">{t("settings.title")}</h1>
          <div className="space-y-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="card bg-base-200 border-dashed-neutral">
                <div className="card-body">
                  <div className="skeleton h-6 w-32 mb-4"></div>
                  <div className="skeleton h-4 w-full mb-2"></div>
                  <div className="skeleton h-4 w-3/4"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-theme="admin" className="min-h-screen bg-base-100">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <h1 className="text-3xl font-bold mb-6">{t("settings.title")}</h1>

        <div className="space-y-6">
          {/* Account Section */}
          <div className="card bg-base-200 border-dashed-neutral">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-4">
                <User className="w-5 h-5 text-primary" />
                <h2 className="card-title">{t("settings.account.title")}</h2>
              </div>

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
            </div>
          </div>
          {/* Usage & Quota Section - PRD: GitHub数据版本管理与配额体系 */}
          <div className="card bg-base-200 border-dashed-neutral">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-4">
                <Database className="w-5 h-5 text-primary" />
                <h2 className="card-title">{t("settings.quota.title")}</h2>
              </div>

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
                      {isPro ? "1/day for Pro" : "Auto"}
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
                          {isPro
                            ? `${quotaData.aiAnalysis.lifetimeUsed}/${quotaData.aiAnalysis.lifetimeTotal} for Free, ${quotaData.aiAnalysis.monthlyUsed}/${quotaData.aiAnalysis.monthlyTotal}/mo for Pro`
                            : `${quotaData.aiAnalysis.lifetimeUsed}/${quotaData.aiAnalysis.lifetimeTotal} for Free`}
                        </span>
                        {!isPro && (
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
                        {isPro ? "3/3 for Free, 30/mo for Pro" : "3/3 for Free"}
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
                          {isPro
                            ? `${quotaData.aiPortrait.lifetimeUsed}/${quotaData.aiPortrait.lifetimeTotal} for Free, ${quotaData.aiPortrait.monthlyUsed}/${quotaData.aiPortrait.monthlyTotal}/mo for Pro`
                            : `${quotaData.aiPortrait.lifetimeUsed}/${quotaData.aiPortrait.lifetimeTotal} for Free`}
                        </span>
                        {!isPro && (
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
                        {isPro ? "3/3 for Free, 30/mo for Pro" : "3/3 for Free"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Upgrade CTA for Free users */}
                {!isPro && (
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
            </div>
          </div>

          {/* Data Section */}
          <div className="card bg-base-200 border-dashed-neutral">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-4">
                <Database className="w-5 h-5 text-primary" />
                <h2 className="card-title">{t("settings.data.title")}</h2>
              </div>

              <div className="space-y-6">
                {/* Core Extended Data Card */}
                <div className="p-4 bg-base-100 rounded-lg border border-base-content/10">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <p className="font-medium">扩展数据（核心）</p>
                      <p className="text-sm text-base-content/70">
                        用于 AI 分析的基础数据
                      </p>
                    </div>
                    <span
                      className={`badge ${
                        validityData?.extendedData.coreDataValid
                          ? "badge-success"
                          : "badge-warning"
                      }`}
                    >
                      {validityData?.extendedData.coreDataValid
                        ? "已获取"
                        : "未获取"}
                    </span>
                  </div>
                </div>

                {/* Time Stats Data Card */}
                <div className="p-4 bg-base-100 rounded-lg border border-base-content/10">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="font-medium">时间统计数据（可选）</p>
                        <span className="badge badge-sm badge-primary">
                          增强分析
                        </span>
                      </div>
                      <p className="text-sm text-base-content/70">
                        获取后可提升 AI 分析的准确性，特别是活跃时间、周末开发等分析项
                      </p>
                    </div>
                    <span
                      className={`badge ${
                        validityData?.extendedData.timeStatsValid
                          ? "badge-success"
                          : validityData?.extendedData.updateStatus ===
                            "updating"
                          ? "badge-info"
                          : "badge-warning"
                      }`}
                    >
                      {validityData?.extendedData.timeStatsValid
                        ? "已获取"
                        : validityData?.extendedData.updateStatus === "updating"
                          ? "获取中"
                          : "未获取"}
                    </span>
                  </div>
                  {validityData?.extendedData.coreDataValid &&
                    !validityData?.extendedData.timeStatsValid &&
                    validityData?.extendedData.updateStatus !== "updating" && (
                      <button
                        className="btn btn-primary btn-sm mt-3 gap-2"
                        onClick={handleFetchTimeStats}
                        disabled={isFetchingTimeStats}
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${
                            isFetchingTimeStats ? "animate-spin" : ""
                          }`}
                        />
                        {isFetchingTimeStats
                          ? "获取中..."
                          : "获取时间统计数据"}
                      </button>
                    )}
                </div>

                <div className="divider my-2"></div>
              </div>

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

                    {/* Refresh Button */}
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
                  </div>
                </div>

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

                {/* Update Status */}
                {settings?.updateStatus && settings.updateStatus !== "completed" && (
                  <div className="flex items-center gap-2">
                    <span className="loading loading-spinner loading-xs"></span>
                    <span className="text-sm text-base-content/70">
                      {t("settings.data.updating")}
                    </span>
                  </div>
                )}

                {/* Update History */}
                {historyData?.history && historyData.history.length > 0 && (
                  <>
                    <div className="divider my-2"></div>
                    <div>
                      <p className="font-medium mb-3">
                        {t("settings.quota.updateHistory", "Update History")}
                      </p>
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {historyData.history.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-2 bg-base-100 rounded text-sm"
                          >
                            <div className="flex items-center gap-2 flex-1">
                              <span className="font-mono text-primary text-xs">
                                {entry.versionLabel}
                              </span>
                              <span
                                className={`badge badge-outline badge-sm ${entry.status === "success"
                                  ? "badge-success"
                                  : "badge-error"
                                  }`}
                              >
                                {entry.status === "success"
                                  ? t("settings.quota.success", "Success")
                                  : t("settings.quota.failed", "Failed")}
                              </span>
                              <span className="badge badge-sm badge-outline">
                                {formatTriggerType(entry.triggerType)}
                              </span>
                            </div>
                            <span className="text-xs text-base-content/60">
                              {formatHistoryTime(entry.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Privacy Section */}
          <div className="card bg-base-200 border-dashed-neutral">
            <div className="card-body">
              <div className="flex items-center gap-2 mb-4">
                <Shield className="w-5 h-5 text-primary" />
                <h2 className="card-title">{t("settings.privacy.title")}</h2>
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
            </div>
          </div>
        </div>
      </div>

      {/* Saving Indicator */}
      {isSaving && (
        <div className="fixed bottom-4 right-4 alert alert-info shadow-lg w-auto">
          <span className="loading loading-spinner loading-sm"></span>
          <span>{t("settings.saving")}</span>
        </div>
      )}
    </div>
  );
}
