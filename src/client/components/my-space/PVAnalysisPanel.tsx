/**
 * PVAnalysisPanel Component
 *
 * PRD-07 v1.1: PV Analysis Panel (fixed ranges only)
 * - KPI row (range total, change vs previous period, best link, active links)
 * - Trend chart (daily PV, zero-filled)
 * - Top links breakdown table + drilldown
 * - Insight strip (max 2)
 */

import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
    BarChart3,
    TrendingUp,
    Copy,
    ExternalLink,
    ChevronDown,
    ChevronUp,
    AlertTriangle,
} from "lucide-react";
import {
    ResponsiveContainer,
    LineChart,
    Line,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
} from "recharts";
import { ModuleCard, ModuleEmpty, ModuleError, ModuleSkeleton } from "./ModuleCard";
import {
    useShareAnalytics,
    type ShareAnalyticsData,
    type ShareAnalyticsRange,
    type ShareAnalyticsTopLink,
} from "../../hooks/use-share-analytics";
import {
    getDaysLeft,
    isExpiringSoon,
    type ShareLinkItem,
} from "../../hooks/use-share-links";
import { getTemplateName } from "@shared/constants/templates";

interface PVAnalysisPanelProps {
    links: ShareLinkItem[];
    linksLoading: boolean;
    linksError: Error | null;
}

function formatNumber(num: number): string {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
    if (num >= 1000) return (num / 1000).toFixed(1) + "K";
    return num.toString();
}

function formatPct(pct: number | null): string {
    if (pct === null) return "—";
    const sign = pct > 0 ? "+" : "";
    return `${sign}${pct.toFixed(1)}%`;
}

function formatDateLabel(dateUtc: string): string {
    // dateUtc: YYYY-MM-DD -> MM-DD
    return dateUtc.slice(5);
}

