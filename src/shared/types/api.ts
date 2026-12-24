export type PrivateAccessStatus = "active" | "disabled" | "needs_reauth";

export interface PrivateAccessEvaluation {
  status: PrivateAccessStatus;
  includePrivateRepos: boolean;
  hasRepoScope: boolean;
  hasGitHubAccount: boolean;
}

export const NEEDS_REAUTH_ERROR_CODE = "needs_reauth" as const;

export type PortraitStatus =
  | "not_generated"
  | "ready_prompt"
  | "generating_prompt"
  | "generating_image"
  | "ready_image"
  | "uploading"
  | "done"
  | "failed";

export interface BaseErrorResponse {
  success?: false;
  error?: string;
  message?: string;
  code?: string;
}

export type APIResponse<T> =
  | { success?: true; data: T }
  | BaseErrorResponse
  | T;
