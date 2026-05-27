/**
 * Private repository access status for multi-tenant GitHub data pipeline.
 */

export type PrivateAccessStatus = "active" | "disabled" | "needs_reauth";

export interface PrivateAccessEvaluation {
  status: PrivateAccessStatus;
  includePrivateRepos: boolean;
  hasRepoScope: boolean;
  hasGitHubAccount: boolean;
}

export const NEEDS_REAUTH_ERROR_CODE = "needs_reauth" as const;

export class NeedsReauthError extends Error {
  readonly code = NEEDS_REAUTH_ERROR_CODE;
  readonly privateAccessStatus: PrivateAccessStatus = "needs_reauth";

  constructor(message = "GitHub re-authorization required for private repository access") {
    super(message);
    this.name = "NeedsReauthError";
  }
}