function scrollToManage() {
    document.getElementById("manage")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function buildShareLinkMap(links: ShareLinkItem[]) {
    return new Map(links.map((l) => [l.linkToken, l]));
}

function pickFastestGrowing(topLinks: ShareAnalyticsTopLink[]) {
    let best: ShareAnalyticsTopLink | null = null;
    for (const l of topLinks) {
        if (l.changePct === null) continue;
        if (!best || (best.changePct ?? -Infinity) < l.changePct) {
            best = l;
        }
    }
    return best;
}

function pickHighPvExpiringSoon(
    topLinks: ShareAnalyticsTopLink[],
    linkMap: Map<string, ShareLinkItem>
) {
    for (const l of topLinks) {
        const meta = linkMap.get(l.linkToken);
        if (!meta) continue;
        if (isExpiringSoon(meta.expiresAt) && l.pvTotal > 0) return l;
    }
    return null;
}

function TrendTooltip({
    active,
    payload,
    label,
}: {
    active?: boolean;
    payload?: Array<{ value?: number }>;
    label?: string;
}) {
    if (!active || !payload?.length || !label) return null;
    const pv = payload[0]?.value ?? 0;
    return (
        <div className="rounded-lg border border-base-300 bg-base-200 px-3 py-2 shadow">
            <div className="text-xs text-base-content/60">{label}</div>
            <div className="text-sm font-medium">{pv} views</div>
        </div>
    );
}

export function PVAnalysisPanel({ links, linksLoading, linksError }: PVAnalysisPanelProps) {
    const [range, setRange] = useState<ShareAnalyticsRange>("30d");
    const [selectedLinkToken, setSelectedLinkToken] = useState<string | null>(null);

    const { analytics, isLoading, error, refresh } = useShareAnalytics({ range });
    const drilldown = useShareAnalytics(
        selectedLinkToken ? { range, linkToken: selectedLinkToken } : { range, linkToken: null }
    );

    const icon = <BarChart3 className="w-5 h-5" />;

    // NOTE: hooks must run in the same order on every render.
    const linkMap = useMemo(() => buildShareLinkMap(links), [links]);

    // Avoid showing a misleading empty state while links are still loading
    if (linksLoading) {
        return <ModuleSkeleton title="PV Analysis" icon={icon} lines={6} />;
    }

    if (links.length === 0 && !linksError) {
        return (
            <ModuleEmpty
                title="PV Analysis"
                icon={icon}
                message="No share links yet. Create a card to start tracking views."
                action={{ label: "Create Card", href: "/git-card" }}
            />
        );
    }

    if (isLoading) {
        return <ModuleSkeleton title="PV Analysis" icon={icon} lines={6} />;
    }

    if (error) {
        return (
            <ModuleError
                title="PV Analysis"
                icon={icon}
                message="Failed to load analytics"
                onRetry={refresh}
            />
        );
    }

    if (!analytics) {
        return (
            <ModuleError
                title="PV Analysis"
                icon={icon}
                message="Failed to load analytics"
                onRetry={refresh}
            />
        );
    }

    const fastestGrowing = pickFastestGrowing(analytics.topLinks);
    const expiringHighPv = pickHighPvExpiringSoon(analytics.topLinks, linkMap);

    const handleCopy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success("Copied to clipboard");
        } catch {
            toast.error("Failed to copy");
        }
    };

    const handleOpen = (url: string) => {
        window.open(url, "_blank", "noopener,noreferrer");
    };

    const handleToggleDrilldown = (token: string) => {
        setSelectedLinkToken((prev) => (prev === token ? null : token));
    };

    return (
        <ModuleCard title="PV Analysis" icon={icon}>
            {/* Range selector */}
            <div className="flex items-center justify-between mt-2 gap-3 flex-wrap">
                <div className="join">
                    {(["7d", "30d", "90d", "365d"] as ShareAnalyticsRange[]).map((r) => (
                        <button
                            key={r}
                            onClick={() => {
                                setSelectedLinkToken(null);
                                setRange(r);
                            }}
                            className={`btn btn-sm join-item ${range === r ? "btn-primary" : "btn-ghost"}`}
                        >
                            {r}
                        </button>
                    ))}
                </div>

                <div className="text-xs text-base-content/50">
                    UTC {analytics.range.fromUtc} → {analytics.range.toUtc}
                </div>
            </div>

            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                <div className="rounded-lg bg-base-300/50 p-3">
                    <div className="text-xs text-base-content/60">Total PV</div>
                    <div className="text-xl font-bold">{formatNumber(analytics.summary.totalPv)}</div>
                </div>
                <div className="rounded-lg bg-base-300/50 p-3">
                    <div className="text-xs text-base-content/60">vs previous</div>
                    <div
                        className={`text-xl font-bold ${analytics.summary.changePct !== null && analytics.summary.changePct < 0
                                ? "text-error"
                                : analytics.summary.changePct !== null && analytics.summary.changePct > 0
                                    ? "text-success"
                                    : ""
                            }`}
                    >
                        {formatPct(analytics.summary.changePct)}
                    </div>
                </div>
                <div className="rounded-lg bg-base-300/50 p-3">
                    <div className="text-xs text-base-content/60">Best link</div>
                    <div className="text-sm font-medium truncate">
                        {analytics.summary.bestLink
                            ? getTemplateName(linkMap.get(analytics.summary.bestLink.linkToken)?.templateType ?? "")
                            : "—"}
                    </div>
                    <div className="text-xs text-base-content/60">
                        {analytics.summary.bestLink ? `${formatNumber(analytics.summary.bestLink.pvTotal)} views` : ""}
                    </div>
                </div>
                <div className="rounded-lg bg-base-300/50 p-3">
                    <div className="text-xs text-base-content/60">Active links</div>
                    <div className="text-xl font-bold">{analytics.summary.activeLinksCount}</div>
                </div>
            </div>

            {/* Insight Strip (max 2) */}
            {(fastestGrowing || expiringHighPv || analytics.summary.totalPv === 0) && (
                <div className="mt-4 space-y-2">
                    {analytics.summary.totalPv === 0 && (
                        <div className="alert alert-info py-2">
                            <TrendingUp className="w-4 h-4" />
                            <div className="text-sm">
                                No views yet. Copy a share link and start sharing.
                            </div>
                            <button onClick={scrollToManage} className="btn btn-sm btn-ghost ml-auto">
                                Go to Manage
                            </button>
                        </div>
                    )}

                    {fastestGrowing && (
                        <div className="alert alert-success py-2">
                            <TrendingUp className="w-4 h-4" />
                            <div className="text-sm">
                                Fastest growing:{" "}
                                <span className="font-medium">
                                    {getTemplateName(linkMap.get(fastestGrowing.linkToken)?.templateType ?? "")}
                                </span>{" "}
                                ({formatPct(fastestGrowing.changePct)})
                            </div>
                        </div>
                    )}

                    {expiringHighPv && (
                        <div className="alert alert-warning py-2">
                            <AlertTriangle className="w-4 h-4" />
                            <div className="text-sm">
                                High PV expiring soon:{" "}
                                <span className="font-medium">
                                    {getTemplateName(linkMap.get(expiringHighPv.linkToken)?.templateType ?? "")}
                                </span>
                            </div>
                            <button onClick={scrollToManage} className="btn btn-sm btn-ghost ml-auto">
                                Go to Manage
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Trend Chart */}
            <div className="mt-4">
                <div className="text-sm text-base-content/70 mb-2">Trend</div>
                <div className="w-full h-48">
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={analytics.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                            <XAxis
                                dataKey="dateUtc"
                                tickFormatter={formatDateLabel}
                                minTickGap={18}
                                fontSize={11}
                            />
                            <YAxis fontSize={11} width={30} />
                            <Tooltip content={<TrendTooltip />} />
                            <Line
                                type="monotone"
                                dataKey="pv"
                                stroke="hsl(var(--p))"
                                strokeWidth={2}
                                dot={false}
                            />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Breakdown Table */}
            <div className="mt-5">
                <div className="text-sm text-base-content/70 mb-2">Top links</div>

                {analytics.topLinks.length === 0 ? (
                    <div className="text-sm text-base-content/60">
                        No link data for this range yet.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="table table-sm">
                            <thead>
                                <tr>
                                    <th>Template</th>
                                    <th className="text-right">PV</th>
                                    <th className="text-right">占比</th>
                                    <th className="text-right">环比</th>
                                    <th>Status</th>
                                    <th className="text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {analytics.topLinks.map((l) => {
                                    const meta = linkMap.get(l.linkToken);
                                    const daysLeft = meta ? getDaysLeft(meta.expiresAt) : null;
                                    const expiringSoon = meta ? isExpiringSoon(meta.expiresAt) : false;
                                    const isSelected = selectedLinkToken === l.linkToken;

                                    return (
                                        <tr
                                            key={l.linkToken}
                                            className="hover cursor-pointer"
                                            onClick={() => handleToggleDrilldown(l.linkToken)}
                                        >
                                            <td className="max-w-44 truncate">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-medium">
                                                        {meta ? getTemplateName(meta.templateType) : l.linkToken.slice(0, 8)}
                                                    </span>
                                                    {isSelected ? (
                                                        <ChevronUp className="w-4 h-4 text-base-content/50" />
                                                    ) : (
                                                        <ChevronDown className="w-4 h-4 text-base-content/50" />
                                                    )}
                                                </div>
                                            </td>
                                            <td className="text-right font-medium">{formatNumber(l.pvTotal)}</td>
                                            <td className="text-right">{l.sharePct.toFixed(1)}%</td>
                                            <td className="text-right">{formatPct(l.changePct)}</td>
                                            <td>
                                                {daysLeft === null ? (
                                                    <span className="text-xs text-base-content/50">—</span>
                                                ) : (
                                                    <span
                                                        className={`text-xs ${expiringSoon ? "text-warning font-medium" : "text-base-content/70"}`}
                                                    >
                                                        {daysLeft > 0 ? `${daysLeft}d left` : "Expired"}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="text-right">
                                                <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                                                    <button
                                                        className="btn btn-ghost btn-xs"
                                                        title="Copy"
                                                        disabled={!meta?.shareLink}
                                                        onClick={() => meta?.shareLink && handleCopy(meta.shareLink)}
                                                    >
                                                        <Copy className="w-3 h-3" />
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-xs"
                                                        title="Open"
                                                        disabled={!meta?.shareLink}
                                                        onClick={() => meta?.shareLink && handleOpen(meta.shareLink)}
                                                    >
                                                        <ExternalLink className="w-3 h-3" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Drilldown */}
            {selectedLinkToken && (
                <div className="mt-5 rounded-lg border border-base-300 bg-base-300/30 p-4">
                    {drilldown.isLoading ? (
                        <div className="text-sm text-base-content/60">Loading link details…</div>
                    ) : drilldown.error ? (
                        <div className="text-sm text-error">Failed to load link details</div>
                    ) : drilldown.analytics ? (
                        <LinkDrilldown
                            token={selectedLinkToken}
                            analytics={drilldown.analytics}
                            link={linkMap.get(selectedLinkToken) ?? null}
                            onClose={() => setSelectedLinkToken(null)}
                            onCopy={handleCopy}
                            onOpen={handleOpen}
                        />
                    ) : (
                        <div className="text-sm text-base-content/60">No details available.</div>
                    )}
                </div>
            )}
        </ModuleCard>
    );
}

function LinkDrilldown({
    token,
    analytics,
    link,
    onClose,
    onCopy,
    onOpen,
}: {
    token: string;
    analytics: ShareAnalyticsData;
    link: ShareLinkItem | null;
    onClose: () => void;
    onCopy: (text: string) => void;
    onOpen: (url: string) => void;
}) {
    const summary = analytics.linkSummary;
    const series = analytics.linkSeries ?? [];

    return (
        <div>
            <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                    <div className="text-sm font-medium">
                        {link ? getTemplateName(link.templateType) : "Link drilldown"}
                    </div>
                    <div className="text-xs text-base-content/60 font-mono truncate">{token.slice(0, 8)}...</div>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        className="btn btn-ghost btn-xs"
                        title="Copy"
                        disabled={!link?.shareLink}
                        onClick={() => link?.shareLink && onCopy(link.shareLink)}
                    >
                        <Copy className="w-3 h-3" />
                    </button>
                    <button
                        className="btn btn-ghost btn-xs"
                        title="Open"
                        disabled={!link?.shareLink}
                        onClick={() => link?.shareLink && onOpen(link.shareLink)}
                    >
                        <ExternalLink className="w-3 h-3" />
                    </button>
                    <button className="btn btn-ghost btn-xs" onClick={onClose}>
                        Close
                    </button>
                </div>
            </div>

            {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                    <div className="rounded-lg bg-base-200/60 p-3">
                        <div className="text-xs text-base-content/60">PV</div>
                        <div className="text-lg font-bold">{formatNumber(summary.totalPv)}</div>
                    </div>
                    <div className="rounded-lg bg-base-200/60 p-3">
                        <div className="text-xs text-base-content/60">vs previous</div>
                        <div className="text-lg font-bold">{formatPct(summary.changePct)}</div>
                    </div>
                    <div className="rounded-lg bg-base-200/60 p-3">
                        <div className="text-xs text-base-content/60">Last 7 days</div>
                        <div className="text-lg font-bold">{formatNumber(summary.last7dPv)}</div>
                    </div>
                    <div className="rounded-lg bg-base-200/60 p-3">
                        <div className="text-xs text-base-content/60">Range</div>
                        <div className="text-xs text-base-content/70">
                            {analytics.range.fromUtc} → {analytics.range.toUtc}
                        </div>
                    </div>
                </div>
            )}

            <div className="mt-4">
                <div className="text-sm text-base-content/70 mb-2">Daily PV</div>
                <div className="w-full h-40">
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                            <XAxis
                                dataKey="dateUtc"
                                tickFormatter={formatDateLabel}
                                minTickGap={18}
                                fontSize={11}
                            />
                            <YAxis fontSize={11} width={30} />
                            <Tooltip content={<TrendTooltip />} />
                            <Line type="monotone" dataKey="pv" stroke="hsl(var(--p))" strokeWidth={2} dot={false} />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </div>
        </div>
    );
}


