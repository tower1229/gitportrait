/**
 * Layer 2 Deterministic Profile Analyzer
 *
 * Transforms raw 2-Request GitHub GraphQL data into:
 * 1. Rich hard-data metrics for data-driven developers (Smart Pride Picker, streaks, language bytes, yearly trends)
 * 2. Compact high-signal evidence payload for DeepSeek-Flash Soul interpretation
 */

import { calculateMultiDimensionScores } from "./score";
import { formatCompactNumber } from "@/shared/utils/format-compact-number";
import type {
  PrideMetricItem,
  PrideMetricKey,
  ProfileCalendarDay,
  ProfileCalendarWeek,
  ProfileDataResponse,
  ProfileLanguageItem,
  ProfileRepoItem,
  ProfileYearlyPoint,
} from "@/shared/types/profile";

export interface RawGraphQLRepo {
  name: string;
  description: string | null;
  url?: string;
  stargazerCount: number;
  forkCount: number;
  createdAt: string;
  pushedAt: string;
  isArchived?: boolean;
  primaryLanguage: { name: string; color?: string | null } | null;
  languages?: {
    edges: Array<{
      size: number;
      node: { name: string; color?: string | null };
    }>;
  };
  repositoryTopics?: {
    nodes: Array<{ topic: { name: string } }>;
  };
  readmeUpper?: { text?: string | null } | null;
  readmeLower?: { text?: string | null } | null;
}

export interface RawGraphQLYearCollection {
  totalCommitContributions: number;
  totalPullRequestContributions: number;
  totalIssueContributions: number;
  totalPullRequestReviewContributions: number;
  restrictedContributionsCount?: number;
  contributionCalendar: {
    totalContributions: number;
  };
}

export interface RawGraphQLPrimaryUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  websiteUrl: string | null;
  createdAt: string;
  followers: { totalCount: number };
  following: { totalCount: number };
  top5?: { nodes: RawGraphQLRepo[] };
  repositories: {
    totalCount: number;
    nodes: RawGraphQLRepo[];
  };
  recentRepos?: {
    nodes: RawGraphQLRepo[];
  };
  pinnedItems?: {
    nodes: Array<RawGraphQLRepo | null>;
  };
  repositoriesContributedTo: { totalCount: number };
  contributionsCollection: {
    contributionYears: number[];
    totalCommitContributions: number;
    totalPullRequestContributions: number;
    totalIssueContributions: number;
    totalPullRequestReviewContributions: number;
    restrictedContributionsCount?: number;
    contributionCalendar: {
      totalContributions: number;
      weeks: Array<{
        contributionDays: Array<{
          date: string;
          weekday: number;
          contributionCount: number;
        }>;
      }>;
    };
  };
}

export interface AnalyzeProfileOptions {
  includesPrivate: boolean;
  yearsPartial: boolean;
  cached?: boolean;
  nowMs?: number;
}

const EXPERIMENTAL_REPO_REGEX =
  /(test|demo|example|sandbox|playground|learn|study|trial|temp|exp|practice|starter|poc)/i;

const FALLBACK_LANG_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Rust: "#dea584",
  Go: "#00ADD8",
  Vue: "#41b883",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  CSS: "#663399",
  HTML: "#e34c26",
  Shell: "#89e051",
  Astro: "#ff5a03",
};

