import type { Bindings } from "@/shared/types/platform/bindings";
import {
  GitHubService,
  createGitHubServiceFromClient,
  createGitHubServiceFromPat,
} from "./fetch";
import {
  GitHubExtendedService,
  createGitHubExtendedServiceFromClient,
  createGitHubExtendedServiceFromPat,
} from "./extended-service";
import type { GitHubApiClient } from "./github-api-client";
import {
  createUserGitHubApiClient,
  createPatGitHubApiClient,
} from "./github-api-client";
import {
  getUserGitHubTokenContext,
  type UserGitHubTokenContext,
} from "./user-github-token";
import type { PrivateAccessStatus } from "@/shared/types/core/private-access";

export interface GitHubFetchContext {
  userId: string;
  includePrivateRepos: boolean;
  privateAccessStatus: PrivateAccessStatus;
  tokenContext: UserGitHubTokenContext | null;
  apiClient: GitHubApiClient;
  githubService: GitHubService;
  extendedService: GitHubExtendedService;
}

export async function createGitHubFetchContext(
  env: Bindings,
  userId: string
): Promise<GitHubFetchContext> {
  const tokenContext = await getUserGitHubTokenContext(env.DB, env, userId);

  if (!tokenContext?.accessToken) {
    throw new Error("GitHub OAuth token not found for user");
  }

  const apiClient = createUserGitHubApiClient(
    tokenContext.accessToken,
    userId,
    env.KV
  );

  return {
    userId,
    includePrivateRepos: tokenContext.includePrivateRepos,
    privateAccessStatus: tokenContext.privateAccessStatus,
    tokenContext,
    apiClient,
    githubService: createGitHubServiceFromClient(
      apiClient,
      tokenContext.includePrivateRepos
    ),
    extendedService: createGitHubExtendedServiceFromClient(
      env.DB,
      env.KV,
      apiClient,
      tokenContext.includePrivateRepos
    ),
  };
}

/** @deprecated PAT pool — tests and public username lookup only */
export function createPatGitHubFetchContext(
  env: Bindings,
  githubTokens: string
): Omit<GitHubFetchContext, "userId" | "tokenContext" | "privateAccessStatus"> & {
  userId: string;
  privateAccessStatus: PrivateAccessStatus;
  tokenContext: null;
} {
  const apiClient = createPatGitHubApiClient(githubTokens, env.KV);
  return {
    userId: "",
    includePrivateRepos: false,
    privateAccessStatus: "disabled",
    tokenContext: null,
    apiClient,
    githubService: createGitHubServiceFromPat(githubTokens, env.KV),
    extendedService: createGitHubExtendedServiceFromPat(
      env.DB,
      env.KV,
      githubTokens
    ),
  };
}
