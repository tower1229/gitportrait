import type { AnyKVNamespace } from "../cloudflare/kv-service";
import {
  UserGitHubRateLimiter,
  createUserGitHubRateLimiter,
  type GitHubRateLimitClass,
} from "./user-github-rate-limiter";

export interface GitHubApiClientOptions {
  resolveToken: () => Promise<string | null>;
  userId?: string;
  kv?: AnyKVNamespace;
  rateLimiter?: UserGitHubRateLimiter;
}

export class GitHubRateLimitExceededError extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super(`GitHub rate limit exceeded, retry after ${retryAfterMs}ms`);
    this.name = "GitHubRateLimitExceededError";
    this.retryAfterMs = retryAfterMs;
  }
}

export function isGitHubRateLimitError(
  error: unknown
): error is GitHubRateLimitExceededError {
  return error instanceof GitHubRateLimitExceededError;
}

export function formatGitHubRateLimitError(error: unknown): string {
  if (error instanceof GitHubRateLimitExceededError) {
    const seconds = Math.ceil(error.retryAfterMs / 1000);
    return `GitHub rate limit exceeded. Retry after ${seconds}s`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}

export class GitHubApiClient {
  private rateLimiter: UserGitHubRateLimiter;

  constructor(private options: GitHubApiClientOptions) {
    this.rateLimiter =
      options.rateLimiter ?? createUserGitHubRateLimiter(options.kv);
  }

  private classifyUrl(url: string): GitHubRateLimitClass {
    if (url.includes("/search/")) {
      return "search";
    }
    return "core";
  }

  private async consumeRateLimit(url: string): Promise<void> {
    if (!this.options.userId) {
      return;
    }

    const endpointClass = this.classifyUrl(url);
    const result = await this.rateLimiter.consume(
      this.options.userId,
      endpointClass
    );

    if (!result.allowed) {
      throw new GitHubRateLimitExceededError(result.retryAfterMs ?? 60_000);
    }
  }

  async fetchWithAuth(
    url: string,
    options: RequestInit = {}
  ): Promise<Response> {
    await this.consumeRateLimit(url);

    const token = await this.options.resolveToken();
    if (!token) {
      throw new Error("No available GitHub OAuth token for user");
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "User-Agent": "gitportrait-app",
      ...options.headers,
    };

    return fetch(url, { ...options, headers });
  }

  async fetchGraphQL(
    query: string,
    variables: Record<string, unknown> = {}
  ): Promise<unknown> {
    await this.consumeRateLimit("https://api.github.com/graphql");

    const token = await this.options.resolveToken();
    if (!token) {
      throw new Error("No available GitHub OAuth token for GraphQL");
    }

    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "gitportrait-app/1.0.0",
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      throw new Error(`GraphQL API responded with status ${response.status}`);
    }

    const data = (await response.json()) as {
      data?: unknown;
      errors?: unknown[];
    };

    if (data.errors) {
      throw new Error(`GraphQL errors: ${JSON.stringify(data.errors)}`);
    }

    return data.data;
  }
}

export function createPatGitHubApiClient(
  githubTokens: string,
  kv?: AnyKVNamespace
): GitHubApiClient {
  const tokens = githubTokens
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  let index = 0;

  return new GitHubApiClient({
    kv,
    resolveToken: async () => {
      if (tokens.length === 0) {
        return null;
      }
      const token = tokens[index % tokens.length];
      index += 1;
      return token;
    },
  });
}

export function createUserGitHubApiClient(
  accessToken: string,
  userId: string,
  kv?: AnyKVNamespace
): GitHubApiClient {
  return new GitHubApiClient({
    userId,
    kv,
    resolveToken: async () => accessToken,
  });
}
