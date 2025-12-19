/**
 * GitHub Extended Data Fetch Module
 * Fetches detailed repository, commit, README, and tech stack data for AI analysis
 *
 * Design principles:
 * - Minimal configuration: Reasonable defaults, works out of the box
 * - Type safety: Complete TypeScript type definitions
 * - Reuse first: Based on existing token management and fetch logic
 * - Fail fast: Parameter validation and error handling
 */

import type {
  GitHubExtendedData,
  RepositoryDetailData,
  CommitDetailData,
  ReadmeDetailData,
  TechStackFileData,
  TechStackFileType,
  TimeStatsData,
} from "../../shared/types";
import {
  API_CACHE_CONFIG,
  EXTENDED_FETCH_CONFIG,
} from "@shared/constants/github-extended-cache";
import { GitHubTokenManager, createTokenManager } from "./token-manager";

// ==================== Configuration ====================

const DATA_FETCH_CONSTANTS = {
  MAX_RECENT_REPOSITORIES: EXTENDED_FETCH_CONFIG.maxRecentRepositories,
  MAX_POPULAR_REPOSITORIES: EXTENDED_FETCH_CONFIG.maxPopularRepositories,
  MAX_COMMITS_TOTAL: EXTENDED_FETCH_CONFIG.maxCommitsTotal,
  MAX_TIME_STATS_REPOS: EXTENDED_FETCH_CONFIG.maxTimeStatsRepos,
  REQUEST_DELAY_MS: EXTENDED_FETCH_CONFIG.requestDelay,
  INCLUDE_README: EXTENDED_FETCH_CONFIG.includeReadme,
  INCLUDE_TECH_STACK_FILES: EXTENDED_FETCH_CONFIG.includeTechStackFiles,
  INCLUDE_TIME_STATS: EXTENDED_FETCH_CONFIG.includeTimeStats,
} as const;

// ==================== Repository Processing Tracker ====================

/**
 * Repository processing tracker for deduplication
 */
class RepositoryProcessingTracker {
  private processedRepositories = new Set<string>();
  private processingStats = {
    totalChecked: 0,
    duplicatesAvoided: 0,
    uniqueProcessed: 0,
  };

  shouldProcessRepository(repo: any): boolean {
    this.processingStats.totalChecked++;

    if (!repo || !repo.full_name || repo.archived) {
      return false;
    }

    if (this.processedRepositories.has(repo.full_name)) {
      this.processingStats.duplicatesAvoided++;
      return false;
    }

    return true;
  }

  markRepositoryProcessed(repoFullName: string): void {
    if (!this.processedRepositories.has(repoFullName)) {
      this.processedRepositories.add(repoFullName);
      this.processingStats.uniqueProcessed++;
    }
  }

  getProcessingStats() {
    return {
      ...this.processingStats,
      deduplicationRate:
        this.processingStats.totalChecked > 0
          ? (
              (this.processingStats.duplicatesAvoided /
                this.processingStats.totalChecked) *
              100
            ).toFixed(2) + "%"
          : "0%",
    };
  }

  reset(): void {
    this.processedRepositories.clear();
    this.processingStats = {
      totalChecked: 0,
      duplicatesAvoided: 0,
      uniqueProcessed: 0,
    };
  }

  getProcessedRepositories(): string[] {
    return Array.from(this.processedRepositories);
  }
}

// ==================== Extended Fetch Service ====================

/**
 * GitHub Extended Fetch Service
 * Handles all extended data fetching with dependency injection
 */
export class ExtendedFetchService {
  private tokenManager: GitHubTokenManager;
  private repositoryTracker = new RepositoryProcessingTracker();

  constructor(githubTokens: string) {
    this.tokenManager = createTokenManager(githubTokens);
  }