function cleanReadmeSnippet(raw?: string | null, maxLen = 320): string {
  if (!raw) return "";
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[.*?\]\(.*?\)/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function calcSpanYears(createdAt: string, pushedAt: string): number {
  const start = new Date(createdAt).getTime();
  const end = new Date(pushedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round(((end - start) / (365.25 * 24 * 3600 * 1000)) * 10) / 10;
}

export { formatCompactNumber };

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

// 保留原始数值和排序，已缓存的指标也从同一组数据生成中文文案。
export function formatPrideMetrics(
  metrics: PrideMetric[],
  { identity, stats, rhythm, peakYear, meta }: Pick<
    ProfileDataResponse,
    "identity" | "stats" | "rhythm" | "peakYear" | "meta"
  >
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

function toRepoItem(
  repo: RawGraphQLRepo,
  login: string,
  pinnedSet: Set<string>,
  readmeMap?: Map<string, string>
): ProfileRepoItem {
  const readmeRaw =
    repo.readmeUpper?.text ||
    repo.readmeLower?.text ||
    readmeMap?.get(repo.name) ||
    "";
  return {
    name: repo.name,
    description: repo.description || null,
    url: repo.url || `https://github.com/${login}/${repo.name}`,
    stars: repo.stargazerCount || 0,
    forks: repo.forkCount || 0,
    language: repo.primaryLanguage?.name || null,
    languageColor:
      repo.primaryLanguage?.color ||
      (repo.primaryLanguage?.name
        ? FALLBACK_LANG_COLORS[repo.primaryLanguage.name] || "#94a3b8"
        : null),
    topics: (repo.repositoryTopics?.nodes || []).map((n) => n.topic.name),
    createdAt: repo.createdAt,
    pushedAt: repo.pushedAt,
    spanYears: calcSpanYears(repo.createdAt, repo.pushedAt),
    isPinned: pinnedSet.has(repo.name),
    readmeSnippet: cleanReadmeSnippet(readmeRaw) || undefined,
  };
}

export function analyzeGraphQLProfile(
  primaryUser: RawGraphQLPrimaryUser,
  yearlyMap: Record<string, RawGraphQLYearCollection | undefined> | null,
  yearsQueried: number[],
  options: AnalyzeProfileOptions
): ProfileDataResponse {
  const nowMs = options.nowMs ?? Date.now();
  const createdMs = new Date(primaryUser.createdAt).getTime();
  const accountYears = Math.max(
    0.1,
    Math.round(((nowMs - createdMs) / (365.25 * 24 * 3600 * 1000)) * 10) / 10
  );

  // 1. Calendar & Rhythm from 365-day GraphQL calendar
  const rawWeeks = primaryUser.contributionsCollection.contributionCalendar.weeks || [];
  const calendarWeeks: ProfileCalendarWeek[] = [];
  const allDays: ProfileCalendarDay[] = [];

  for (const w of rawWeeks) {
    const days: ProfileCalendarDay[] = (w.contributionDays || []).map((d) => ({
      date: d.date,
      weekday: d.weekday,
      count: d.contributionCount || 0,
    }));
    const weekTotal = days.reduce((s, d) => s + d.count, 0);
    calendarWeeks.push({ days, total: weekTotal });
    allDays.push(...days);
  }

  let longestStreak = 0;
  let runningStreak = 0;
  let longestBreak = 0;
  let runningBreak = 0;
  let activeDays = 0;
  let weekendContribs = 0;
  let lastYearTotal = 0;
  let peakDay = { date: "", count: 0 };

  for (const d of allDays) {
    lastYearTotal += d.count;
    if (d.weekday === 0 || d.weekday === 6) weekendContribs += d.count;
    if (d.count > peakDay.count) {
      peakDay = { date: d.date, count: d.count };
    }
    if (d.count > 0) {
      activeDays++;
      runningStreak++;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
      if (runningBreak > longestBreak) longestBreak = runningBreak;
      runningBreak = 0;
    } else {
      runningStreak = 0;
      if (activeDays > 0) runningBreak++;
    }
  }

  let currentStreak = 0;
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].count > 0) {
      currentStreak++;
    } else if (i === allDays.length - 1) {
      // Allow today to have 0 commits so far
      continue;
    } else {
      break;
    }
  }

  const activeWeeks = calendarWeeks.filter((w) => w.total > 0).length;
  const weekendRatioPct =
    lastYearTotal > 0 ? Math.round((weekendContribs / lastYearTotal) * 100) : 0;

  const meanWeek =
    calendarWeeks.reduce((s, w) => s + w.total, 0) /
    Math.max(calendarWeeks.length, 1);
  const weekVar =
    calendarWeeks.reduce((s, w) => s + (w.total - meanWeek) ** 2, 0) /
    Math.max(calendarWeeks.length, 1);
  const weekCv = meanWeek > 0 ? Math.sqrt(weekVar) / meanWeek : 0;

  let rhythmTypeZh = "间歇探索型";
  if (lastYearTotal === 0) {
    rhythmTypeZh = "静默潜伏型";
  } else if (weekendRatioPct >= 40) {
    rhythmTypeZh = "周末建造者";
  } else if (activeWeeks >= 44 && weekCv < 0.85) {
    rhythmTypeZh = "稳态日更型";
  } else if (weekCv >= 1.15 && peakDay.count >= 20) {
    rhythmTypeZh = "脉冲爆发型";
  } else if (activeWeeks >= 26) {
    rhythmTypeZh = "波段推进型";
  }

  // 2. Yearly career trend (gracefully fall back to current 1-year collection if Query #2 failed)
  const yearlyTrend: ProfileYearlyPoint[] = [];
  if (yearlyMap && yearsQueried.length > 0) {
    for (const y of yearsQueried) {
      const col = yearlyMap[`y${y}`];
      if (!col) continue;
      yearlyTrend.push({
        year: y,
        total: col.contributionCalendar?.totalContributions ?? 0,
        commits: col.totalCommitContributions ?? 0,
        prs: col.totalPullRequestContributions ?? 0,
        issues: col.totalIssueContributions ?? 0,
        reviews: col.totalPullRequestReviewContributions ?? 0,
      });
    }
    yearlyTrend.sort((a, b) => a.year - b.year);
  } else {
    const col = primaryUser.contributionsCollection;
    yearlyTrend.push({
      year: new Date(nowMs).getUTCFullYear(),
      total: col.contributionCalendar?.totalContributions ?? lastYearTotal,
      commits: col.totalCommitContributions ?? 0,
      prs: col.totalPullRequestContributions ?? 0,
      issues: col.totalIssueContributions ?? 0,
      reviews: col.totalPullRequestReviewContributions ?? 0,
    });
  }

  const careerTotal = yearlyTrend.reduce((s, y) => s + y.total, 0);
  const careerCommits = yearlyTrend.reduce((s, y) => s + y.commits, 0);
  const careerPRs = yearlyTrend.reduce((s, y) => s + y.prs, 0);
  const careerIssues = yearlyTrend.reduce((s, y) => s + y.issues, 0);
  const careerReviews = yearlyTrend.reduce((s, y) => s + y.reviews, 0);

  const peakYear =
    yearlyTrend.length > 0
      ? yearlyTrend.reduce((best, cur) => (cur.total > best.total ? cur : best))
      : null;

  // 3. Repositories, exact language bytes, longevity & experimental ratio
  const repos = primaryUser.repositories.nodes || [];
  const top5WithReadme = primaryUser.top5?.nodes || [];
  const readmeMap = new Map<string, string>();
  for (const r of top5WithReadme) {
    const text = r.readmeUpper?.text || r.readmeLower?.text || "";
    if (text) readmeMap.set(r.name, text);
  }

  const pinnedRaw = (primaryUser.pinnedItems?.nodes || []).filter(
    (n): n is RawGraphQLRepo => Boolean(n && n.name)
  );
  const pinnedSet = new Set(pinnedRaw.map((n) => n.name));

  let totalStars = 0;
  let totalForks = 0;
  let experimentalCount = 0;
  let longestLivedRepo: { name: string; years: number } | null = null;
  const langBytesMap = new Map<string, { bytes: number; color: string }>();

  for (const r of repos) {
    totalStars += r.stargazerCount || 0;
    totalForks += r.forkCount || 0;
    if (EXPERIMENTAL_REPO_REGEX.test(`${r.name} ${r.description || ""}`)) {
      experimentalCount++;
    }
    const span = calcSpanYears(r.createdAt, r.pushedAt);
    if (!longestLivedRepo || span > longestLivedRepo.years) {
      longestLivedRepo = { name: r.name, years: span };
    }
    for (const edge of r.languages?.edges || []) {
      const langName = edge.node.name;
      const existing = langBytesMap.get(langName);
      const color =
        edge.node.color || FALLBACK_LANG_COLORS[langName] || "#94a3b8";
      langBytesMap.set(langName, {
        bytes: (existing?.bytes || 0) + (edge.size || 0),
        color,
      });
    }
  }

  const totalLangBytes = Array.from(langBytesMap.values()).reduce(
    (s, x) => s + x.bytes,
    0
  );
  const languages: ProfileLanguageItem[] = Array.from(langBytesMap.entries())
    .sort((a, b) => b[1].bytes - a[1].bytes)
    .slice(0, 8)
    .map(([name, info]) => ({
      name,
      color: info.color,
      bytes: info.bytes,
      percentage:
        totalLangBytes > 0
          ? Math.round((info.bytes / totalLangBytes) * 1000) / 10
          : 0,
    }));

  const followers = primaryUser.followers.totalCount || 0;
  const following = primaryUser.following.totalCount || 0;
  const publicOwnedRepos = primaryUser.repositories.totalCount || repos.length;
  const contributedRepos = primaryUser.repositoriesContributedTo.totalCount || 0;

  const starPerFollower =
    followers > 0
      ? Math.round((totalStars / followers) * 10) / 10
      : totalStars;
  const forkToStarPct =
    totalStars > 0 ? Math.round((totalForks / totalStars) * 100) : 0;
  const reviewToPrPct =
    careerPRs > 0 ? Math.round((careerReviews / careerPRs) * 100) : 0;

  let influenceArchetypeZh = "独立潜行者";
  if (totalStars >= 100 && starPerFollower >= 5) {
    influenceArchetypeZh = "作品先于本人（高星粉比）";
  } else if (followers >= 200 && starPerFollower < 1.5) {
    influenceArchetypeZh = "社区引力型";
  } else if (forkToStarPct >= 22 && totalForks >= 20) {
    influenceArchetypeZh = "实用工具/基建作者";
  } else if (careerReviews >= 50 && reviewToPrPct >= 40) {
    influenceArchetypeZh = "代码守门人";
  } else if (careerTotal >= 1500) {
    influenceArchetypeZh = "高产实干派";
  }

  // 4. Multi-dimension capability score (reusing existing proven score.ts)
  const multiScore = calculateMultiDimensionScores({
    commits: careerCommits,
    contributedRepos,
    pullRequests: careerPRs,
    reviews: careerReviews,
    issues: careerIssues,
    totalStars,
    totalForks,
    followers,
    languageDiversity: languages.length,
    publicRepos: publicOwnedRepos,
    following,
    createdAt: createdMs,
  });

  // 5. Smart Pride Metrics (10 candidates, auto-pick best 4, user can customize)
  const metrics: PrideMetric[] = [
    {
      key: "totalStars",
      value: totalStars,
      prideScore:
        totalStars >= 1000
          ? 99
          : totalStars >= 200
            ? 93
            : totalStars >= 50
              ? 82
              : totalStars >= 10
                ? 60
                : 18,
    },
    {
      key: "careerTotal",
      value: careerTotal,
      prideScore:
        careerTotal >= 5000
          ? 97
          : careerTotal >= 1500
            ? 90
            : careerTotal >= 400
              ? 78
              : 45,
    },
    {
      key: "longestStreak",
      value: longestStreak,
      prideScore:
        longestStreak >= 60
          ? 96
          : longestStreak >= 25
            ? 88
            : longestStreak >= 10
              ? 74
              : 32,
    },
    {
      key: "accountYears",
      value: accountYears,
      prideScore:
        accountYears >= 10 ? 91 : accountYears >= 5 ? 81 : accountYears >= 2 ? 64 : 38,
    },
    {
      key: "peakDay",
      value: peakDay.count,
      prideScore:
        peakDay.count >= 50
          ? 92
          : peakDay.count >= 25
            ? 84
            : peakDay.count >= 12
              ? 68
              : 25,
    },
    {
      key: "totalForks",
      value: totalForks,
      prideScore:
        totalForks >= 300 ? 89 : totalForks >= 50 ? 77 : totalForks >= 10 ? 58 : 15,
    },
    {
      key: "careerCommits",
      value: careerCommits,
      prideScore:
        careerCommits >= 5000 ? 94 : careerCommits >= 1000 ? 83 : careerCommits >= 200 ? 66 : 35,
    },
    {
      key: "careerPRs",
      value: careerPRs,
      prideScore:
        careerPRs >= 200 ? 87 : careerPRs >= 50 ? 75 : careerPRs >= 10 ? 55 : 22,
    },
    {
      key: "publicRepos",
      value: publicOwnedRepos,
      prideScore:
        publicOwnedRepos >= 40 ? 79 : publicOwnedRepos >= 15 ? 67 : 42,
    },
    {
      key: "followers",
      value: followers,
      prideScore:
        followers >= 500 ? 91 : followers >= 100 ? 76 : followers >= 20 ? 50 : 12,
    },
  ];

  // Ensure careerTotal and careerCommits never both crowd the default top 4 (either direction)
  const sortedCandidates = [...metrics].sort(
    (a, b) => b.prideScore - a.prideScore
  );
  const defaultPrideKeys: PrideMetricKey[] = [];
  for (const item of sortedCandidates) {
    if (defaultPrideKeys.length >= 4) break;
    if (
      (item.key === "careerCommits" &&
        defaultPrideKeys.includes("careerTotal")) ||
      (item.key === "careerTotal" &&
        defaultPrideKeys.includes("careerCommits"))
    ) {
      continue;
    }
    defaultPrideKeys.push(item.key);
  }
  while (defaultPrideKeys.length < 4 && sortedCandidates[defaultPrideKeys.length]) {
    const fallback = sortedCandidates.find((c) => !defaultPrideKeys.includes(c.key));
    if (!fallback) break;
    defaultPrideKeys.push(fallback.key);
  }

  const flagshipRepos = repos
    .slice(0, 6)
    .map((r) => toRepoItem(r, primaryUser.login, pinnedSet, readmeMap));
  const pinnedRepos = pinnedRaw.map((r) =>
    toRepoItem(r, primaryUser.login, pinnedSet, readmeMap)
  );
  const recentRepos = (primaryUser.recentRepos?.nodes || [])
    .slice(0, 6)
    .map((r) => toRepoItem(r, primaryUser.login, pinnedSet));

  const profile = {
    identity: {
      login: primaryUser.login,
      name: primaryUser.name || null,
      avatarUrl: primaryUser.avatarUrl,
      bio: primaryUser.bio || null,
      company: primaryUser.company || null,
      location: primaryUser.location || null,
      websiteUrl: primaryUser.websiteUrl || null,
      createdAt: primaryUser.createdAt,
      accountYears,
      followers,
      following,
      publicOwnedRepos,
      contributedRepos,
    },
    stats: {
      totalStars,
      totalForks,
      careerTotal,
      careerCommits,
      careerPRs,
      careerIssues,
      careerReviews,
      starPerFollower,
      forkToStarPct,
      reviewToPrPct,
      influenceArchetypeZh,
    },
    rhythm: {
      lastYearTotal,
      activeDays,
      activeWeeks,
      longestStreak,
      currentStreak,
      longestBreak,
      peakDay,
      weekendRatioPct,
      rhythmTypeZh,
    },
    scores: {
      overallGrade: multiScore.overallGrade,
      totalScore: Math.round(multiScore.totalScore * 10) / 10,
      bestDimension: multiScore.bestDimension,
      commitScore: Math.round(multiScore.commitScore * 10) / 10,
      collaborationScore: Math.round(multiScore.collaborationScore * 10) / 10,
      influenceScore: Math.round(multiScore.influenceScore * 10) / 10,
      explorationScore: Math.round(multiScore.explorationScore * 10) / 10,
    },
    defaultPrideKeys,
    languages,
    yearlyTrend,
    peakYear,
    calendarWeeks,
    pinnedRepos,
    flagshipRepos,
    recentRepos,
    craftSignals: {
      experimentalRatioPct:
        repos.length > 0 ? Math.round((experimentalCount / repos.length) * 100) : 0,
      longestLivedRepo:
        longestLivedRepo && longestLivedRepo.years > 0 ? longestLivedRepo : null,
    },
    meta: {
      fetchedAt: nowMs,
      cached: Boolean(options.cached),
      includesPrivate: options.includesPrivate,
      yearsPartial: options.yearsPartial,
      yearsCovered: yearlyTrend.length,
    },
  };
  return { ...profile, prideMetrics: formatPrideMetrics(metrics, profile) };
}

