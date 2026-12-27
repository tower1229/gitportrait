import { eq, and } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { account, userSettings } from "../db/schema";
import type { Bindings } from "@/shared/types/bindings";
import type {
  PrivateAccessEvaluation,
  PrivateAccessStatus,
} from "@/shared/types/api";
import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
} from "./token-encryption";

const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export function parseOAuthScopes(scope: string | null | undefined): string[] {
  if (!scope) {
    return [];
  }
  return scope
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function hasRepoScope(scope: string | null | undefined): boolean {
  const scopes = parseOAuthScopes(scope);
  return scopes.includes("repo");
}

export async function getIncludePrivateReposSetting(
  db: D1Database,
  userId: string
): Promise<boolean> {
  const row = await drizzle(db)
    .select({ includePrivateRepos: userSettings.includePrivateRepos })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .get();

  return row?.includePrivateRepos ?? false;
}

function computePrivateAccessEvaluation(
  includePrivateRepos: boolean,
  accountRow: { accessToken: string | null; scope: string | null } | null | undefined
): PrivateAccessEvaluation {
  const hasGitHubAccount = Boolean(accountRow?.accessToken);
  const hasRepoScopeGranted = hasRepoScope(accountRow?.scope);

  let status: PrivateAccessStatus;
  if (!includePrivateRepos) {
    status = "disabled";
  } else if (!hasGitHubAccount || !hasRepoScopeGranted) {
    status = "needs_reauth";
  } else {
    status = "active";
  }

  return {
    status,
    includePrivateRepos,
    hasRepoScope: hasRepoScopeGranted,
    hasGitHubAccount,
  };
}

export async function evaluatePrivateAccess(
  db: D1Database,
  userId: string
): Promise<PrivateAccessEvaluation> {
  const dbClient = drizzle(db);
  const [settingsRow, accountRow] = await Promise.all([
    dbClient
      .select({ includePrivateRepos: userSettings.includePrivateRepos })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .get(),
    dbClient
      .select({
        accessToken: account.accessToken,
        scope: account.scope,
        providerId: account.providerId,
      })
      .from(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, "github")))
      .get(),
  ]);

  return computePrivateAccessEvaluation(
    settingsRow?.includePrivateRepos ?? false,
    accountRow
  );
}

export interface UserGitHubTokenContext {
  accessToken: string | null;
  maintenanceRequired?: boolean;
  scope: string | null;
  includePrivateRepos: boolean;
  privateAccessStatus: PrivateAccessStatus;
}

interface GitHubRefreshTokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function lazyEncryptAccountTokens(
  db: D1Database,
  env: Bindings,
  accountRow: {
    id: string;
    accessToken: string | null;
    refreshToken: string | null;
  }
): Promise<void> {
  const updates: {
    accessToken?: string;
    refreshToken?: string;
    updatedAt: Date;
  } = { updatedAt: new Date() };

  if (accountRow.accessToken && !isEncryptedToken(accountRow.accessToken)) {
    const encrypted = await encryptToken(accountRow.accessToken, env);
    if (encrypted !== accountRow.accessToken) {
      updates.accessToken = encrypted;
    }
  }

  if (accountRow.refreshToken && !isEncryptedToken(accountRow.refreshToken)) {
    const decryptedRefresh = await decryptToken(accountRow.refreshToken, env);
    if (decryptedRefresh) {
      const encryptedRefresh = await encryptToken(decryptedRefresh, env);
      if (encryptedRefresh !== accountRow.refreshToken) {
        updates.refreshToken = encryptedRefresh;
      }
    }
  }

  if (updates.accessToken || updates.refreshToken) {
    await drizzle(db)
      .update(account)
      .set(updates)
      .where(eq(account.id, accountRow.id));
  }
}

async function refreshGitHubAccessToken(
  db: D1Database,
  env: Bindings,
  accountId: string,
  decryptedRefreshToken: string
): Promise<void> {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    signal: AbortSignal.timeout(6_000),
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: env.GITHUB_ID,
      client_secret: env.GITHUB_SECRET,
      grant_type: "refresh_token",
      refresh_token: decryptedRefreshToken,
    }),
  });

  if (!response.ok) {
    console.warn(
      `[UserGitHubToken] GitHub refresh failed: HTTP ${response.status}`
    );
    return;
  }

  const payload = (await response.json()) as GitHubRefreshTokenResponse;
  if (!payload.access_token || payload.error) {
    console.warn(
      `[UserGitHubToken] GitHub refresh error: ${payload.error ?? "unknown"}`
    );
    return;
  }

  const encryptedAccess = await encryptToken(payload.access_token, env);
  const encryptedRefresh = await encryptToken(payload.refresh_token || decryptedRefreshToken, env);

  const accessTokenExpiresAt =
    typeof payload.expires_in === "number"
      ? new Date(Date.now() + payload.expires_in * 1000)
      : undefined;
  const refreshTokenExpiresAt =
    typeof payload.refresh_token_expires_in === "number"
      ? new Date(Date.now() + payload.refresh_token_expires_in * 1000)
      : undefined;

  await drizzle(db)
    .update(account)
    .set({
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      scope: payload.scope ?? undefined,
      accessTokenExpiresAt,
      refreshTokenExpiresAt,
      updatedAt: new Date(),
    })
    .where(eq(account.id, accountId));
}

function needsRefresh(row: { refreshToken: string | null; accessTokenExpiresAt: Date | null }) {
  return Boolean(row.refreshToken && row.accessTokenExpiresAt &&
    row.accessTokenExpiresAt.getTime() - Date.now() < TOKEN_REFRESH_BUFFER_MS);
}

async function readAccount(db: D1Database, userId: string) {
  const dbClient = drizzle(db);
  const [accountRow, settingsRow] = await Promise.all([
    dbClient
      .select({
        id: account.id,
        accessToken: account.accessToken,
        refreshToken: account.refreshToken,
        scope: account.scope,
        accessTokenExpiresAt: account.accessTokenExpiresAt,
      })
      .from(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, "github")))
      .get(),
    dbClient
      .select({ includePrivateRepos: userSettings.includePrivateRepos })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .get(),
  ]);

  return { accountRow, includePrivate: settingsRow?.includePrivateRepos ?? false };
}

export async function getUserGitHubTokenContext(
  db: D1Database, env: Bindings, userId: string,
): Promise<UserGitHubTokenContext | null> {
  const { accountRow: row, includePrivate } = await readAccount(db, userId);
  if (!row?.accessToken) return null;
  const expired = row.accessTokenExpiresAt && row.accessTokenExpiresAt.getTime() <= Date.now();
  const accessToken = expired ? null : await decryptToken(row.accessToken, env);
  const scope = row.scope;
  const maintenanceRequired = !isEncryptedToken(row.accessToken) ||
    Boolean(row.refreshToken && !isEncryptedToken(row.refreshToken)) || needsRefresh(row);
  return {
    accessToken, scope, includePrivateRepos: includePrivate, maintenanceRequired,
    privateAccessStatus: computePrivateAccessEvaluation(includePrivate, { accessToken, scope }).status,
  };
}

// Called only by the authenticated owner POST. Never expose token material.
export async function maintainGitHubTokens(db: D1Database, env: Bindings, userId: string) {
  const { accountRow } = await readAccount(db, userId);
  if (!accountRow?.accessToken) return;
  await lazyEncryptAccountTokens(db, env, accountRow);
  if (!needsRefresh(accountRow)) return;
  const refresh = await decryptToken(accountRow.refreshToken, env);
  if (refresh) await refreshGitHubAccessToken(db, env, accountRow.id, refresh);
}
