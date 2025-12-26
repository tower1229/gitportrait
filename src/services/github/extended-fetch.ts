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
  SMART_FILTER_CONFIG,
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
   * Calculate smart score for a repository
   * Multi-dimensional scoring model considering popularity, activity, completeness, code quality, and relevance
   */
  private calculateRepoSmartScore(repo: any, username: string): number {
    // 异常处理：repo 为 null 或 undefined 时返回 0
    if (!repo) {
      return 0;
    }

    // 异常处理：full_name 缺失时返回 0
    if (!repo.full_name) {
      return 0;
    }

    const config = SMART_FILTER_CONFIG;

    // 1. 热度评分 (0-25分)
    const stars = repo.stargazers_count || 0;
    const forks = repo.forks_count || 0;
    const popularityScore = Math.min(
      25,
      Math.log10(stars + 1) * 8 + Math.log10(forks + 1) * 3
    );

    // 2. 活跃度评分 (0-25分)
    let activityScore = 0;
    if (repo.pushed_at) {
      const pushedAt = new Date(repo.pushed_at).getTime();
      const now = Date.now();
      const daysSincePush = (now - pushedAt) / (1000 * 60 * 60 * 24);
      activityScore = Math.max(
        0,
        Math.min(25, 25 - daysSincePush * config.activityDecayPerDay)
      );
    } else {
      // pushed_at 缺失时按 365 天处理
      activityScore = Math.max(0, 25 - 365 * config.activityDecayPerDay);
    }

    // 3. 完整度评分 (0-25分)
    let completenessScore = 0;
    // 描述评分 (8分)
    const description = repo.description || "";
    if (description.length >= config.minDescriptionLength) {
      completenessScore += 8;
    }
    // README 估算 (10分，size > 1KB 估算有 README)
    const size = repo.size || 0;
    if (size > 1) {
      completenessScore += 10;
    }
    // Topics 评分 (7分，数量 × 2，最高 7 分)
    const topics = repo.topics || [];
    completenessScore += Math.min(7, topics.length * 2);

    // 4. 代码质量评分 (0-15分)
    let codeQualityScore = 0;
    // 有语言 (10分)
    if (repo.language) {
      codeQualityScore += 10;
    }
    // 非 Fork (5分)
    if (!repo.fork) {
      codeQualityScore += 5;
    }

    // 5. 相关性评分 (0-10分)
    let relevanceScore = 0;
    // 从 full_name 提取 owner
    const owner = repo.full_name.split("/")[0] || "";
    if (owner.toLowerCase() === username.toLowerCase()) {
      relevanceScore = 10;
    }

    // 加权平均计算最终评分
    const finalScore =
      popularityScore * config.weights.popularity +
      activityScore * config.weights.activity +
      completenessScore * config.weights.completeness +
      codeQualityScore * config.weights.codeQuality +
      relevanceScore * config.weights.relevance;

    // 保留一位小数
    return Math.round(finalScore * 10) / 10;
  }

  /**
   * Smart filter repositories by multi-dimensional scoring
   */
  private smartFilterRepositories(
    repos: any[],
    username: string,
    maxCount: number
  ): any[] {
    // 异常处理：空列表返回空数组
    if (!repos || repos.length === 0) {
      return [];
    }

    // 异常处理：maxCount 为 0 或负数返回空数组
    if (maxCount <= 0) {
      return [];
    }

    // 为每个仓库计算智能评分并排序
    const scoredRepos = repos
      .map((repo) => ({
        repo,
        score: this.calculateRepoSmartScore(repo, username),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, maxCount)
      .map((item) => item.repo);

    return scoredRepos;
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

    // 基础过滤（已归档、无名称）
    const filteredRepos = repos.filter((repo) =>
      this.repositoryTracker.shouldProcessRepository(repo)
    );

    let sortedRepos: any[];

    // 检查是否启用智能筛选
    if (SMART_FILTER_CONFIG.enabled) {
      // 使用智能筛选：对过滤后的仓库进行智能评分排序
      const totalNeeded =
        DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES +
        DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES;
      sortedRepos = this.smartFilterRepositories(
        filteredRepos,
        username,
        totalNeeded
      );

      // 输出 Top 5 仓库的评分日志
      const top5 = sortedRepos.slice(0, 5).map((repo) => ({
        name: repo.full_name,
        score: this.calculateRepoSmartScore(repo, username),
      }));
      console.log(
        `[SmartFilter] Top 5 repositories: ${top5
          .map((r) => `${r.name} (score: ${r.score})`)
          .join(", ")}`
      );
    } else {
      // 回退到原有策略：按推送时间排序
      sortedRepos = [...filteredRepos].sort(
        (a, b) =>
          new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime()
      );
    }

    // 分类：前 N 个为"最近"，接下来 M 个为"热门"
    const recentReposRaw = sortedRepos.slice(
      0,
      DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES
    );
    const popularReposRaw = sortedRepos.slice(
      DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES,
      DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES +
        DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES
    );

    // 合并去重
    const recentRepoIds = new Set(recentReposRaw.map((repo) => repo.full_name));
    const popularRepoIds = new Set(
      popularReposRaw
        .filter((repo) => !recentRepoIds.has(repo.full_name))
        .map((repo) => repo.full_name)
    );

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
    const recentRepos = recentReposRaw
      .map((repo) => repoDetailsMap.get(repo.full_name))
      .filter(Boolean) as RepositoryDetailData[];

    const popularRepos = popularReposRaw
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

        // Fetch punch card (最重要的活跃度数据)
        await this.smartDelay(200);
        const punchCardResponse = await this.fetchWithAuth(
          `https://api.github.com/repos/${repo.full_name}/stats/punch_card`
        );
        if (punchCardResponse.ok) {
          timeStats.punchCard = await punchCardResponse.json();
        }

        // Fetch commit activity (优化：减少延迟以提升性能)
        await this.smartDelay(200);
        const commitActivityResponse = await this.fetchWithAuth(
          `https://api.github.com/repos/${repo.full_name}/stats/commit_activity`
        );
        if (commitActivityResponse.ok) {
          timeStats.commitActivity = await commitActivityResponse.json();
        }

        // Fetch contributors (优化：减少延迟以提升性能)
        await this.smartDelay(200);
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
