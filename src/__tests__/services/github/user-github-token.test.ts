import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bindings } from "@/shared/types/bindings";
import { account, userSettings } from "@/services/db/schema";

const mockGetAccount = vi.fn();
const mockGetSettings = vi.fn();
const mockUpdateWhere = vi.fn();
const mockUpdateSet = vi.fn((_values: Record<string, unknown>) => ({
  where: mockUpdateWhere,
}));

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({
          get: () => {
            if (table === account) return mockGetAccount();
            if (table === userSettings) return mockGetSettings();
            throw new Error("Unexpected table select");
          },
        }),
      }),
    }),
    update: () => ({
      set: mockUpdateSet,
    }),
  })),
}));

import {
  evaluatePrivateAccess,
  getUserGitHubTokenContext,
  maintainGitHubTokens,
  hasRepoScope,
  parseOAuthScopes,
} from "@/services/github/user-github-token";
import {
  decryptToken,
  encryptToken,
  isEncryptedToken,
} from "@/services/github/token-encryption";

const fetchMock = vi.fn<typeof fetch>();

const baseEnv = {
  BETTER_AUTH_SECRET: "unit-test-auth-secret-material-1234567890",
  GITHUB_ID: "gh-client-id",
  GITHUB_SECRET: "gh-client-secret",
} as Bindings;

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAccount.mockResolvedValue(null);
  mockGetSettings.mockResolvedValue(null);
  mockUpdateWhere.mockImplementation(async () => {
    const previous = await mockGetAccount();
    mockGetAccount.mockResolvedValue({ ...previous, ...mockUpdateSet.mock.calls.at(-1)?.[0] });
  });
  vi.stubGlobal("fetch", fetchMock.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("UserGitHubToken helpers", () => {
  it("parses comma and space separated scopes", () => {
    expect(parseOAuthScopes("read:user, repo user:email")).toEqual([
      "read:user",
      "repo",
      "user:email",
    ]);
  });

  it("detects repo scope", () => {
    expect(hasRepoScope("read:user repo")).toBe(true);
    expect(hasRepoScope("read:user,user:email")).toBe(false);
  });
});

describe("evaluatePrivateAccess", () => {
  it("returns disabled when settings and account are missing", async () => {
    const result = await evaluatePrivateAccess({} as D1Database, "user-1");
    expect(result.status).toBe("disabled");
    expect(result.includePrivateRepos).toBe(false);
    expect(result.hasRepoScope).toBe(false);
    expect(result.hasGitHubAccount).toBe(false);
  });
});

describe("getUserGitHubTokenContext", () => {
  it("returns null when no GitHub account row exists", async () => {
    mockGetAccount.mockResolvedValue(null);
    mockGetSettings.mockResolvedValue({ includePrivateRepos: true });

    await maintainGitHubTokens({} as D1Database, baseEnv, "user-1");
    const result = await getUserGitHubTokenContext(
      {} as D1Database,
      baseEnv,
      "user-1"
    );

    expect(result).toBeNull();
    expect(mockUpdateSet).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lazy-encrypts plaintext access and refresh tokens back into D1", async () => {
    mockGetAccount.mockResolvedValue({
      id: "acc-1",
      accessToken: "gho_plain_access_token",
      refreshToken: "ghr_plain_refresh_token",
      scope: "read:user repo",
      accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    mockGetSettings.mockResolvedValue({ includePrivateRepos: true });

    await maintainGitHubTokens({} as D1Database, baseEnv, "user-1");
    const result = await getUserGitHubTokenContext(
      {} as D1Database,
      baseEnv,
      "user-1"
    );

    expect(result).toEqual({
      maintenanceRequired: false,
      accessToken: "gho_plain_access_token",
      scope: "read:user repo",
      includePrivateRepos: true,
      privateAccessStatus: "active",
    });

    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
    const updatePayload = mockUpdateSet.mock.calls[0][0] as {
      accessToken?: string;
      refreshToken?: string;
    };
    expect(isEncryptedToken(updatePayload.accessToken)).toBe(true);
    expect(isEncryptedToken(updatePayload.refreshToken)).toBe(true);
    expect(await decryptToken(updatePayload.accessToken, baseEnv)).toBe(
      "gho_plain_access_token"
    );
    expect(await decryptToken(updatePayload.refreshToken, baseEnv)).toBe(
      "ghr_plain_refresh_token"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes an expiring access token via GitHub OAuth and persists encrypted tokens to D1", async () => {
    const encryptedAccess = await encryptToken("gho_old_token", baseEnv);
    const encryptedRefresh = await encryptToken("ghr_old_refresh", baseEnv);

    mockGetAccount.mockResolvedValue({
      id: "acc-1",
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      scope: "read:user",
      // Expiring in 60 seconds (< 5 minute refresh buffer)
      accessTokenExpiresAt: new Date(Date.now() + 60 * 1000),
    });
    mockGetSettings.mockResolvedValue({ includePrivateRepos: true });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "gho_fresh_token",
          refresh_token: "ghr_fresh_refresh",
          expires_in: 28800,
          refresh_token_expires_in: 15897600,
          scope: "read:user repo",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await maintainGitHubTokens({} as D1Database, baseEnv, "user-1");
    const result = await getUserGitHubTokenContext(
      {} as D1Database,
      baseEnv,
      "user-1"
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://github.com/login/oauth/access_token");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      client_id: "gh-client-id",
      client_secret: "gh-client-secret",
      grant_type: "refresh_token",
      refresh_token: "ghr_old_refresh",
    });

    expect(mockUpdateSet).toHaveBeenCalledTimes(1);
    const updatePayload = mockUpdateSet.mock.calls[0][0] as {
      accessToken: string;
      refreshToken: string;
      scope: string;
      accessTokenExpiresAt: Date;
      refreshTokenExpiresAt: Date;
    };
    expect(isEncryptedToken(updatePayload.accessToken)).toBe(true);
    expect(isEncryptedToken(updatePayload.refreshToken)).toBe(true);
    expect(await decryptToken(updatePayload.accessToken, baseEnv)).toBe(
      "gho_fresh_token"
    );
    expect(await decryptToken(updatePayload.refreshToken, baseEnv)).toBe(
      "ghr_fresh_refresh"
    );
    expect(updatePayload.scope).toBe("read:user repo");
    expect(updatePayload.accessTokenExpiresAt).toBeInstanceOf(Date);
    expect(updatePayload.refreshTokenExpiresAt).toBeInstanceOf(Date);

    expect(result).toEqual({
      maintenanceRequired: false,
      accessToken: "gho_fresh_token",
      scope: "read:user repo",
      includePrivateRepos: true,
      privateAccessStatus: "active",
    });
  });

  it("degrades gracefully to existing token when GitHub refresh fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const encryptedAccess = await encryptToken("gho_existing_token", baseEnv);
    const encryptedRefresh = await encryptToken("ghr_existing_refresh", baseEnv);

    mockGetAccount.mockResolvedValue({
      id: "acc-1",
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      scope: "read:user repo",
      accessTokenExpiresAt: new Date(Date.now() + 30 * 1000),
    });
    mockGetSettings.mockResolvedValue({ includePrivateRepos: true });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: "bad_refresh_token",
          error_description: "The refresh token passed is incorrect or expired.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await maintainGitHubTokens({} as D1Database, baseEnv, "user-1");
    const result = await getUserGitHubTokenContext(
      {} as D1Database,
      baseEnv,
      "user-1"
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Tokens were already encrypted, and refresh failed -> no D1 update
    expect(mockUpdateSet).not.toHaveBeenCalled();
    expect(result).toEqual({
      maintenanceRequired: true,
      accessToken: "gho_existing_token",
      scope: "read:user repo",
      includePrivateRepos: true,
      privateAccessStatus: "active",
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });
});
