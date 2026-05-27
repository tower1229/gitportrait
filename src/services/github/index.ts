/**
 * GitHub Services Module
 * Unified exports for GitHub-related functionality
 */

// Token Management
export {
  GitHubTokenManager,
  getTokenManager,
  initializeTokenManager,
  createTokenManager,
  type TokenInfo,
  type RateLimitInfo,
} from "./token-manager";

// Score Calculation
export {
  calculateMultiDimensionScores,
  calculateCommitScore,
  calculateCollaborationScore,
  calculateInfluenceScore,
  calculateExplorationScore,
  getOptimizedContributionGrade,
  getBestDimension,
  type DimensionScores,
  type MultiDimensionScore,
} from "./score";

// GitHub API Fetching
export {
  GitHubService,
  createGitHubService,
  type GitHubUserData,
  type GitHubContributionsData,
  type LanguageStatsSummary,
  type LanguageStatEntry,
  type GitHubRepoResponse,
} from "./fetch";

// Extended Data Fetching (V5 - Hono DI pattern)
export {
  ExtendedFetchService,
  createExtendedFetchService,
} from "./extended-fetch";

// Extended Data Service (V5 - Hono DI pattern)
export {
  GitHubExtendedService,
  createGitHubExtendedService,
  TimeStatsFetchError,
} from "./extended-service";
