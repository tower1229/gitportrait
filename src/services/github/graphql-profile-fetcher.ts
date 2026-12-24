/**
 * High-Availability 2-Request GitHub GraphQL Profile Fetcher
 *
 * Replaces fragile multi-request REST Search API + 202 stats polling with:
 * - Query #1 (cost 1): Profile + Top 5 READMEs + Top 30 repos w/ exact language bytes + recent + pinned + 365-day calendar
 * - Query #2 (cost 1, degradable): Aliased multi-year career contributions (up to 10 years)
 * - Health-aware PAT rotation with KV cooldown on 401/403/429
 * - Seamless private contribution support when supplied a user OAuth token
 * - Never silently returns zeros on upstream errors
 */

import type { KVNamespaceLike } from "@/shared/types/platform/bindings";
import type { ProfileDataResponse } from "@/shared/types/profile";
import {
  analyzeGraphQLProfile,
  formatPrideMetrics,
  type RawGraphQLPrimaryUser,
  type RawGraphQLYearCollection,
} from "./profile-analyzer";
import { getBestDimension } from "./score";

const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";
const PRIMARY_TIMEOUT_MS = 10_000;
const YEARS_TIMEOUT_MS = 8_000;
const MAX_CAREER_YEARS = 10;
export const PROFILE_CACHE_TTL_SECONDS = 24 * 60 * 60; // 24h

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

export const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

export function normalizeGitHubUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "");
}

export function isValidGitHubUsername(username: string): boolean {
  return GITHUB_USERNAME_REGEX.test(username);
}

const QUERY_PRIMARY = `
query($login: String!) {
  user(login: $login) {
    login
    name
    avatarUrl
    bio
    company
    location
    websiteUrl
    createdAt
    followers { totalCount }
    following { totalCount }
    top5: repositories(
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      first: 5
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      nodes {
        name
        description
        url
        stargazerCount
        forkCount
        createdAt
        pushedAt
        primaryLanguage { name color }
        readmeUpper: object(expression: "HEAD:README.md") { ... on Blob { text } }
        readmeLower: object(expression: "HEAD:readme.md") { ... on Blob { text } }
      }
    }
    repositories(
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      first: 30
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        description
        url
        stargazerCount
        forkCount
        createdAt
        pushedAt
        isArchived
        primaryLanguage { name color }
        languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node { name color }
          }
        }
        repositoryTopics(first: 6) {
          nodes { topic { name } }
        }
      }
    }
    recentRepos: repositories(
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      first: 8
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      nodes {
        name
        description
        url
        stargazerCount
        forkCount
        createdAt
        pushedAt
        primaryLanguage { name color }
        repositoryTopics(first: 4) {
          nodes { topic { name } }
        }
      }
    }
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes {
        ... on Repository {
          name
          description
          url
          stargazerCount
          forkCount
          createdAt
          pushedAt
          primaryLanguage { name color }
          repositoryTopics(first: 4) {
            nodes { topic { name } }
          }
        }
      }
    }
    repositoriesContributedTo(
      first: 1
      includeUserRepositories: true
      contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, PULL_REQUEST_REVIEW]
    ) {
      totalCount
    }
    contributionsCollection {
      contributionYears
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            weekday
            contributionCount
          }
        }
      }
    }
  }
  rateLimit {
    cost
    remaining
    resetAt
  }
}
`;

function buildYearsQuery(years: number[]): string {
  const fields = years
    .map(
      (y) => `
    y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar { totalContributions }
    }`
    )
    .join("\n");

  return `
query($login: String!) {
  user(login: $login) {
    ${fields}
  }
  rateLimit {
    cost
    remaining
    resetAt
  }
}
`;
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
    // Ignore KV failures
  }
}

interface GraphQLResult<T> {
  data: T;
  rateRemaining: number | null;
  rateResetAt: number | null;
}

async function executeGraphQLWithToken<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
  timeoutMs: number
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
      signal: AbortSignal.timeout(timeoutMs),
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

export interface FetchGraphQLProfileParams {
  username: string;
  githubTokens?: string;
  userOAuthToken?: string | null;
  includePrivate?: boolean;
  kv?: KVNamespaceLike;
  forceRefresh?: boolean;
}

export function getProfileCacheKey(
  username: string,
  includesPrivate: boolean
): string {
  // v4 public snapshots may have used owner OAuth even with private stats off.
  const normalized = username.toLowerCase();
  return includesPrivate
    ? `profile_v4:priv:${normalized}`
    : `profile_v5:pub:${normalized}`;
}

