import { describe, expect, it, vi } from "vitest";
import type { Bindings } from "@/shared/types/bindings";
import { decryptToken } from "@/services/github/token-encryption";

const mockBetterAuth = vi.fn((options: Record<string, unknown>) => ({
  options,
}));

vi.mock("better-auth", () => ({
  betterAuth: (options: Record<string, unknown>) => mockBetterAuth(options),
}));

vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: vi.fn(() => "mock-drizzle-adapter"),
}));

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({})),
}));

import { createAuth, DISABLED_AUTH_PATHS } from "@/auth";

const baseEnv = {
  DB: {} as D1Database,
  APP_URL: "https://gitportrait.example.com",
  GITHUB_ID: "gh-client-id",
  GITHUB_SECRET: "gh-client-secret",
  BETTER_AUTH_SECRET: "test-auth-secret-material-1234567890",
} as Bindings;

describe("createAuth configuration", () => {
  it("requests least-privilege GitHub scopes by default without repo", () => {
    mockBetterAuth.mockClear();
    createAuth(baseEnv);

    expect(mockBetterAuth).toHaveBeenCalledTimes(1);
    const config = mockBetterAuth.mock.calls[0][0] as {
      socialProviders: { github: { scope: string[] } };
    };
    expect(config.socialProviders.github.scope).toEqual([
      "read:user",
      "user:email",
    ]);
    expect(config.socialProviders.github.scope).not.toContain("repo");
  });

  it("enables accountLinking for GitHub incremental scope upgrades via linkSocial", () => {
    mockBetterAuth.mockClear();
    createAuth(baseEnv);

    const config = mockBetterAuth.mock.calls[0][0] as {
      account: {
        accountLinking: {
          enabled: boolean;
          trustedProviders: string[];
          allowDifferentEmails: boolean;
        };
      };
    };
    expect(config.account.accountLinking).toEqual({
      enabled: true,
      trustedProviders: ["github"],
      allowDifferentEmails: true,
    });
  });

  it("restricts trustedOrigins to APP_URL in production and allows localhost in local dev", () => {
    mockBetterAuth.mockClear();
    createAuth(baseEnv);
    const prodConfig = mockBetterAuth.mock.calls[0][0] as {
      trustedOrigins: string[];
    };
    expect(prodConfig.trustedOrigins).toEqual([
      "https://gitportrait.example.com",
    ]);

    mockBetterAuth.mockClear();
    createAuth({ ...baseEnv, APP_URL: "http://localhost:8787" });
    const devConfig = mockBetterAuth.mock.calls[0][0] as {
      trustedOrigins: string[];
    };
    expect(devConfig.trustedOrigins).toContain("http://localhost:8787");
    expect(devConfig.trustedOrigins).toContain("http://localhost:3000");
  });

  it("encrypts accessToken and refreshToken with enc:v2: on account create and update hooks", async () => {
    mockBetterAuth.mockClear();
    createAuth(baseEnv);

    const config = mockBetterAuth.mock.calls[0][0] as {
      databaseHooks: {
        account: {
          create: {
            before: (record: {
              accessToken?: string;
              refreshToken?: string;
              scope?: string;
            }) => Promise<{ data: { accessToken?: string; refreshToken?: string; scope?: string } } | undefined>;
          };
          update: {
            before: (record: {
              accessToken?: string;
              refreshToken?: string;
              scope?: string;
            }) => Promise<{ data: { accessToken?: string; refreshToken?: string; scope?: string } } | undefined>;
          };
        };
      };
    };

    const created = await config.databaseHooks.account.create.before({
      accessToken: "gho_initial_token",
      refreshToken: "ghr_initial_refresh",
      scope: "read:user,user:email",
    });
    expect(created?.data.accessToken?.startsWith("enc:v2:")).toBe(true);
    expect(created?.data.refreshToken?.startsWith("enc:v2:")).toBe(true);
    expect(await decryptToken(created?.data.accessToken, baseEnv)).toBe(
      "gho_initial_token"
    );

    const updated = await config.databaseHooks.account.update.before({
      accessToken: "gho_upgraded_repo_token",
      scope: "read:user,user:email,repo",
    });
    expect(updated?.data.accessToken?.startsWith("enc:v2:")).toBe(true);
    expect(updated?.data.scope).toBe("read:user,user:email,repo");
    expect(await decryptToken(updated?.data.accessToken, baseEnv)).toBe(
      "gho_upgraded_repo_token"
    );
  });

  it("disables unused Better Auth endpoints including /update-user and /get-access-token", () => {
    mockBetterAuth.mockClear();
    createAuth(baseEnv);

    const config = mockBetterAuth.mock.calls[0][0] as {
      disabledPaths: string[];
    };
    expect(config.disabledPaths).toEqual(expect.arrayContaining([...DISABLED_AUTH_PATHS]));
    expect(config.disabledPaths).toContain("/update-user");
    expect(config.disabledPaths).toContain("/get-access-token");
    expect(config.disabledPaths).toContain("/refresh-token");
    expect(config.disabledPaths).toContain("/delete-user");
    expect(config.disabledPaths).toContain("/unlink-account");
  });

  it("blocks non-OAuth user updates targeting protected identity fields", async () => {
    mockBetterAuth.mockClear();
    createAuth(baseEnv);

    const config = mockBetterAuth.mock.calls[0][0] as {
      databaseHooks: {
        user: {
          update: {
            before: (
              record: Record<string, unknown>,
              ctx?: { path?: string } | null
            ) => Promise<unknown>;
          };
        };
      };
    };

    const hook = config.databaseHooks.user.update.before;
    expect(await hook({ username: "torvalds" }, { path: "/update-user" })).toBe(false);
    expect(await hook({ githubId: "1024025" }, { path: "/update-user" })).toBe(false);
    expect(await hook({ avatarUrl: "https://evil.example/a.png" }, null)).toBe(false);
    expect(await hook({ name: "Allowed Display" }, { path: "/update-user" })).toBeUndefined();
    expect(
      await hook({ username: "octocat", avatarUrl: "https://avatars.githubusercontent.com/u/1" }, { path: "/callback/github" })
    ).toBeUndefined();
  });
});