  /**
   * Make authenticated GitHub API request
   */
  async fetchWithAuth(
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
   * Smart delay between requests
   */
  private async smartDelay(ms: number = 1000): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Fetch extended GitHub data for a user
   */
  async fetchExtendedGitHubData(
    username: string,
    repos: any[]
  ): Promise<GitHubExtendedData> {
    console.log(
      `🔧 [ExtendedFetch] Starting extended data fetch for ${username}, ${repos.length} repos`
    );
    const startTime = Date.now();

    // Reset tracker for new session
    this.repositoryTracker.reset();

    const extendedData: GitHubExtendedData = {
      version: "1.1.0",
      fetchedAt: Date.now(),
      username,
      recentRepositories: [],
      popularRepositories: [],
      commits: [],
      readmes: [],
      techStackFiles: [],
      timeStats: [],
      projectTypeAnalysis: {
        primaryType: "web_application",
        secondaryTypes: [],
        confidence: 0.5,
        sources: {
          techStackFiles: 0,
          languageStats: 0,
          topics: 0,
          readme: 0,
          description: 0,
        },
      },
      techStackAnalysis: {
        primaryStack: [],
        supportingTools: [],
        confidence: 0.5,
        sources: {
          techStackFiles: 0,
          readme: 0,
        },
      },
      analysisMetadata: {
        version: "1.0.0",
        analyzedAt: Date.now(),
        processingTime: 0,
        dataQuality: 0.5,
      },
    };

    try {
      // 1. Fetch and categorize repositories
      console.log(`📦 [ExtendedFetch] Categorizing repositories`);
      const { recentRepos, popularRepos } =
        await this.fetchAndCategorizeRepositories(username, repos);

      extendedData.recentRepositories = recentRepos;
      extendedData.popularRepositories = popularRepos;

      // 2. Fetch commits via search API
      console.log(`💾 [ExtendedFetch] Fetching commits via search API`);
      extendedData.commits = await this.fetchCommitsBySearch(username);

      // 3. Extract README info
      if (DATA_FETCH_CONSTANTS.INCLUDE_README) {
        console.log(`📄 [ExtendedFetch] Extracting README files`);
        extendedData.readmes = this.extractReadmes(recentRepos, popularRepos);
      }

      // 4. Fetch tech stack files
      if (DATA_FETCH_CONSTANTS.INCLUDE_TECH_STACK_FILES) {
        console.log(`🔧 [ExtendedFetch] Fetching tech stack files`);
        const allRepos = [...recentRepos, ...popularRepos];
        const uniqueRepoNames = new Set(allRepos.map((repo) => repo.fullName));
        const uniqueRepos = Array.from(uniqueRepoNames)
          .map((name) => repos.find((r) => r.full_name === name))
          .filter((repo): repo is any => repo !== undefined);

        extendedData.techStackFiles = await this.fetchTechStackFiles(
          username,
          uniqueRepos
        );
      }

      // 5. Fetch time stats
      if (DATA_FETCH_CONSTANTS.INCLUDE_TIME_STATS) {
        console.log(`📊 [ExtendedFetch] Fetching time statistics`);
        const timeStatsRepos = repos
          .filter((repo) =>
            extendedData.recentRepositories.some(
              (r) => r.fullName === repo.full_name
            )
          )
          .slice(0, DATA_FETCH_CONSTANTS.MAX_TIME_STATS_REPOS);

        extendedData.timeStats = await this.fetchTimeStats(
          username,
          timeStatsRepos
        );
      }

      const processingTime = Date.now() - startTime;
      extendedData.analysisMetadata.processingTime = processingTime;

      console.log(`✅ [ExtendedFetch] Completed in ${processingTime}ms`);
      console.log(`📊 Data summary:`);
      console.log(
        `   - Recent repositories: ${extendedData.recentRepositories.length}`
      );
      console.log(
        `   - Popular repositories: ${extendedData.popularRepositories.length}`
      );
      console.log(`   - Commits: ${extendedData.commits.length}`);
      console.log(`   - READMEs: ${extendedData.readmes.length}`);
      console.log(
        `   - Tech stack files: ${extendedData.techStackFiles.length}`
      );
      console.log(`   - Time stats: ${extendedData.timeStats.length}`);

      return extendedData;
    } catch (error) {
      console.error(`❌ [ExtendedFetch] Error:`, error);
      throw error;
    }
  }

  /**
   * Fetch and categorize repositories
   */
  private async fetchAndCategorizeRepositories(
    username: string,
    repos: any[]
  ): Promise<{
    recentRepos: RepositoryDetailData[];
    popularRepos: RepositoryDetailData[];
  }> {
    if (repos.length === 0) {
      return { recentRepos: [], popularRepos: [] };
    }

    const filteredRepos = repos.filter((repo) =>
      this.repositoryTracker.shouldProcessRepository(repo)
    );

    // Sort by push time for recent repos
    const sortedByTime = [...filteredRepos].sort(
      (a, b) =>
        new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime()
    );

    // Sort by stars for popular repos
    const sortedByStars = [...filteredRepos].sort(
      (a, b) => b.stargazers_count - a.stargazers_count
    );

    const recentRepoIds = new Set(
      sortedByTime
        .slice(0, DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES)
        .map((repo) => repo.full_name)
    );

    const popularRepoIds = new Set(
      sortedByStars
        .slice(0, DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES)
        .map((repo) => repo.full_name)
    );

    // Merge unique repos
    const uniqueRepoIds = new Set<string>();
    recentRepoIds.forEach((id) => uniqueRepoIds.add(id));
    popularRepoIds.forEach((id) => uniqueRepoIds.add(id));

    const uniqueRepos = Array.from(uniqueRepoIds)
      .map((id) => filteredRepos.find((repo: any) => repo.full_name === id))
      .filter((repo): repo is any => repo !== undefined);

    // Process repository details
    const repoDetailsMap = new Map<string, RepositoryDetailData>();

    for (const repo of uniqueRepos) {
      const repoDetail = await this.processRepositoryDetail(repo);
      if (repoDetail) {
        repoDetailsMap.set(repo.full_name, repoDetail);
        this.repositoryTracker.markRepositoryProcessed(repo.full_name);
      }
    }

    // Categorize results
    const recentRepos = sortedByTime
      .slice(0, DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES)
      .map((repo) => repoDetailsMap.get(repo.full_name))
      .filter(Boolean) as RepositoryDetailData[];

    const popularRepos = sortedByStars
      .slice(0, DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES)
      .filter((repo) => !recentRepoIds.has(repo.full_name))
      .map((repo) => repoDetailsMap.get(repo.full_name))
      .filter(Boolean) as RepositoryDetailData[];

    return { recentRepos, popularRepos };
  }

  /**
   * Process single repository detail
   */
  private async processRepositoryDetail(
    repo: any
  ): Promise<RepositoryDetailData | null> {
    try {
      const repoDetail: RepositoryDetailData = {
        name: repo.name,
        fullName: repo.full_name,
        description: repo.description || "",
        private: repo.private,
        language: repo.language || "",
        stargazersCount: repo.stargazers_count,
        forksCount: repo.forks_count,
        createdAt: repo.created_at,
        updatedAt: repo.updated_at,
        pushedAt: repo.pushed_at,
        size: repo.size,
        defaultBranch: repo.default_branch,
        topics: repo.topics || [],
        hasReadme: false,
      };

      // Fetch README if enabled
      if (DATA_FETCH_CONSTANTS.INCLUDE_README) {
        try {
          await this.smartDelay(DATA_FETCH_CONSTANTS.REQUEST_DELAY_MS);

          const readmeUrl = `https://api.github.com/repos/${repo.full_name}/readme`;
          const readmeResponse = await this.fetchWithAuth(readmeUrl);

          if (readmeResponse.ok) {
            const readmeData = (await readmeResponse.json()) as any;
            repoDetail.hasReadme = true;
            repoDetail.readmeContent = Buffer.from(
              readmeData.content,
              "base64"
            ).toString("utf-8");
            repoDetail.readmeSize = readmeData.size;
          }
        } catch (error) {
          console.warn(`⚠️ Failed to fetch README for ${repo.name}:`, error);
        }
      }

      return repoDetail;
    } catch (error) {
      console.error(`❌ Error processing repository ${repo.name}:`, error);
      return null;
    }
  }

  /**
   * Fetch commits via GitHub Search API
   */
  private async fetchCommitsBySearch(
    username: string
  ): Promise<CommitDetailData[]> {
    const commits: CommitDetailData[] = [];
    const perPage = 100;
    const maxPages = Math.ceil(
      DATA_FETCH_CONSTANTS.MAX_COMMITS_TOTAL / perPage
    );

    for (
      let page = 1;
      page <= maxPages &&
      commits.length < DATA_FETCH_CONSTANTS.MAX_COMMITS_TOTAL;
      page++
    ) {
      try {
        if (page > 1) {
          await this.smartDelay(DATA_FETCH_CONSTANTS.REQUEST_DELAY_MS * 2);
        }

        const searchUrl = `https://api.github.com/search/commits?q=author:${username}&sort=author-date&order=desc&per_page=${perPage}&page=${page}`;

        const response = await this.fetchWithAuth(searchUrl, {
          headers: {
            Accept: "application/vnd.github.cloak-preview+json",
          },
        });

        if (!response.ok) {
          console.warn(
            `⚠️ Failed to fetch commits page ${page}: ${response.status}`
          );
          break;
        }

        const searchData = (await response.json()) as {
          total_count: number;
          items: Array<{
            sha: string;
            commit: {
              message: string;
              author: { name: string; email: string; date: string };
              committer: { name: string; email: string; date: string };
            };
            repository: { full_name: string };
          }>;
        };

        if (!searchData.items || !searchData.items.length) {
          break;
        }

        for (const item of searchData.items) {
          commits.push({
            sha: item.sha,
            message: item.commit.message,
            author: {
              name: item.commit.author.name,
              email: item.commit.author.email,
              date: item.commit.author.date,
            },
            committer: {
              name: item.commit.committer.name,
              email: item.commit.committer.email,
              date: item.commit.committer.date,
            },
            repository: item.repository.full_name,
          });
        }

        if (searchData.items.length < perPage) {
          break;
        }
      } catch (error) {
        console.error(`❌ Error fetching commits page ${page}:`, error);
        break;
      }
    }

    return commits.slice(0, DATA_FETCH_CONSTANTS.MAX_COMMITS_TOTAL);
  }

  /**
   * Extract README info from processed repositories
   */
  private extractReadmes(
    recentRepos: RepositoryDetailData[],
    popularRepos: RepositoryDetailData[]
  ): ReadmeDetailData[] {
    const readmes: ReadmeDetailData[] = [];
    const allRepos = [...recentRepos, ...popularRepos];

    for (const repo of allRepos) {
      if (repo.hasReadme && repo.readmeContent) {
        readmes.push({
          repository: repo.fullName,
          name: "README.md",
          path: "README.md",
          content: Buffer.from(repo.readmeContent, "utf-8").toString("base64"),
          size: repo.readmeSize || 0,
          encoding: "base64",
          sha: "",
          downloadUrl: `https://raw.githubusercontent.com/${repo.fullName}/master/README.md`,
        });
      }
    }

    return readmes;
  }

  /**
   * Fetch tech stack files
   */
  private async fetchTechStackFiles(
    username: string,
    repos: any[]
  ): Promise<TechStackFileData[]> {
    const techStackFiles: TechStackFileData[] = [];
    const TECH_STACK_FILES: Record<string, TechStackFileType> = {
      "package.json": "package.json",
      "pyproject.toml": "pyproject.toml",
      "requirements.txt": "requirements.txt",
      Pipfile: "Pipfile",
      "Cargo.toml": "Cargo.toml",
      "go.mod": "go.mod",
      "composer.json": "composer.json",
      "pom.xml": "pom.xml",
      "build.gradle": "build.gradle",
      Gemfile: "Gemfile",
      "pubspec.yaml": "pubspec.yaml",
      "mix.exs": "mix.exs",
      "project.clj": "project.clj",
      "stack.yaml": "stack.yaml",
      "deno.json": "deno.json",
      "bun.lockb": "bun.lockb",
    };

    const reposToProcess = repos
      .filter((repo) => repo && repo.full_name && !repo.archived)
      .slice(0, 10);

    for (const repo of reposToProcess) {
      try {
        await this.smartDelay(200);
        const contentsUrl = `https://api.github.com/repos/${repo.full_name}/contents`;
        const contentsResponse = await this.fetchWithAuth(contentsUrl);

        if (!contentsResponse.ok) {
          continue;
        }

        const contents = (await contentsResponse.json()) as any[];
        const techStackItems = contents.filter(
          (item) => item.type === "file" && TECH_STACK_FILES[item.name]
        );

        for (const item of techStackItems) {
          try {
            await this.smartDelay(100);
            const fileResponse = await this.fetchWithAuth(item.url);

            if (fileResponse.ok) {
              const fileData = (await fileResponse.json()) as any;

              if (fileData.encoding === "base64" && fileData.content) {
                techStackFiles.push({
                  repository: repo.full_name,
                  name: item.name,
                  fileType: TECH_STACK_FILES[item.name],
                  path: item.path,
                  content: fileData.content,
                  size: fileData.size,
                  encoding: fileData.encoding,
                  sha: fileData.sha,
                  downloadUrl: fileData.download_url,
                });
              }
            }
          } catch (error) {
            console.warn(`⚠️ Failed to fetch ${item.name} for ${repo.name}`);
          }
        }
      } catch (error) {
        console.warn(`⚠️ Failed to fetch contents for ${repo.full_name}`);
      }
    }

    return techStackFiles;
  }

  /**
   * Fetch time statistics
   */
  private async fetchTimeStats(
    username: string,
    repos: any[]
  ): Promise<TimeStatsData[]> {
    const timeStatsData: TimeStatsData[] = [];
    const maxRepos = DATA_FETCH_CONSTANTS.MAX_TIME_STATS_REPOS;

    const targetRepos = repos
      .filter((repo) => repo && repo.full_name && !repo.archived)
      .sort(
        (a, b) =>
          new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime()
      )
      .slice(0, maxRepos);

    for (const repo of targetRepos) {
      try {
        const timeStats: TimeStatsData = {
          repository: repo.full_name,
          punchCard: [],
          commitActivity: [],
          contributors: [],
        };

        // Fetch punch card
        await this.smartDelay(300);
        const punchCardResponse = await this.fetchWithAuth(
          `https://api.github.com/repos/${repo.full_name}/stats/punch_card`
        );
        if (punchCardResponse.ok) {
          timeStats.punchCard = await punchCardResponse.json();
        }

        // Fetch commit activity
        await this.smartDelay(300);
        const commitActivityResponse = await this.fetchWithAuth(
          `https://api.github.com/repos/${repo.full_name}/stats/commit_activity`
        );
        if (commitActivityResponse.ok) {
          timeStats.commitActivity = await commitActivityResponse.json();
        }

        // Fetch contributors
        await this.smartDelay(300);
        const contributorsResponse = await this.fetchWithAuth(
          `https://api.github.com/repos/${repo.full_name}/stats/contributors`
        );
        if (contributorsResponse.ok) {
          timeStats.contributors = await contributorsResponse.json();
        }

        timeStatsData.push(timeStats);
      } catch (error) {
        console.error(`❌ Error fetching time stats for ${repo.full_name}`);
      }
    }

    return timeStatsData;
  }

  /**
   * Get processing statistics
   */
  getRepositoryProcessingStats() {
    return this.repositoryTracker.getProcessingStats();
  }

  /**
   * Get processed repositories list
   */
  getProcessedRepositories(): string[] {
    return this.repositoryTracker.getProcessedRepositories();
  }
}

/**
 * Factory function to create ExtendedFetchService
 */
export function createExtendedFetchService(
  githubTokens: string
): ExtendedFetchService {
  return new ExtendedFetchService(githubTokens);
}
