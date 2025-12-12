// GitHub API fetch service for Hono architecture
// Handles user data and contributions fetching

import { GitHubTokenManager, createTokenManager } from "./token-manager";
import { calculateMultiDimensionScores } from "./score";

// Type definitions
export interface GitHubUserData {
  github_id: number;
  login: string;
  name: string | null;
  avatar_url: string;
  bio: string | null;
  blog: string | null;
  location: string | null;
  twitter_username: string | null;
  public_repos: number;
  followers: number;
  following: number;
  created_at: number;
}

export interface GitHubContributionsData {
  commits: number;
  pull_requests: number;
  contribution_score: number;
  total_stars: number;
  public_repos: number;
  followers: number;
  following: number;
  issues: number;
  reviews: number;
  total_forks: number;
  contributed_repos: number;
  language_stats: LanguageStatsSummary;
}

export interface LanguageStatsSummary {
  totalLanguages: number;
  totalBytes: number;
  analyzedRepos: number;
  languages: LanguageStatEntry[];
  primaryLanguage?: LanguageStatEntry;
  metadata: {
    analysisVersion: string;
    lastUpdated: number;
    cacheExpiry: number;
  };
}

export interface LanguageStatEntry {
  language: string;
  totalBytes: number;
  repoCount: number;
  primaryRepoCount: number;
  percentageByBytes: number;
  percentageByRepos: number;
  languageRank: number;
  repos: string[];
}

export interface GitHubRepoResponse {
  id: number;
  name: string;
  full_name: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  description: string | null;
}

/**
 * GitHub API Service
 * Handles all GitHub API interactions with token management
 */
export class GitHubService {
  private tokenManager: GitHubTokenManager;

  constructor(githubTokens: string) {
    this.tokenManager = createTokenManager(githubTokens);
  }

  /**
   * Make authenticated GitHub API request
   */
  private async fetchWithAuth(
    url: string,
    options: RequestInit = {}
  ): Promise<Response> {
    const token = this.tokenManager.getBestAvailableToken();

    if (!token) {
      throw new Error("No available GitHub tokens");
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "gitportrait-app",
      ...options.headers,
    };

    try {
      const response = await fetch(url, { ...options, headers });

      if (response.ok) {
        this.tokenManager.recordTokenSuccess(token);
      } else if (response.status === 401 || response.status === 403) {
        this.tokenManager.recordTokenError(
          token,
          new Error(`HTTP ${response.status}: ${response.statusText}`)
        );
      }

      return response;
    } catch (error) {
      this.tokenManager.recordTokenError(token, error as Error);
      throw error;
    }
  }

