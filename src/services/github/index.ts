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
  createGitHubServiceFromClient,
  createGitHubServiceFromPat,
  type GitHubUserData,
  type GitHubContributionsData,
  type LanguageStatsSummary,
  type LanguageStatEntry,
  type GitHubRepoResponse,
} from "./fetch";

export {
  GitHubApiClient,
  createUserGitHubApiClient,
  createPatGitHubApiClient,
  GitHubRateLimitExceededError,
} from "./github-api-client";

export { createGitHubFetchContext, createPatGitHubFetchContext } from "./github-fetch-context";
export { fetchUserRepositories } from "./github-repo-list";
export {
  assertOwnerDataAccess,
  loadPrivateAccessStatus,
  isNeedsReauthError,
  NeedsReauthError,
  NEEDS_REAUTH_ERROR_CODE,
} from "./private-access-gate";
export { sanitizeShareResponse } from "./share-data-sanitizer";
export {
  evaluatePrivateAccess,
  getUserGitHubTokenContext,
  hasRepoScope,
  parseOAuthScopes,
} from "./user-github-token";
export { encryptToken, decryptToken, isEncryptedToken } from "./token-encryption";

// Extended Data Fetching (V5 - Hono DI pattern)
export {
  ExtendedFetchService,
  createExtendedFetchService,
  createExtendedFetchServiceFromClient,
  createExtendedFetchServiceFromPat,
} from "./extended-fetch";

// Extended Data Service (V5 - Hono DI pattern)
export {
  GitHubExtendedService,
  createGitHubExtendedService,
  createGitHubExtendedServiceFromClient,
  createGitHubExtendedServiceFromPat,
  createReadOnlyGitHubExtendedService,
  TimeStatsFetchError,
} from "./extended-service";
