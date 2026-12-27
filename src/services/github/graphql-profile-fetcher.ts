import { logWarn } from "@/api/utils/logger";
import { isValidGitHubUsername } from "@/shared/github-login";
import {
  executeGraphQLWithToken,
  GitHubUpstreamError,
  ProfileNotFoundError,
  queryGitHub,
  type GitHubCredentials,
} from "./graphql-client";
import type { ProfileDataResponse } from "@/shared/types/profile";
import { analyzeGraphQLProfile } from "./profile-analyzer";
import {
  QUERY_PRIMARY,
  buildYearsQuery,
  type RawGraphQLPrimaryUser,
  type RawGraphQLYearCollection,
} from "./graphql-queries";
import { cacheProfile, getCachedProfile } from "./profile-cache";

export { getCachedProfile, getProfileCacheKey, PROFILE_CACHE_TTL_SECONDS } from "./profile-cache";

export { GITHUB_USERNAME_REGEX, isValidGitHubUsername } from "@/shared/github-login";
export { GitHubUpstreamError, ProfileNotFoundError } from "./graphql-client";

const YEARS_TIMEOUT_MS = 8_000;
const MAX_CAREER_YEARS = 10;

export function normalizeGitHubUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "");
}

export interface FetchGraphQLProfileParams extends GitHubCredentials {
  username: string;
  ownerUserId?: string;
  forceRefresh?: boolean;
}

async function fetchHistory(username: string, token: string, years: number[]) {
  if (!years.length) return { yearlyMap: null, yearsPartial: false };

  try {
    const { data } = await executeGraphQLWithToken<{
      user: Record<string, RawGraphQLYearCollection | undefined> | null;
    }>(token, buildYearsQuery(years), { login: username }, YEARS_TIMEOUT_MS);
    return { yearlyMap: data.user, yearsPartial: false };
  } catch (err) {
    logWarn("github.history.unavailable", {
      code: err instanceof GitHubUpstreamError ? err.code : "UNKNOWN",
    });
    return { yearlyMap: null, yearsPartial: true };
  }
}

export async function fetchGitHubProfileV4(
  params: FetchGraphQLProfileParams
): Promise<ProfileDataResponse> {
  const username = normalizeGitHubUsername(params.username);
  if (!isValidGitHubUsername(username)) {
    throw new ProfileNotFoundError(username);
  }

  const includesPrivate = Boolean(params.userOAuthToken && params.includePrivate);
  const cacheOwnerId = includesPrivate ? params.ownerUserId : undefined;

  if (!params.forceRefresh) {
    const cached = await getCachedProfile(params.kv, username, includesPrivate, cacheOwnerId);
    if (cached) return cached;
  }

  const { data, token, isUserOAuth } = await queryGitHub<{ user: RawGraphQLPrimaryUser }>(
    params, QUERY_PRIMARY, { login: username },
  );
  const primaryUser = data.user;
  const years = (primaryUser.contributionsCollection.contributionYears ?? []).slice(0, MAX_CAREER_YEARS);
  const { yearlyMap, yearsPartial } = await fetchHistory(username, token, years);
  const profile = analyzeGraphQLProfile(primaryUser, yearlyMap, years, {
    includesPrivate: isUserOAuth,
    yearsPartial,
  });

  await cacheProfile(params.kv, username, profile, includesPrivate, cacheOwnerId);
  return profile;
}
