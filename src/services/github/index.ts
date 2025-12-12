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

// NOTE: The following modules use legacy `getDb()` pattern incompatible with Hono + D1
// They need to be refactored to accept db instance as parameter before being re-enabled
//
// Temporarily disabled exports (TODO: refactor for Hono architecture):
// - core-service.ts
// - status-manager.ts
// - storage-manager.ts
// - cache-manager.ts
// - update-manager.ts
// - analysis-manager.ts
// - serialization-utils.ts
