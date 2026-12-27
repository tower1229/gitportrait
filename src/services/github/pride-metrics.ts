import { formatCompactNumber } from "@/shared/utils/format-compact-number";
import type { PrideMetricItem, PrideMetricKey, ProfileDataResponse } from "@/shared/types/profile";

const METRIC_LABELS: Record<PrideMetricKey, string> = {
  totalStars: "累计星标",
  careerTotal: "生涯总贡献",
  careerCommits: "累计提交",
  longestStreak: "最长连击",
  accountYears: "GitHub 码龄",
  totalForks: "累计派生",
  peakDay: "单日峰值",
  careerPRs: "拉取请求",
  publicRepos: "原创仓库",
  followers: "关注者",
};

type PrideMetric = Pick<PrideMetricItem, "key" | "value" | "prideScore">;

type MetricContext = Pick<ProfileDataResponse, "identity" | "stats" | "rhythm" | "peakYear" | "meta">;

// 保留原始数值和排序，已缓存的指标也从同一组数据生成中文文案。
export function formatPrideMetrics(
  metrics: PrideMetric[],
  { identity, stats, rhythm, peakYear, meta }: MetricContext,
): PrideMetricItem[] {
  const sublabels: Partial<Record<PrideMetricKey, string>> = {
    totalStars: stats.starPerFollower >= 3 ? `星粉比 ${stats.starPerFollower}×` : undefined,
    careerTotal: peakYear && peakYear.total > 0 ? `巅峰 ${peakYear.year} 年` : undefined,
    longestStreak: `近一年活跃 ${rhythm.activeDays} 天`,
    accountYears: `${new Date(identity.createdAt).getUTCFullYear()} 年入驻`,
    peakDay: rhythm.peakDay.date || undefined,
    totalForks: stats.forkToStarPct > 0 ? `派生与星标比 ${stats.forkToStarPct}%` : undefined,
    careerPRs: stats.careerReviews > 0 ? `${stats.careerReviews} 次审查` : undefined,
    publicRepos: identity.contributedRepos > 0 ? `参与 ${identity.contributedRepos} 仓` : undefined,
  };
  return metrics.map(({ key, value, prideScore }) => ({
    key,
    value,
    prideScore,
    labelZh: key === "careerTotal" && meta.yearsPartial ? "近一年贡献" : METRIC_LABELS[key],
    displayValue: key === "longestStreak" ? `${value}天`
      : key === "accountYears" ? `${value}年`
      : formatCompactNumber(value),
    sublabelZh: sublabels[key],
  }));
}

function metric(
  key: PrideMetricKey,
  value: number,
  base: number,
  ...tiers: [minimum: number, score: number][]
): PrideMetric {
  const tier = tiers.find(([minimum]) => value >= minimum);
  return { key, value, prideScore: tier?.[1] ?? base };
}

export function selectPrideMetrics(context: MetricContext) {
  const { identity, stats, rhythm } = context;
  // First matching tier wins. Stable order also breaks ties between metrics.
  const metrics = [
    metric("totalStars", stats.totalStars, 18, [1000, 99], [200, 93], [50, 82], [10, 60]),
    metric("careerTotal", stats.careerTotal, 45, [5000, 97], [1500, 90], [400, 78]),
    metric("longestStreak", rhythm.longestStreak, 32, [60, 96], [25, 88], [10, 74]),
    metric("accountYears", identity.accountYears, 38, [10, 91], [5, 81], [2, 64]),
    metric("peakDay", rhythm.peakDay.count, 25, [50, 92], [25, 84], [12, 68]),
    metric("totalForks", stats.totalForks, 15, [300, 89], [50, 77], [10, 58]),
    metric("careerCommits", stats.careerCommits, 35, [5000, 94], [1000, 83], [200, 66]),
    metric("careerPRs", stats.careerPRs, 22, [200, 87], [50, 75], [10, 55]),
    metric("publicRepos", identity.publicOwnedRepos, 42, [40, 79], [15, 67]),
    metric("followers", identity.followers, 12, [500, 91], [100, 76], [20, 50]),
  ];

  const defaultPrideKeys: PrideMetricKey[] = [];
  const ranked = [...metrics].sort((a, b) => b.prideScore - a.prideScore);
  let hasCareerVolume = false;
  for (const { key } of ranked) {
    const isCareerVolume = key === "careerCommits" || key === "careerTotal";
    if (isCareerVolume && hasCareerVolume) continue;
    if (isCareerVolume) hasCareerVolume = true;
    defaultPrideKeys.push(key);
    if (defaultPrideKeys.length === 4) break;
  }
  return { defaultPrideKeys, prideMetrics: formatPrideMetrics(metrics, context) };
}