  /**
   * Make GraphQL request to GitHub API
   */
  private async fetchGraphQL(
    query: string,
    variables: Record<string, any> = {}
  ): Promise<any> {
    const token = this.tokenManager.getBestAvailableToken();

    if (!token) {
      throw new Error("No available GitHub tokens for GraphQL");
    }

    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "gitportrait-app/1.0.0",
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        this.tokenManager.recordTokenError(
          token,
          new Error(`GraphQL HTTP ${response.status}: ${response.statusText}`)
        );
      }
      throw new Error(`GraphQL API responded with status ${response.status}`);
    }

    const data = (await response.json()) as {
      data?: any;
      errors?: any[];
    };

    if (data.errors) {
      console.warn("GraphQL errors:", data.errors);
      throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
    }

    this.tokenManager.recordTokenSuccess(token);
    return data.data;
  }

  /**
   * Fetch GitHub user data
   */
  async fetchUserData(username: string): Promise<GitHubUserData> {
    try {
      const userResponse = await this.fetchWithAuth(
        `https://api.github.com/users/${username}`
      );

      if (!userResponse.ok) {
        if (userResponse.status === 404) {
          return {
            github_id: 0,
            login: username,
            name: username,
            avatar_url: "https://github.com/identicons/avatar.png",
            bio: "",
            blog: "",
            location: "",
            twitter_username: "",
            public_repos: 0,
            followers: 0,
            following: 0,
            created_at: Date.now(),
          };
        }
        throw new Error(
          `GitHub API responded with status ${userResponse.status}`
        );
      }

      const userData = (await userResponse.json()) as any;
      return {
        github_id: userData.id,
        login: userData.login,
        name: userData.name,
        avatar_url: userData.avatar_url,
        bio: userData.bio,
        blog: userData.blog,
        location: userData.location,
        twitter_username: userData.twitter_username,
        public_repos: userData.public_repos,
        followers: userData.followers,
        following: userData.following,
        created_at: new Date(userData.created_at).getTime(),
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get contributed repos count using GraphQL
   */
  private async getContributedReposCount(username: string): Promise<number> {
    try {
      const query = `
        query($username: String!) {
          user(login: $username) {
            repositoriesContributedTo(
              first: 1
              includeUserRepositories: true
              contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, REPOSITORY, PULL_REQUEST_REVIEW]
            ) {
              totalCount
            }
          }
        }
      `;

      const data = await this.fetchGraphQL(query, { username });

      if (!data?.user?.repositoriesContributedTo) {
        return 0;
      }

      return data.user.repositoriesContributedTo.totalCount || 0;
    } catch (error) {
      console.error(
        `[getContributedReposCount] GraphQL failed for ${username}:`,
        error
      );
      return 0;
    }
  }

  /**
   * Calculate total forks from repos
   */
  private calculateTotalForks(reposData: GitHubRepoResponse[]): number {
    return reposData.reduce((sum, repo) => sum + (repo.forks_count || 0), 0);
  }

  /**
   * Get language statistics (simplified version)
   */
  private async getLanguageStatistics(
    username: string,
    reposData: GitHubRepoResponse[]
  ): Promise<LanguageStatsSummary> {
    try {
      const languageMap = new Map<string, LanguageStatEntry>();

      // Get primary languages from repos
      for (const repo of reposData.slice(0, 50)) {
        if (repo.language) {
          const existing =
            languageMap.get(repo.language) ||
            this.createEmptyLanguageEntry(repo.language);
          existing.primaryRepoCount++;
          existing.repoCount++;
          languageMap.set(repo.language, existing);
        }
      }

      const languages = Array.from(languageMap.values());
      const totalRepos = reposData.length;

      // Calculate percentages
      languages.forEach((lang) => {
        lang.percentageByRepos =
          totalRepos > 0
            ? Math.round((lang.repoCount / totalRepos) * 10000) / 100
            : 0;
      });

      // Sort by repo count
      languages.sort((a, b) => b.repoCount - a.repoCount);

      const primaryLanguage = languages.length > 0 ? languages[0] : undefined;

      return {
        totalLanguages: languages.length,
        totalBytes: 0,
        analyzedRepos: Math.min(reposData.length, 50),
        languages: languages.map((lang) => ({
          ...lang,
          languageRank: 0,
          repos: [],
        })),
        primaryLanguage: primaryLanguage
          ? {
              ...primaryLanguage,
              languageRank: 1,
              repos: [],
            }
          : undefined,
        metadata: {
          analysisVersion: "v4.1-optimized",
          lastUpdated: Date.now(),
          cacheExpiry: Date.now() + 86400 * 3 * 1000,
        },
      };
    } catch (error) {
      console.error(`[getLanguageStatistics] Error for ${username}:`, error);
      return this.createEmptyLanguageStats();
    }
  }

  private createEmptyLanguageEntry(language: string): LanguageStatEntry {
    return {
      language,
      totalBytes: 0,
      repoCount: 0,
      primaryRepoCount: 0,
      percentageByBytes: 0,
      percentageByRepos: 0,
      languageRank: 0,
      repos: [],
    };
  }

  private createEmptyLanguageStats(): LanguageStatsSummary {
    return {
      totalLanguages: 0,
      totalBytes: 0,
      analyzedRepos: 0,
      languages: [],
      primaryLanguage: undefined,
      metadata: {
        analysisVersion: "v4.1-optimized",
        lastUpdated: Date.now(),
        cacheExpiry: Date.now() + 86400 * 3 * 1000,
      },
    };
  }

  /**
   * Fetch GitHub contributions data
   */
  async fetchContributions(username: string): Promise<GitHubContributionsData> {
    try {
      // Parallel fetch multiple API data
      const [
        reposResponse,
        commitsResponse,
        prsResponse,
        issuesResponse,
        reviewsResponse,
        userResponse,
      ] = await Promise.all([
        this.fetchWithAuth(
          `https://api.github.com/users/${username}/repos?per_page=100`
        ),
        this.fetchWithAuth(
          `https://api.github.com/search/commits?q=author:${username}+author-date:>=${new Date(
            Date.now() - 10 * 365 * 24 * 60 * 60 * 1000
          ).toISOString()}`
        ),
        this.fetchWithAuth(
          `https://api.github.com/search/issues?q=author:${username}+type:pr`
        ),
        this.fetchWithAuth(
          `https://api.github.com/search/issues?q=author:${username}+type:issue`
        ),
        this.fetchWithAuth(
          `https://api.github.com/search/issues?q=reviewed-by:${username}+type:pr`
        ),
        this.fetchWithAuth(`https://api.github.com/users/${username}`),
      ]);

      // Process repos data
      const reposData: GitHubRepoResponse[] = reposResponse.ok
        ? await reposResponse.json()
        : [];

      // Process contributions data
      const commitsData: { total_count: number } = commitsResponse.ok
        ? await commitsResponse.json()
        : { total_count: 0 };

      const prsData: { total_count: number } = prsResponse.ok
        ? await prsResponse.json()
        : { total_count: 0 };

      const issuesData: { total_count: number } = issuesResponse.ok
        ? await issuesResponse.json()
        : { total_count: 0 };

      const reviewsData: { total_count: number } = reviewsResponse.ok
        ? await reviewsResponse.json()
        : { total_count: 0 };

      // Process user data
      let followers = 0;
      let following = 0;
      let created_at = Date.now();
      if (userResponse.ok) {
        const userData = (await userResponse.json()) as any;
        followers = userData.followers;
        following = userData.following;
        created_at = new Date(userData.created_at).getTime();
      }

      // Calculate basic metrics
      const totalStars = reposData.reduce(
        (sum, repo) => sum + repo.stargazers_count,
        0
      );

      // V4 additional data
      const totalForks = this.calculateTotalForks(reposData);
      const contributedRepos = await this.getContributedReposCount(username);
      const languageStats = await this.getLanguageStatistics(
        username,
        reposData
      );

      // Calculate contribution score
      const { totalScore: contribution_score } = calculateMultiDimensionScores({
        commits: commitsData.total_count,
        contributedRepos,
        pullRequests: prsData.total_count,
        reviews: reviewsData.total_count,
        issues: issuesData.total_count,
        totalStars,
        totalForks,
        followers,
        languageDiversity: languageStats.totalLanguages,
        publicRepos: reposData.length,
        following,
        createdAt: created_at,
      });

      return {
        commits: commitsData.total_count,
        pull_requests: prsData.total_count,
        contribution_score,
        total_stars: totalStars,
        public_repos: reposData.length,
        followers,
        following,
        issues: issuesData.total_count,
        reviews: reviewsData.total_count,
        total_forks: totalForks,
        contributed_repos: contributedRepos,
        language_stats: languageStats,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get complete user data (user info + contributions)
   */
  async getCompleteUserData(username: string): Promise<{
    user: GitHubUserData;
    contributions: GitHubContributionsData;
  }> {
    const [user, contributions] = await Promise.all([
      this.fetchUserData(username),
      this.fetchContributions(username),
    ]);

    return { user, contributions };
  }
}

/**
 * Create GitHub service instance
 */
export function createGitHubService(githubTokens: string): GitHubService {
  return new GitHubService(githubTokens);
}