export async function getCachedProfile(
  kv: KVNamespaceLike | undefined,
  username: string,
  includesPrivate: boolean
): Promise<ProfileDataResponse | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(getProfileCacheKey(username, includesPrivate));
    if (!raw) return null;
    const profile = JSON.parse(raw) as ProfileDataResponse;
    if (!includesPrivate && profile.meta?.includesPrivate !== false) return null;
    return profile;
  } catch {
    return null;
  }
}

async function resolveCandidateTokens(
  params: FetchGraphQLProfileParams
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

export async function fetchGitHubProfileV4(
  params: FetchGraphQLProfileParams
): Promise<ProfileDataResponse> {
  const username = normalizeGitHubUsername(params.username);
  if (!isValidGitHubUsername(username)) {
    throw new ProfileNotFoundError(username);
  }

  const includesPrivate = Boolean(params.userOAuthToken && params.includePrivate);

  if (!params.forceRefresh && params.kv) {
    const parsed = await getCachedProfile(params.kv, username, includesPrivate);
    if (parsed) {
      try {
        // 复用旧版 24 小时数据缓存，仅重建展示字段，避免再次请求 GitHub。
        if (parsed.rhythm && "rhythmTypeEn" in parsed.rhythm) {
          delete parsed.rhythm.rhythmTypeEn;
          if ("influenceArchetypeEn" in parsed.stats) delete parsed.stats.influenceArchetypeEn;
          parsed.scores.bestDimension = getBestDimension(parsed.scores).label;
          parsed.prideMetrics = formatPrideMetrics(parsed.prideMetrics, parsed);
        }
        return {
          ...parsed,
          meta: { ...parsed.meta, cached: true },
        };
      } catch {
        // Ignore corrupt cache entry and refetch
      }
    }
  }

  const candidates = await resolveCandidateTokens(params);
  if (candidates.length === 0) {
    throw new GitHubUpstreamError(
      "Server GitHub token pool is not configured",
      503,
      "GITHUB_TOKEN_UNCONFIGURED"
    );
  }

  let primaryUser: RawGraphQLPrimaryUser | null = null;
  let activeToken = "";
  let activeIsUserOAuth = false;
  let lastError: Error | null = null;

  for (const candidate of candidates) {
    try {
      const res = await executeGraphQLWithToken<{
        user: RawGraphQLPrimaryUser | null;
      }>(candidate.token, QUERY_PRIMARY, { login: username }, PRIMARY_TIMEOUT_MS);

      if (!res.data.user) {
        throw new ProfileNotFoundError(username);
      }

      primaryUser = res.data.user;
      activeToken = candidate.token;
      activeIsUserOAuth = candidate.isUserOAuth;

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
      break;
    } catch (err) {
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
      // Try next token
    }
  }

  if (!primaryUser) {
    throw (
      lastError ||
      new GitHubUpstreamError("All GitHub tokens failed to fetch profile", 503)
    );
  }

  // Query #2: Multi-year career totals (degradable — never fails the whole profile)
  const years = (
    primaryUser.contributionsCollection.contributionYears || []
  ).slice(0, MAX_CAREER_YEARS);

  let yearlyMap: Record<string, RawGraphQLYearCollection | undefined> | null =
    null;
  let yearsPartial = false;

  if (years.length > 0) {
    try {
      const res2 = await executeGraphQLWithToken<{
        user: Record<string, RawGraphQLYearCollection | undefined> | null;
      }>(activeToken, buildYearsQuery(years), { login: username }, YEARS_TIMEOUT_MS);
      yearlyMap = res2.data.user;
    } catch (err) {
      console.warn(
        `[GraphQLProfile] Query #2 degraded to 1-year snapshot for ${username}:`,
        err instanceof Error ? err.message : String(err)
      );
      yearsPartial = true;
    }
  }

  const profile = analyzeGraphQLProfile(primaryUser, yearlyMap, years, {
    includesPrivate: activeIsUserOAuth && includesPrivate,
    yearsPartial,
    cached: false,
  });

  if (params.kv) {
    try {
      const cacheKey = getProfileCacheKey(username, includesPrivate);
      await params.kv.put(cacheKey, JSON.stringify(profile), {
        expirationTtl: PROFILE_CACHE_TTL_SECONDS,
      });
    } catch {
      // Cache write failure is non-fatal
    }
  }

  return profile;
}
