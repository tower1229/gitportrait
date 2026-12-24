import type { Bindings } from "@/shared/types/platform/bindings";
import type { PrivateAccessStatus } from "@/shared/types/core/private-access";
import {
  createGitHubFetchContext,
  type GitHubFetchContext,
} from "../../services/github/github-fetch-context";
import {
  assertOwnerDataAccess,
  loadPrivateAccessStatus,
  NeedsReauthError,
} from "../../services/github/private-access-gate";

export interface OwnerFetchAccess {
  fetchContext: GitHubFetchContext;
  privateAccessStatus: PrivateAccessStatus;
}

export async function loadOwnerFetchAccess(
  env: Bindings,
  userId: string
): Promise<OwnerFetchAccess> {
  const privateAccessStatus = await loadPrivateAccessStatus(env.DB, userId);
  assertOwnerDataAccess(privateAccessStatus);
  const fetchContext = await createGitHubFetchContext(env, userId);
  return { fetchContext, privateAccessStatus };
}

/** Gate owner routes that must not proceed when private access needs re-auth. */
export async function assertOwnerRouteAccess(
  env: Bindings,
  userId: string
): Promise<PrivateAccessStatus> {
  const privateAccessStatus = await loadPrivateAccessStatus(env.DB, userId);
  assertOwnerDataAccess(privateAccessStatus);
  return privateAccessStatus;
}

export { NeedsReauthError };
