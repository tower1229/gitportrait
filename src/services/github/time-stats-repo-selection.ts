import type {
  CommitDetailData,
  RepositoryDetailData,
} from "@/shared/types";
import { EXTENDED_FETCH_CONFIG } from "@/shared/constants/github-extended-cache";

export interface TimeStatsRepoTarget {
  full_name: string;
  pushed_at?: number | string;
  source: "commits" | "recent";
}

export interface SelectTimeStatsReposInput {
  commits: CommitDetailData[];
  recentRepos: RepositoryDetailData[];
  maxRepos?: number;
}

/**
 * Select repositories for time stats fetch: commits Top-N first, recent fills remainder.
 */
export function selectTimeStatsRepos(
  input: SelectTimeStatsReposInput
): TimeStatsRepoTarget[] {
  const maxRepos = input.maxRepos ?? EXTENDED_FETCH_CONFIG.maxTimeStatsRepos;
  const commitCounts = new Map<string, number>();

  for (const commit of input.commits) {
    const repo = commit.repository?.trim();
    if (!repo) continue;
    commitCounts.set(repo, (commitCounts.get(repo) ?? 0) + 1);
  }

  const fromCommits = [...commitCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxRepos)
    .map(([full_name]) => ({
      full_name,
      source: "commits" as const,
    }));

  const recentByName = new Map(
    input.recentRepos
      .filter((repo) => repo.fullName)
      .map((repo) => [repo.fullName, repo.pushedAt] as const)
  );

  const withRecentMetadata = fromCommits.map((repo) => ({
    ...repo,
    pushed_at: recentByName.get(repo.full_name),
  }));

  const selected = new Set(fromCommits.map((repo) => repo.full_name));
  const remaining = maxRepos - withRecentMetadata.length;

  if (remaining <= 0) {
    return withRecentMetadata;
  }

  const recentCandidates = [...input.recentRepos]
    .filter((repo) => repo.fullName && !selected.has(repo.fullName))
    .sort((a, b) => {
      const aPrivate = a.private ? 1 : 0;
      const bPrivate = b.private ? 1 : 0;
      if (aPrivate !== bPrivate) {
        return bPrivate - aPrivate;
      }
      return Date.parse(b.pushedAt) - Date.parse(a.pushedAt);
    });

  const result: TimeStatsRepoTarget[] = [...withRecentMetadata];

  for (const repo of recentCandidates) {
    if (result.length >= maxRepos) break;
    result.push({
      full_name: repo.fullName,
      pushed_at: repo.pushedAt,
      source: "recent" as const,
    });
    selected.add(repo.fullName);
  }

  return result;
}

export function selectTimeStatsRepoNames(input: SelectTimeStatsReposInput): string[] {
  return selectTimeStatsRepos(input).map((repo) => repo.full_name);
}
