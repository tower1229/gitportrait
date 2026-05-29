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
  RawTimeStatsData,
  CommitActivityWeek,
  CommitSyncState,
  CommitSyncHistoryEntry,
  IncrementalUpdateResult,
  TimeStatsStatsEndpoint,
} from "../../shared/types";
import { normalizeTimeStatsData } from "../../shared/types";
import type { TimeStatsEndpointFetchResult } from "./time-stats-job-utils";
import {
  buildActivityStepResult,
  mergeActivityPhaseIntoRepoData,
  mergeStatsPhaseIntoRepoData,
} from "./time-stats-job-utils";
import {
  API_CACHE_CONFIG,
  EXTENDED_FETCH_CONFIG,
  SMART_FILTER_CONFIG,
  TIME_STATS_ACTIVITY_COMMITS_CONFIG,
  TIME_STATS_ORCHESTRATOR_CONFIG,
} from "@/shared/constants/github-extended-cache";
import type { GitHubApiClient } from "./github-api-client";
import { createPatGitHubApiClient } from "./github-api-client";
import type { AnyKVNamespace } from "../cloudflare/kv-service";
import { categorizeRepositoriesForExtendedFetch } from "./smart-repository-filtering";

export type ParticipationFetchResult =
  | {
      outcome: "ready";
      participation: { owner: number[]; all: number[] };
    }
  | { outcome: "pending"; httpStatus: 202 }
  | { outcome: "unavailable"; httpStatus: number; message: string }
  | { outcome: "invalid"; message: string };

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
  private apiClient: GitHubApiClient;
  private repositoryTracker = new RepositoryProcessingTracker();

  constructor(apiClient: GitHubApiClient) {
    this.apiClient = apiClient;
  }

  getApiClient(): GitHubApiClient {
    return this.apiClient;
  }

  /**
   * Make authenticated GitHub API request
   */
  async fetchWithAuth(
    url: string,
    options: RequestInit = {}
  ): Promise<Response> {
    return this.apiClient.fetchWithAuth(url, options);
  }

  /**
   * Smart delay between requests
   */
  private async smartDelay(ms: number = 1000): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Fetch GitHub stats endpoint with retry for 202 Accepted responses.
   */
  private async fetchStatsWithRetry(
    url: string,
    options: { maxAttempts?: number; retryDelayMs?: number } = {}
  ): Promise<Response> {
    const maxAttempts = options.maxAttempts ?? 3;
    const retryDelayMs = options.retryDelayMs ?? 5000;

    let lastResponse: Response | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await this.smartDelay(attempt === 1 ? 200 : retryDelayMs);
      lastResponse = await this.fetchWithAuth(url);

      if (lastResponse.status !== 202 || attempt === maxAttempts) {
        return lastResponse;
      }
    }

    return lastResponse!;
  }

  /**
   * Fetch extended GitHub data for a user
   */
  async fetchExtendedGitHubData(
    username: string,
    repos: any[],
    providedCommits?: CommitDetailData[],
    options: { includePrivateRepos?: boolean } = {}
  ): Promise<GitHubExtendedData> {
    console.log(
      `🔧 [ExtendedFetch] Starting extended data fetch for ${username}, ${repos.length} repos`
    );
    const startTime = Date.now();

    // Reset tracker for new session
    this.repositoryTracker.reset();

    const extendedData: GitHubExtendedData = {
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
        await this.fetchAndCategorizeRepositories(username, repos, options);

      extendedData.recentRepositories = recentRepos;
      extendedData.popularRepositories = popularRepos;

      // 2. Fetch commits via search API (skip if provided)
      if (providedCommits !== undefined) {
        console.log(
          `💾 [ExtendedFetch] Using provided commits (${providedCommits.length} commits)`
        );
        extendedData.commits = providedCommits;
      } else {
        console.log(`💾 [ExtendedFetch] Fetching commits via search API`);
        extendedData.commits = await this.fetchCommitsBySearch(username);
      }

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

      // 5. Fetch time stats - REMOVED: Now fetched separately via manual trigger
      // Time stats are now optional and fetched separately to avoid timeout issues
      extendedData.timeStats = [];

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
   * Ensure recently pushed private repos are represented in recent selection
   * so time stats targets can include private activity after re-auth.
   */
  private mergePrivateReposIntoRecentSelection<T extends { full_name?: string; private?: boolean; pushed_at?: string | null }>(
    recentReposRaw: T[],
    allRepos: T[],
    maxRecent: number
  ): T[] {
    const selected = new Map<string, T>();
    for (const repo of recentReposRaw) {
      if (repo.full_name) {
        selected.set(repo.full_name, repo);
      }
    }

    const privateCandidates = allRepos
      .filter((repo) => repo.private && repo.full_name && !selected.has(repo.full_name))
      .sort((a, b) => {
        const timeA = a.pushed_at ? new Date(a.pushed_at).getTime() : 0;
        const timeB = b.pushed_at ? new Date(b.pushed_at).getTime() : 0;
        return timeB - timeA;
      });

    for (const repo of privateCandidates) {
      if (!repo.full_name || selected.has(repo.full_name)) {
        continue;
      }

      if (selected.size < maxRecent) {
        selected.set(repo.full_name, repo);
        continue;
      }

      const evictable = Array.from(selected.entries()).find(([, candidate]) => !candidate.private);
      if (!evictable) {
        break;
      }

      selected.delete(evictable[0]);
      selected.set(repo.full_name, repo);
    }

    return Array.from(selected.values()).slice(0, maxRecent);
  }

  /**
   * Fetch and categorize repositories
   */
  private async fetchAndCategorizeRepositories(
    username: string,
    repos: any[],
    options: { includePrivateRepos?: boolean } = {}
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

    const { recentReposRaw, popularReposRaw } =
      categorizeRepositoriesForExtendedFetch(filteredRepos, username, {
        enabled: SMART_FILTER_CONFIG.enabled,
        maxRecent: DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES,
        maxPopular: DATA_FETCH_CONSTANTS.MAX_POPULAR_REPOSITORIES,
      });

    const mergedRecentReposRaw = options.includePrivateRepos
      ? this.mergePrivateReposIntoRecentSelection(
          recentReposRaw,
          filteredRepos,
          DATA_FETCH_CONSTANTS.MAX_RECENT_REPOSITORIES
        )
      : recentReposRaw;

    const recentRepoIds = new Set(
      mergedRecentReposRaw.map((repo) => repo.full_name)
    );
    const popularRepoIds = new Set(
      popularReposRaw.map((repo) => repo.full_name)
    );
    const uniqueRepoIds = new Set<string>();
    recentRepoIds.forEach((id) => uniqueRepoIds.add(id));
    popularRepoIds.forEach((id) => uniqueRepoIds.add(id));

    // 从原始过滤列表中获取唯一仓库对象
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
    const recentRepos = mergedRecentReposRaw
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

  // ==================== Incremental Commit Sync ====================

  /**
   * Check if full sync should be performed
   * @param syncState Current sync state (null means first sync)
   * @returns true if full sync should be performed, false for incremental
   */
  private shouldPerformFullSync(syncState: CommitSyncState | null): boolean {
    // No sync state means first sync
    if (!syncState) {
      return true;
    }

    // Check if sync state is valid
    if (!syncState.lastSyncedSha || !syncState.lastSyncedAt) {
      console.warn("⚠️ Invalid sync state, performing full sync", syncState);
      return true;
    }

    // Check if more than 30 days since last sync
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    if (syncState.lastSyncedAt < thirtyDaysAgo) {
      console.log(
        `🔄 Last sync was ${Math.floor(
          (Date.now() - syncState.lastSyncedAt) / (24 * 60 * 60 * 1000)
        )} days ago, performing full sync`
      );
      return true;
    }

    return false;
  }

  /**
   * Fetch new commits incrementally until hitting lastSyncedSha
   * @param username GitHub username
   * @param lastSyncedSha SHA of the last synced commit
   * @returns New commits and whether lastSyncedSha was hit
   */
  private async fetchNewCommits(
    username: string,
    lastSyncedSha: string
  ): Promise<{ newCommits: CommitDetailData[]; hitLastSynced: boolean }> {
    const newCommits: CommitDetailData[] = [];
    const perPage = 100;
    const maxIncrementalCommits = 300; // Limit incremental fetch to 300 commits
    let hitLastSynced = false;

    for (
      let page = 1;
      page <= 10 && newCommits.length < maxIncrementalCommits;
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
          // If we hit the lastSyncedSha, stop fetching
          if (item.sha === lastSyncedSha) {
            hitLastSynced = true;
            console.log(
              `✅ Hit lastSyncedSha ${lastSyncedSha} at page ${page}, found ${newCommits.length} new commits`
            );
            break;
          }

          newCommits.push({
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

        // If we hit lastSyncedSha, stop fetching more pages
        if (hitLastSynced) {
          break;
        }

        // If we've fetched maxIncrementalCommits, stop (will trigger full sync)
        if (newCommits.length >= maxIncrementalCommits) {
          console.warn(
            `⚠️ Fetched ${newCommits.length} new commits (limit: ${maxIncrementalCommits}), will trigger full sync`
          );
          break;
        }

        // If this page has fewer items than perPage, we've reached the end
        if (searchData.items.length < perPage) {
          break;
        }
      } catch (error) {
        console.error(`❌ Error fetching commits page ${page}:`, error);
        break;
      }
    }

    return { newCommits, hitLastSynced };
  }

  /**
   * Merge existing and new commits, deduplicate by SHA, sort by date, and keep latest 200
   * @param existingCommits Existing commits from database
   * @param newCommits New commits from API
   * @returns Merged and deduplicated commits (max 200)
   */
  private mergeCommits(
    existingCommits: CommitDetailData[],
    newCommits: CommitDetailData[]
  ): CommitDetailData[] {
    // Use Map for O(1) lookup and deduplication by SHA
    const commitsMap = new Map<string, CommitDetailData>();

    // Add existing commits first
    for (const commit of existingCommits) {
      commitsMap.set(commit.sha, commit);
    }

    // Add new commits (will overwrite existing if SHA matches, keeping new data)
    for (const commit of newCommits) {
      commitsMap.set(commit.sha, commit);
    }

    // Convert to array and sort by author.date (descending)
    const mergedCommits = Array.from(commitsMap.values()).sort((a, b) => {
      const dateA = new Date(a.author.date).getTime();
      const dateB = new Date(b.author.date).getTime();
      return dateB - dateA; // Descending order (newest first)
    });

    // Keep only the latest MAX_COMMITS_TOTAL commits
    return mergedCommits.slice(0, DATA_FETCH_CONSTANTS.MAX_COMMITS_TOTAL);
  }

  /**
   * Update sync history, keeping only the last 5 entries
   * @param syncHistory Current sync history
   * @param newEntry New sync history entry
   * @returns Updated sync history (max 5 entries)
   */
  private updateSyncHistory(
    syncHistory: CommitSyncHistoryEntry[],
    newEntry: CommitSyncHistoryEntry
  ): CommitSyncHistoryEntry[] {
    const updated = [...syncHistory, newEntry];
    // Keep only the last 5 entries
    return updated.slice(-5);
  }

  /**
   * Fetch commits incrementally or perform full sync
   * @param username GitHub username
   * @param syncState Current sync state (null means first sync)
   * @param existingCommits Existing commits from database (for merging)
   * @returns Commits, new sync state, and update result
   */
  async fetchCommitsIncremental(
    username: string,
    syncState: CommitSyncState | null,
    existingCommits: CommitDetailData[] = []
  ): Promise<{
    commits: CommitDetailData[];
    newSyncState: CommitSyncState;
    updateResult: IncrementalUpdateResult;
  }> {
    const startTime = Date.now();

    try {
      // Check if full sync should be performed
      const shouldFullSync = this.shouldPerformFullSync(syncState);

      if (shouldFullSync) {
        // Perform full sync
        console.log(
          `🔄 [IncrementalSync] Performing full sync for ${username}`
        );
        const commits = await this.fetchCommitsBySearch(username);

        const newSyncState: CommitSyncState = {
          lastSyncedSha: commits.length > 0 ? commits[0].sha : "",
          lastSyncedAt: Date.now(),
          totalCount: commits.length,
          syncHistory: this.updateSyncHistory(syncState?.syncHistory || [], {
            syncedAt: Date.now(),
            newCommits: commits.length,
            mode: "full",
          }),
        };

        const processingTime = Date.now() - startTime;

        return {
          commits,
          newSyncState,
          updateResult: {
            success: true,
            mode: "full",
            newCommitsCount: commits.length,
            totalCommitsCount: commits.length,
            processingTime,
          },
        };
      }

      // Perform incremental sync
      // Note: syncState should not be null here because shouldFullSync checks for it,
      // but TypeScript needs explicit verification
      if (!syncState) {
        return this.fetchCommitsIncremental(username, null, existingCommits);
      }

      console.log(
        `🔄 [IncrementalSync] Performing incremental sync for ${username}, lastSyncedSha: ${syncState.lastSyncedSha}`
      );

      const { newCommits, hitLastSynced } = await this.fetchNewCommits(
        username,
        syncState.lastSyncedSha
      );

      // If we didn't hit lastSyncedSha and fetched too many commits, trigger full sync
      if (!hitLastSynced && newCommits.length >= 300) {
        console.warn(
          `⚠️ [IncrementalSync] Fetched ${newCommits.length} commits without hitting lastSyncedSha, triggering full sync`
        );
        return this.fetchCommitsIncremental(username, null, existingCommits);
      }

      // If we didn't hit lastSyncedSha (and didn't fetch too many), it might be a force push
      // In this case, we should still merge what we have, but log a warning
      if (!hitLastSynced) {
        console.warn(
          `⚠️ [IncrementalSync] Did not hit lastSyncedSha ${syncState.lastSyncedSha}, possible force push. Merging ${newCommits.length} new commits.`
        );
      }

      // Merge existing and new commits
      const mergedCommits = this.mergeCommits(existingCommits, newCommits);

      const newSyncState: CommitSyncState = {
        lastSyncedSha:
          mergedCommits.length > 0
            ? mergedCommits[0].sha
            : syncState.lastSyncedSha,
        lastSyncedAt: Date.now(),
        totalCount: mergedCommits.length,
        syncHistory: this.updateSyncHistory(syncState.syncHistory, {
          syncedAt: Date.now(),
          newCommits: newCommits.length,
          mode: "incremental",
          ...(hitLastSynced ? {} : { error: "lastSyncedSha not found" }),
        }),
      };

      const processingTime = Date.now() - startTime;

      return {
        commits: mergedCommits,
        newSyncState,
        updateResult: {
          success: true,
          mode: "incremental",
          newCommitsCount: newCommits.length,
          totalCommitsCount: mergedCommits.length,
          processingTime,
          hitLastSynced,
        },
      };
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      console.error(
        `❌ [IncrementalSync] Error fetching commits for ${username}:`,
        error
      );

      // Return existing commits and update sync history with error
      const newSyncState: CommitSyncState = {
        lastSyncedSha: syncState?.lastSyncedSha || "",
        lastSyncedAt: syncState?.lastSyncedAt || Date.now(),
        totalCount: existingCommits.length,
        syncHistory: this.updateSyncHistory(syncState?.syncHistory || [], {
          syncedAt: Date.now(),
          newCommits: 0,
          mode: syncState ? "incremental" : "full",
          error: errorMessage,
        }),
      };

      return {
        commits: existingCommits,
        newSyncState,
        updateResult: {
          success: false,
          mode: syncState ? "incremental" : "full",
          newCommitsCount: 0,
          totalCommitsCount: existingCommits.length,
          processingTime,
          error: errorMessage,
        },
      };
    }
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

    // 处理所有未归档的仓库
    const reposToProcess = repos.filter(
      (repo) => repo && repo.full_name && !repo.archived
    );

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
   * Poll a single GitHub /stats/* endpoint within one orchestrator step.
   */
  async fetchTimeStatsEndpoint(
    fullName: string,
    endpoint: TimeStatsStatsEndpoint | "commit_activity",
    options: { maxPollAttempts?: number; pollDelayMs?: number } = {}
  ): Promise<TimeStatsEndpointFetchResult> {
    if (endpoint === "commit_activity") {
      throw new Error(
        "commit_activity stats endpoint is removed; use fetchRepoActivityCommits"
      );
    }

    const maxPollAttempts =
      options.maxPollAttempts ??
      TIME_STATS_ORCHESTRATOR_CONFIG.STEP_POLL_ATTEMPTS;
    const pollDelayMs =
      options.pollDelayMs ?? TIME_STATS_ORCHESTRATOR_CONFIG.STEP_POLL_DELAY_MS;
    const url = this.getStatsEndpointUrl(fullName, endpoint);

    try {
      const response = await this.fetchStatsWithRetry(url, {
        maxAttempts: maxPollAttempts,
        retryDelayMs: pollDelayMs,
      });

      if (response.status === 202) {
        return {
          endpoint,
          payload: {},
          outcome: "pending",
          httpStatus: 202,
        };
      }

      if (response.status === 422) {
        return {
          endpoint,
          payload: {},
          outcome: "error",
          httpStatus: 422,
          errorMessage: `Repository exceeds 10,000 commits (${endpoint})`,
        };
      }

      if (!response.ok) {
        return {
          endpoint,
          payload: {},
          outcome: "error",
          httpStatus: response.status,
          errorMessage: `HTTP ${response.status} for ${endpoint}`,
        };
      }

      const payload = await this.parseStatsEndpointPayload(endpoint, response);
      return {
        endpoint,
        payload,
        outcome: "ready",
        httpStatus: response.status,
      };
    } catch (error) {
      return {
        endpoint,
        payload: {},
        outcome: "error",
        errorMessage:
          error instanceof Error ? error.message : "Unknown fetch error",
      };
    }
  }

  private getStatsEndpointUrl(
    fullName: string,
    endpoint: TimeStatsStatsEndpoint
  ): string {
    const base = `https://api.github.com/repos/${fullName}/stats`;
    switch (endpoint) {
      case "punch_card":
        return `${base}/punch_card`;
      case "code_frequency":
        return `${base}/code_frequency`;
    }
  }

  private async parseStatsEndpointPayload(
    endpoint: TimeStatsStatsEndpoint,
    response: Response
  ): Promise<
    Partial<
      Pick<
        RawTimeStatsData,
        "punchCard" | "commitActivity" | "codeFrequency" | "contributors"
      >
    >
  > {
    const data = await response.json();

    switch (endpoint) {
      case "punch_card":
        return Array.isArray(data) ? { punchCard: data } : {};
      case "code_frequency":
        return {
          codeFrequency: Array.isArray(data)
            ? (data as Array<[number, number, number]>)
            : [],
        };
    }
  }

  async fetchRepoCommitsPage(
    fullName: string,
    options: {
      author: string;
      since: string;
      until?: string;
      page: number;
      perPage?: number;
    }
  ): Promise<CommitDetailData[]> {
    const perPage =
      options.perPage ?? TIME_STATS_ACTIVITY_COMMITS_CONFIG.PER_PAGE;
    const params = new URLSearchParams({
      author: options.author,
      since: options.since,
      per_page: String(perPage),
      page: String(options.page),
    });
    if (options.until) {
      params.set("until", options.until);
    }

    const url = `https://api.github.com/repos/${fullName}/commits?${params.toString()}`;
    const response = await this.fetchWithAuth(url);

    if (!response.ok) {
      throw new Error(
        `Failed to list commits for ${fullName} page ${options.page}: HTTP ${response.status}`
      );
    }

    const items = (await response.json()) as Array<{
      sha: string;
      commit: {
        message: string;
        author: { name: string; email: string; date: string };
        committer: { name: string; email: string; date: string };
      };
    }>;

    return items.map((item) => ({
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
      repository: fullName,
    }));
  }

  async fetchRepoActivityCommits(
    fullName: string,
    username: string,
    options: {
      startPage?: number;
      maxPages?: number;
    } = {}
  ): Promise<{
    commits: CommitDetailData[];
    truncated: boolean;
    pagesFetched: number;
    hasMorePages: boolean;
  }> {
    const startPage = options.startPage ?? 1;
    const maxPages =
      options.maxPages ??
      TIME_STATS_ACTIVITY_COMMITS_CONFIG.MAX_PAGES_PER_STEP;
    const maxPagesPerRepo = TIME_STATS_ACTIVITY_COMMITS_CONFIG.MAX_PAGES_PER_REPO;
    const sinceDate = new Date(
      Date.now() -
        TIME_STATS_ACTIVITY_COMMITS_CONFIG.SINCE_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();

    const commits: CommitDetailData[] = [];
    let pagesFetched = 0;
    let truncated = false;
    let hasMorePages = false;

    for (
      let page = startPage;
      page < startPage + maxPages && page <= maxPagesPerRepo;
      page++
    ) {
      if (pagesFetched > 0) {
        await this.smartDelay(TIME_STATS_ACTIVITY_COMMITS_CONFIG.REQUEST_DELAY_MS);
      }

      const pageCommits = await this.fetchRepoCommitsPage(fullName, {
        author: username,
        since: sinceDate,
        page,
      });

      pagesFetched += 1;
      commits.push(...pageCommits);

      if (pageCommits.length < TIME_STATS_ACTIVITY_COMMITS_CONFIG.PER_PAGE) {
        hasMorePages = false;
        break;
      }

      if (page >= maxPagesPerRepo) {
        truncated = true;
        hasMorePages = false;
        break;
      }

      if (page === startPage + maxPages - 1) {
        hasMorePages = true;
      }
    }

    return { commits, truncated, pagesFetched, hasMorePages };
  }

  async fetchParticipation(
    fullName: string
  ): Promise<ParticipationFetchResult> {
    const url = `https://api.github.com/repos/${fullName}/stats/participation`;
    const response = await this.fetchStatsWithRetry(url, {
      maxAttempts: TIME_STATS_ORCHESTRATOR_CONFIG.STEP_POLL_ATTEMPTS,
      retryDelayMs: TIME_STATS_ORCHESTRATOR_CONFIG.STEP_POLL_DELAY_MS,
    });

    if (response.status === 202) {
      return { outcome: "pending", httpStatus: 202 };
    }

    if (response.status === 422) {
      return {
        outcome: "unavailable",
        httpStatus: 422,
        message: `Participation stats unavailable for ${fullName} (HTTP 422)`,
      };
    }

    if (!response.ok) {
      return {
        outcome: "unavailable",
        httpStatus: response.status,
        message: `Failed to fetch participation for ${fullName}: HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      all?: number[];
      owner?: number[];
    };

    if (!Array.isArray(data.owner) || !Array.isArray(data.all)) {
      return {
        outcome: "invalid",
        message: `Participation response missing owner/all arrays for ${fullName}`,
      };
    }

    if (!data.owner.some((count) => count > 0)) {
      return {
        outcome: "invalid",
        message: `Participation owner series has no commits for ${fullName}`,
      };
    }

    return {
      outcome: "ready",
      participation: { owner: data.owner, all: data.all },
    };
  }

  /**
   * @deprecated Production uses TimeStatsFetchOrchestrator. Stats-only legacy path.
   */
  async fetchTimeStatsForRepo(
    fullName: string,
    username?: string
  ): Promise<TimeStatsData> {
    try {
      let merged: TimeStatsData | undefined;
      const pendingStats: TimeStatsStatsEndpoint[] = [];

      for (const endpoint of ["punch_card", "code_frequency"] as const) {
        const result = await this.fetchTimeStatsEndpoint(fullName, endpoint, {
          maxPollAttempts:
            endpoint === "code_frequency"
              ? TIME_STATS_ORCHESTRATOR_CONFIG.STEP_POLL_ATTEMPTS
              : TIME_STATS_ORCHESTRATOR_CONFIG.PUNCH_CARD_MAX_POLL_ATTEMPTS,
          pollDelayMs:
            endpoint === "code_frequency"
              ? TIME_STATS_ORCHESTRATOR_CONFIG.STEP_POLL_DELAY_MS
              : TIME_STATS_ORCHESTRATOR_CONFIG.PUNCH_CARD_POLL_DELAY_MS,
        });

        if (result.outcome === "pending") {
          pendingStats.push(result.endpoint);
        }

        merged = mergeStatsPhaseIntoRepoData(merged, fullName, result);
      }

      if (username) {
        const activity = await this.fetchRepoActivityCommits(fullName, username, {
          maxPages: TIME_STATS_ACTIVITY_COMMITS_CONFIG.MAX_PAGES_PER_REPO,
        });
        const step = buildActivityStepResult(activity.commits, {
          hasMorePages: activity.hasMorePages,
          truncated: activity.truncated,
        });
        merged = mergeActivityPhaseIntoRepoData(merged, fullName, step);
      }

      const fetchStatus = merged?.fetchStatus ?? "failed";
      const fetchError =
        fetchStatus === "partial" && pendingStats.length > 0
          ? `GitHub stats still computing (202): ${pendingStats.join(", ")}`
          : merged?.fetchError;

      return {
        ...(merged ?? {
          repository: fullName,
          punchCard: [],
          commitActivity: [],
          codeFrequency: [],
          contributors: [],
        }),
        fetchStatus,
        fetchError,
        fetchedAt: Date.now(),
      };
    } catch (error) {
      console.error(`❌ Error fetching time stats for ${fullName}:`, error);
      return {
        repository: fullName,
        punchCard: [],
        commitActivity: [],
        codeFrequency: [],
        contributors: [],
        fetchStatus: "failed",
        fetchError:
          error instanceof Error ? error.message : "Unknown fetch error",
        fetchedAt: Date.now(),
      };
    }
  }

  /**
   * Fetch time statistics
   */
  async fetchTimeStats(
    username: string,
    repos: Array<{ full_name: string; pushed_at?: number | string; archived?: boolean }>
  ): Promise<TimeStatsData[]> {
    const timeStatsData: TimeStatsData[] = [];
    const maxRepos = DATA_FETCH_CONSTANTS.MAX_TIME_STATS_REPOS;

    const targetRepos = repos
      .filter((repo) => repo && repo.full_name && !repo.archived)
      .slice(0, maxRepos);

    for (const repo of targetRepos) {
      timeStatsData.push(await this.fetchTimeStatsForRepo(repo.full_name));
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
export function createExtendedFetchServiceFromClient(
  apiClient: GitHubApiClient
): ExtendedFetchService {
  return new ExtendedFetchService(apiClient);
}

/** @deprecated PAT pool — tests only */
export function createExtendedFetchServiceFromPat(
  githubTokens: string,
  kv?: AnyKVNamespace
): ExtendedFetchService {
  return new ExtendedFetchService(createPatGitHubApiClient(githubTokens, kv));
}

export function createExtendedFetchService(
  githubTokens: string,
  kv?: AnyKVNamespace
): ExtendedFetchService {
  return createExtendedFetchServiceFromPat(githubTokens, kv);
}
