/**
 * Smart repository scoring and filtering for extended data fetches.
 */

export interface SmartScoreRepo {
  full_name?: string;
  stargazers_count?: number;
  forks_count?: number;
  pushed_at?: string;
  description?: string | null;
  size?: number;
  topics?: string[];
  language?: string | null;
  fork?: boolean;
}

export interface CategorizeRepositoriesOptions {
  enabled: boolean;
  maxRecent: number;
  maxPopular: number;
}

export interface CategorizedRepositories<T> {
  recentReposRaw: T[];
  popularReposRaw: T[];
}

export function calculateRepoSmartScore(
  repo: SmartScoreRepo | null | undefined,
  username: string
): number {
  if (!repo?.full_name) {
    return 0;
  }

  const stars = repo.stargazers_count ?? 0;
  const forks = repo.forks_count ?? 0;
  const popularity = Math.min(
    25,
    Math.log10(stars + 1) * 8 + Math.log10(forks + 1) * 3
  );

  let activity = 0;
  if (repo.pushed_at) {
    const daysSincePush =
      (Date.now() - new Date(repo.pushed_at).getTime()) / (1000 * 60 * 60 * 24);
    activity = Math.max(0, Math.min(25, 25 - daysSincePush * 0.1));
  }

  const description = repo.description ?? "";
  const completeness =
    (description.length >= 10 ? 8 : 0) +
    ((repo.size ?? 0) > 1 ? 10 : 0) +
    Math.min(7, (repo.topics ?? []).length * 2);

  const codeQuality = (repo.language ? 10 : 0) + (!repo.fork ? 5 : 0);

  const owner = repo.full_name.split("/")[0] ?? "";
  const relevance =
    owner.toLowerCase() === username.toLowerCase() ? 10 : 0;

  const total = popularity + activity + completeness + codeQuality + relevance;
  return parseFloat(Math.min(100, total).toFixed(1));
}

export function smartFilterRepositories<T extends SmartScoreRepo>(
  repos: T[],
  username: string,
  maxCount: number
): T[] {
  if (!repos.length || maxCount <= 0) {
    return [];
  }

  return [...repos]
    .sort(
      (a, b) =>
        calculateRepoSmartScore(b, username) - calculateRepoSmartScore(a, username)
    )
    .slice(0, maxCount);
}

function categorizeWithLegacyStrategy<T extends SmartScoreRepo>(
  filteredRepos: T[],
  maxRecent: number,
  maxPopular: number
): CategorizedRepositories<T> {
  const recentReposRaw = [...filteredRepos]
    .sort((a, b) => {
      const timeA = a.pushed_at ? new Date(a.pushed_at).getTime() : 0;
      const timeB = b.pushed_at ? new Date(b.pushed_at).getTime() : 0;
      return timeB - timeA;
    })
    .slice(0, maxRecent);

  const recentRepoIds = new Set(recentReposRaw.map((repo) => repo.full_name));
  const popularReposRaw = [...filteredRepos]
    .filter((repo) => !recentRepoIds.has(repo.full_name))
    .sort((a, b) => {
      const starsA = a.stargazers_count || 0;
      const starsB = b.stargazers_count || 0;
      return starsB - starsA;
    })
    .slice(0, maxPopular);

  return { recentReposRaw, popularReposRaw };
}

function logTopScoredRepositories<T extends SmartScoreRepo>(
  sortedRepos: T[],
  username: string
): void {
  const top5 = sortedRepos.slice(0, 5);
  console.log("🎯 [SmartFilter] Top 5 repositories:");
  top5.forEach((repo, index) => {
    const score = calculateRepoSmartScore(repo, username);
    console.log(`   ${index + 1}. ${repo.full_name} (score: ${score})`);
  });
}

export function categorizeRepositoriesForExtendedFetch<T extends SmartScoreRepo>(
  filteredRepos: T[],
  username: string,
  options: CategorizeRepositoriesOptions
): CategorizedRepositories<T> {
  const { enabled, maxRecent, maxPopular } = options;

  if (!enabled) {
    return categorizeWithLegacyStrategy(filteredRepos, maxRecent, maxPopular);
  }

  const sorted = [...filteredRepos].sort(
    (a, b) =>
      calculateRepoSmartScore(b, username) - calculateRepoSmartScore(a, username)
  );

  if (sorted.length > 0) {
    logTopScoredRepositories(sorted, username);
  }

  const recentReposRaw = sorted.slice(0, maxRecent);
  const popularReposRaw = sorted.slice(maxRecent, maxRecent + maxPopular);

  return { recentReposRaw, popularReposRaw };
}
