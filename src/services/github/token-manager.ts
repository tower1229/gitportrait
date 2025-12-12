// GitHub Token Manager for Hono architecture
// Handles token pool management, health checks, and automatic failover

export interface TokenInfo {
  token: string;
  isActive: boolean;
  lastUsed: number;
  errorCount: number;
  rateLimitInfo?: RateLimitInfo;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
  used: number;
}

/**
 * GitHub Token Manager
 * Manages token pool, health checks, and automatic failover
 */
export class GitHubTokenManager {
  private tokens: Map<string, TokenInfo> = new Map();
  private readonly MAX_ERROR_COUNT = 3;
  private readonly TOKEN_RECOVERY_TIME = 15 * 60 * 1000; // 15 minutes

  constructor(tokens: string[]) {
    this.initializeTokens(tokens);
  }

  /**
   * Initialize token pool
   */
  private initializeTokens(tokens: string[]): void {
    tokens.forEach((token) => {
      if (token && token.trim()) {
        this.tokens.set(token, {
          token,
          isActive: true,
          lastUsed: 0,
          errorCount: 0,
        });
      }
    });

    if (this.tokens.size === 0) {
      console.warn("[TokenManager] No valid GitHub tokens provided");
    } else {
      console.info(
        `[TokenManager] Initialized ${this.tokens.size} GitHub tokens`
      );
    }
  }

  /**
   * Get best available token
   * Prioritizes tokens with fewer errors and older last-used time
   */
  getBestAvailableToken(): string | null {
    const activeTokens = Array.from(this.tokens.values()).filter(
      (tokenInfo) => tokenInfo.isActive
    );

    const sortedTokens = activeTokens.sort((a, b) => {
      if (a.errorCount !== b.errorCount) {
        return a.errorCount - b.errorCount;
      }
      return a.lastUsed - b.lastUsed;
    });

    if (activeTokens.length === 0) {
      console.error("[TokenManager] No active tokens available");
      return null;
    }

    const selectedToken = sortedTokens[0];
    selectedToken.lastUsed = Date.now();

    return selectedToken.token;
  }

  /**
   * Get all available tokens
   */
  getAllAvailableTokens(): string[] {
    return Array.from(this.tokens.values())
      .filter((tokenInfo) => tokenInfo.isActive)
      .map((tokenInfo) => tokenInfo.token);
  }

  /**
   * Update token rate limit info
   */
  updateTokenRateLimit(token: string, rateLimitInfo: RateLimitInfo): void {
    const tokenInfo = this.tokens.get(token);
    if (!tokenInfo) {
      return;
    }

    tokenInfo.rateLimitInfo = rateLimitInfo;

    // Disable token if rate limit is low
    if (rateLimitInfo.remaining < 50) {
      this.disableToken(
        token,
        `Low rate limit remaining: ${rateLimitInfo.remaining}`
      );

      // Schedule re-enable after rate limit reset
      const resetTime = rateLimitInfo.reset * 1000;
      const now = Date.now();
      const waitTime = Math.max(0, resetTime - now);

      setTimeout(() => {
        this.enableToken(token, "Rate limit reset");
      }, waitTime);
    }
  }

  /**
   * Record token error
   */
  recordTokenError(token: string, error: Error): void {
    const tokenInfo = this.tokens.get(token);
    if (!tokenInfo) {
      return;
    }

    tokenInfo.errorCount++;
    console.warn(
      `[TokenManager] Token error recorded: ${error.message} (count: ${tokenInfo.errorCount})`
    );

    // Disable token if too many errors
    if (tokenInfo.errorCount >= this.MAX_ERROR_COUNT) {
      this.disableToken(token, `Too many errors: ${tokenInfo.errorCount}`);

      // Schedule token recovery
      setTimeout(() => {
        this.recoverToken(token);
      }, this.TOKEN_RECOVERY_TIME);
    }
  }

  /**
   * Record successful API call
   */
  recordTokenSuccess(token: string): void {
    const tokenInfo = this.tokens.get(token);
    if (tokenInfo) {
      if (tokenInfo.errorCount > 0) {
        tokenInfo.errorCount = Math.max(0, tokenInfo.errorCount - 1);
      }
      tokenInfo.lastUsed = Date.now();
    }
  }

  /**
   * Disable token
   */
  private disableToken(token: string, reason: string): void {
    const tokenInfo = this.tokens.get(token);
    if (tokenInfo && tokenInfo.isActive) {
      tokenInfo.isActive = false;
      console.warn(`[TokenManager] Token disabled: ${reason}`);
    }
  }

  /**
   * Enable token
   */
  private enableToken(token: string, reason: string): void {
    const tokenInfo = this.tokens.get(token);
    if (tokenInfo && !tokenInfo.isActive) {
      tokenInfo.isActive = true;
      console.info(`[TokenManager] Token enabled: ${reason}`);
    }
  }

  /**
   * Recover token (reset error count and enable)
   */
  private recoverToken(token: string): void {
    const tokenInfo = this.tokens.get(token);
    if (tokenInfo) {
      tokenInfo.errorCount = 0;
      tokenInfo.isActive = true;
      console.info(`[TokenManager] Token recovered`);
    }
  }

  /**
   * Get token statistics
   */
  getTokenStats() {
    const allTokens = Array.from(this.tokens.values());
    const activeTokens = allTokens.filter((t) => t.isActive);
    const inactiveTokens = allTokens.filter((t) => !t.isActive);

    return {
      total: allTokens.length,
      active: activeTokens.length,
      inactive: inactiveTokens.length,
    };
  }

  /**
   * Reset all tokens
   */
  resetAllTokens(): void {
    this.tokens.forEach((tokenInfo) => {
      tokenInfo.isActive = true;
      tokenInfo.errorCount = 0;
      tokenInfo.rateLimitInfo = undefined;
      tokenInfo.lastUsed = 0;
    });
    console.info("[TokenManager] All tokens have been reset");
  }
}

// Singleton instance
let tokenManager: GitHubTokenManager | null = null;

/**
 * Get token manager instance
 * Creates from GITHUB_TOKENS environment variable
 */
export function getTokenManager(githubTokens?: string): GitHubTokenManager {
  if (!tokenManager) {
    let tokens: string[] = [];

    const tokensString = githubTokens || "";
    if (tokensString) {
      tokens = tokensString
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      console.log(`[TokenManager] Found ${tokens.length} tokens`);
    }

    if (tokens.length === 0) {
      console.error(`[TokenManager] No GitHub tokens found`);
      throw new Error(
        "GITHUB_TOKENS environment variable is required. Please set it with one or more comma-separated GitHub tokens."
      );
    }

    tokenManager = new GitHubTokenManager(tokens);
  }
  return tokenManager;
}

/**
 * Initialize token manager with specific tokens
 */
export function initializeTokenManager(tokens: string[]): GitHubTokenManager {
  if (tokenManager) {
    tokenManager.resetAllTokens();
  }
  tokenManager = new GitHubTokenManager(tokens);
  return tokenManager;
}

/**
 * Create a new token manager (non-singleton)
 * Useful when you need multiple instances
 */
export function createTokenManager(githubTokens: string): GitHubTokenManager {
  const tokens = githubTokens
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error("No valid GitHub tokens provided");
  }

  return new GitHubTokenManager(tokens);
}
