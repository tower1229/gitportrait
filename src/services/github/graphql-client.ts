import { logWarn } from "@/api/utils/logger";
import type { KVNamespaceLike } from "@/shared/types/bindings";

const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";
const PRIMARY_TIMEOUT_MS = 10_000;

export class ProfileNotFoundError extends Error {
  readonly code = "USER_NOT_FOUND";
  constructor(username: string) {
    super(`未找到 GitHub 用户 @${username}`);
    this.name = "ProfileNotFoundError";
  }
}

export class GitHubUpstreamError extends Error {
  readonly code: string;
  readonly statusCode: number;
  constructor(message: string, statusCode = 502, code = "GITHUB_UPSTREAM_ERROR") {
    super(message);
    this.name = "GitHubUpstreamError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function tokenFingerprint(token: string): string {
  // Non-sensitive short fingerprint for KV cooldown keys
  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

async function isTokenInCooldown(
  kv: KVNamespaceLike | undefined,
  token: string
): Promise<boolean> {
  if (!kv) return false;
  try {
    const val = await kv.get(`gh_pat_cooldown:${tokenFingerprint(token)}`);
    return val !== null;
  } catch {
    logWarn("github.token_cooldown.read_failed");
    return false;
  }
}

async function markTokenCooldown(
  kv: KVNamespaceLike | undefined,
  token: string,
  ttlSeconds: number
): Promise<void> {
  if (!kv) return;
  try {
    const clamped = Math.max(60, Math.min(ttlSeconds, 3600));
    await kv.put(`gh_pat_cooldown:${tokenFingerprint(token)}`, "1", {
      expirationTtl: clamped,
    });
  } catch {
    logWarn("github.token_cooldown.write_failed");
  }
}

interface GraphQLResult<T> {
  data: T;
  rateRemaining: number | null;
  rateResetAt: number | null;
}

export async function executeGraphQLWithToken<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
  timeoutMs: number,
  budget?: AbortSignal,
): Promise<GraphQLResult<T>> {
  let response: Response;
  try {
    response = await fetch(GITHUB_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "gitportrait-v4/1.0",
      },
      body: JSON.stringify({ query, variables }),
      signal: budget ? AbortSignal.any([budget, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    throw new GitHubUpstreamError(
      isTimeout
        ? `GitHub GraphQL timed out after ${timeoutMs}ms`
        : `GitHub network error: ${err instanceof Error ? err.message : String(err)}`,
      isTimeout ? 504 : 502,
      isTimeout ? "GITHUB_TIMEOUT" : "GITHUB_NETWORK_ERROR"
    );
  }

  const remainingHeader = response.headers.get("x-ratelimit-remaining");
  const resetHeader = response.headers.get("x-ratelimit-reset");
  const rateRemaining =
    remainingHeader !== null ? Number.parseInt(remainingHeader, 10) : null;
  const rateResetAt =
    resetHeader !== null ? Number.parseInt(resetHeader, 10) * 1000 : null;

  if (!response.ok) {
    const body = (await response.text()).slice(0, 200);
    throw new GitHubUpstreamError(
      `GitHub GraphQL HTTP ${response.status}: ${body}`,
      response.status,
      response.status === 401
        ? "GITHUB_TOKEN_INVALID"
        : response.status === 403 || response.status === 429
          ? "GITHUB_RATE_LIMITED"
          : "GITHUB_HTTP_ERROR"
    );
  }

  const json = (await response.json()) as {
    data?: T;
    errors?: Array<{ type?: string; message?: string }>;
  };

  if (json.errors && json.errors.length > 0) {
    const notFound = json.errors.find((e) => e.type === "NOT_FOUND");
    if (notFound) {
      throw new ProfileNotFoundError(String(variables.login || ""));
    }
    const rateLimited = json.errors.find(
      (e) =>
        e.type === "RATE_LIMITED" ||
        (e.message || "").toLowerCase().includes("rate limit")
    );
    if (rateLimited) {
      throw new GitHubUpstreamError(
        rateLimited.message || "GitHub GraphQL rate limited",
        429,
        "GITHUB_RATE_LIMITED"
      );
    }
    throw new GitHubUpstreamError(
      `GitHub GraphQL error: ${json.errors[0].message || "Unknown"}`,
      502,
      "GITHUB_GRAPHQL_ERROR"
    );
  }

  if (!json.data) {
    throw new GitHubUpstreamError("Empty GraphQL response", 502);
  }

  return { data: json.data, rateRemaining, rateResetAt };
}

export interface GitHubCredentials {
  githubTokens?: string;
  userOAuthToken?: string | null;
  includePrivate?: boolean;
  kv?: KVNamespaceLike;
}

async function resolveCandidateTokens(
  params: GitHubCredentials
): Promise<Array<{ token: string; isUserOAuth: boolean }>> {
  const candidates: Array<{ token: string; isUserOAuth: boolean }> = [];
  if (params.includePrivate && params.userOAuthToken) {
    candidates.push({ token: params.userOAuthToken, isUserOAuth: true });
  }

  const rawPats = (params.githubTokens || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  // Shuffle PAT order slightly to balance load across healthy tokens
  const startOffset =
    rawPats.length > 1 ? Math.floor(Math.random() * rawPats.length) : 0;
  const rotatedPats = [
    ...rawPats.slice(startOffset),
    ...rawPats.slice(0, startOffset),
  ];

  const cooledDown: string[] = [];
  for (const pat of rotatedPats) {
    if (await isTokenInCooldown(params.kv, pat)) {
      cooledDown.push(pat);
    } else {
      candidates.push({ token: pat, isUserOAuth: false });
    }
  }
  // Keep cooled-down PATs at the very end as last-resort fallback
  for (const pat of cooledDown) {
    candidates.push({ token: pat, isUserOAuth: false });
  }

  return candidates;
}

export async function queryGitHub<T extends { user: unknown }>(
  params: GitHubCredentials,
  query: string,
  variables: { login: string } & Record<string, unknown>,
  budget?: AbortSignal,
) {
  const candidates = await resolveCandidateTokens(params);
  let lastError: Error | undefined;

  for (const candidate of candidates) {
    try {
      const res = await executeGraphQLWithToken<T>(
        candidate.token, query, variables, PRIMARY_TIMEOUT_MS, budget,
      );

      if (!res.data.user) {
        throw new ProfileNotFoundError(variables.login);
      }

      // Proactively cool down PAT if remaining quota is nearly exhausted
      if (
        !candidate.isUserOAuth &&
        res.rateRemaining !== null &&
        res.rateRemaining < 50
      ) {
        const ttl = res.rateResetAt
          ? Math.ceil((res.rateResetAt - Date.now()) / 1000)
          : 600;
        await markTokenCooldown(params.kv, candidate.token, ttl);
      }
      return { data: res.data, ...candidate };
    } catch (err) {
      if (budget?.aborted) throw new GitHubUpstreamError("GitHub timeout", 504, "GITHUB_TIMEOUT");
      if (err instanceof ProfileNotFoundError) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
      if (
        !candidate.isUserOAuth &&
        err instanceof GitHubUpstreamError &&
        (err.statusCode === 401 || err.statusCode === 403 || err.statusCode === 429)
      ) {
        const cooldownSec = err.statusCode === 401 ? 3600 : 600;
        await markTokenCooldown(params.kv, candidate.token, cooldownSec);
      }
    }
  }

  throw lastError ?? new GitHubUpstreamError(
    "Server GitHub token pool is not configured",
    503,
    "GITHUB_TOKEN_UNCONFIGURED",
  );
}
