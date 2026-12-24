import {
  NeedsReauthError,
  NEEDS_REAUTH_ERROR_CODE,
  type PrivateAccessStatus,
} from "@/shared/types/core/private-access";
import {
  evaluatePrivateAccess,
} from "./user-github-token";

export function assertOwnerDataAccess(status: PrivateAccessStatus): void {
  if (status === "needs_reauth") {
    throw new NeedsReauthError();
  }
}

export async function loadPrivateAccessStatus(
  db: D1Database,
  userId: string
): Promise<PrivateAccessStatus> {
  const evaluation = await evaluatePrivateAccess(db, userId);
  return evaluation.status;
}

export function isNeedsReauthError(error: unknown): error is NeedsReauthError {
  return error instanceof NeedsReauthError;
}

export { NEEDS_REAUTH_ERROR_CODE, NeedsReauthError };