/**
 * Compact evidence payload fed to DeepSeek-Flash (high reasoning) so tokens stay focused on high-signal facts.
 */
export function buildSoulEvidencePayload(profile: ProfileDataResponse) {
  return {
    identity: {
      login: profile.identity.login,
      name: profile.identity.name,
      bio: profile.identity.bio,
      company: profile.identity.company,
      location: profile.identity.location,
      accountYears: profile.identity.accountYears,
      followers: profile.identity.followers,
      publicOwnedRepos: profile.identity.publicOwnedRepos,
      contributedRepos: profile.identity.contributedRepos,
    },
    stats: profile.stats,
    rhythm: profile.rhythm,
    scores: profile.scores,
    topLanguages: profile.languages.slice(0, 6).map((l) => ({
      lang: l.name,
      pct: l.percentage,
    })),
    yearlyTrend: profile.yearlyTrend,
    peakYear: profile.peakYear,
    craftSignals: profile.craftSignals,
    pinned: profile.pinnedRepos.slice(0, 5).map((r) => ({
      name: r.name,
      stars: r.stars,
      forks: r.forks,
      lang: r.language,
      desc: r.description,
      spanYears: r.spanYears,
    })),
    flagshipRepos: profile.flagshipRepos.slice(0, 5).map((r) => ({
      name: r.name,
      stars: r.stars,
      forks: r.forks,
      lang: r.language,
      desc: r.description,
      topics: r.topics.slice(0, 4),
      spanYears: r.spanYears,
      readmeSnippet: r.readmeSnippet || "",
    })),
    recentRepos: profile.recentRepos.slice(0, 6).map((r) => ({
      name: r.name,
      stars: r.stars,
      lang: r.language,
      pushedAt: r.pushedAt.slice(0, 10),
      desc: r.description,
    })),
  };
}
