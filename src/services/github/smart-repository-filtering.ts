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
