import type { GitHubApiClient } from "./github-api-client";

export interface GitHubRepoListItem {
  id: number;
  name: string;
  full_name: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  description: string | null;
  private?: boolean;
  pushed_at?: string | null;
}

export async function fetchPublicReposForUsername(
  client: GitHubApiClient,
  username: string
): Promise<GitHubRepoListItem[]> {
  const repos: GitHubRepoListItem[] = [];
  let page = 1;

  while (true) {
    const response = await client.fetchWithAuth(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&page=${page}&sort=pushed`
    );

    if (!response.ok) {
      if (page === 1) {
        console.warn(
          `[GitHubRepoList] Failed to fetch public repos for ${username}: ${response.status}`
        );
      }
      break;
    }

    const batch = (await response.json()) as GitHubRepoListItem[];
    if (!batch.length) {
      break;
    }

    repos.push(...batch);
    if (batch.length < 100) {
      break;
    }
    page += 1;
  }

  return repos;
}

export async function fetchAuthenticatedUserRepos(
  client: GitHubApiClient,
  options: { includePrivateRepos: boolean }
): Promise<GitHubRepoListItem[]> {
  const visibility = options.includePrivateRepos ? "all" : "public";
  const affiliation = "owner,collaborator,organization_member";
  const repos: GitHubRepoListItem[] = [];
  let page = 1;

  while (true) {
    const url =
      `https://api.github.com/user/repos?per_page=100&page=${page}` +
      `&sort=pushed&visibility=${visibility}&affiliation=${encodeURIComponent(affiliation)}`;

    const response = await client.fetchWithAuth(url);

    if (!response.ok) {
      if (page === 1) {
        throw new Error(
          `Failed to fetch authenticated user repos: HTTP ${response.status}`
        );
      }
      break;
    }

    const batch = (await response.json()) as GitHubRepoListItem[];
    if (!batch.length) {
      break;
    }

    repos.push(...batch);
    if (batch.length < 100) {
      break;
    }
    page += 1;
  }

  return repos;
}

export async function fetchUserRepositories(
  client: GitHubApiClient,
  username: string,
  includePrivateRepos: boolean
): Promise<GitHubRepoListItem[]> {
  if (includePrivateRepos) {
    return fetchAuthenticatedUserRepos(client, { includePrivateRepos: true });
  }

  try {
    return await fetchAuthenticatedUserRepos(client, {
      includePrivateRepos: false,
    });
  } catch (error) {
    console.warn(
      `[GitHubRepoList] Authenticated public repo fetch failed, falling back to public API for ${username}:`,
      error
    );
    return fetchPublicReposForUsername(client, username);
  }
}
