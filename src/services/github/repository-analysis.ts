import type { ProfileLanguageItem, ProfileRepoItem } from "@/shared/types/profile";
import type { RawGraphQLPrimaryUser, RawGraphQLRepo } from "./graphql-queries";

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

function calcSpanYears(createdAt: string, pushedAt: string): number {
  const start = new Date(createdAt).getTime();
  const end = new Date(pushedAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round(((end - start) / (365.25 * 24 * 3600 * 1000)) * 10) / 10;
}

function toRepoItem(
  repo: RawGraphQLRepo,
  login: string,
  pinnedSet: Set<string>
): ProfileRepoItem {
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
  };
}

function topLanguages(langBytesMap: Map<string, { bytes: number; color: string }>): ProfileLanguageItem[] {
  const totalLangBytes = Array.from(langBytesMap.values()).reduce(
    (s, x) => s + x.bytes,
    0
  );
  return Array.from(langBytesMap.entries())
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
}

export function analyzeRepositories(primaryUser: RawGraphQLPrimaryUser) {
  const repos = primaryUser.repositories.nodes || [];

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
  const languages = topLanguages(langBytesMap);
  const toItem = (repo: RawGraphQLRepo) => toRepoItem(repo, primaryUser.login, pinnedSet);
  return {
    totalStars,
    totalForks,
    publicOwnedRepos: primaryUser.repositories.totalCount || repos.length,
    languages,
    pinnedRepos: pinnedRaw.map(toItem),
    flagshipRepos: repos.slice(0, 6).map(toItem),
    recentRepos: (primaryUser.recentRepos?.nodes || []).slice(0, 6).map(toItem),
    craftSignals: {
      experimentalRatioPct:
        repos.length > 0 ? Math.round((experimentalCount / repos.length) * 100) : 0,
      longestLivedRepo:
        longestLivedRepo && longestLivedRepo.years > 0 ? longestLivedRepo : null,
    },
  };
}
