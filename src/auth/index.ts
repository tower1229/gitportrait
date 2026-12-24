import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../services/db/schema";
import type { Bindings } from "@/shared/types/bindings";
import { resolveTrustedOrigins } from "../api/utils/origins";
import { encryptToken } from "../services/github/token-encryption";

/**
 * Create auth instance factory (per-request to access env bindings)
 */
export function createAuth(env: Bindings) {
  const db = drizzle(env.DB, { schema });

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.users,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: {
      github: {
        clientId: env.GITHUB_ID,
        clientSecret: env.GITHUB_SECRET,
        scope: ["read:user", "user:email"],
        mapProfileToUser: (profile) => {
          return {
            name: profile.name || profile.login,
            email: profile.email,
            image: profile.avatar_url,
            githubId: String(profile.id),
            username: profile.login,
            displayName: profile.name || profile.login,
            avatarUrl: profile.avatar_url,
          };
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // 1 day
      cookieCache: {
        enabled: true,
        maxAge: 60 * 5, // 5 minutes
      },
    },
    user: {
      additionalFields: {
        githubId: {
          type: "string",
          required: true,
          input: true,
        },
        username: {
          type: "string",
          required: true,
          input: true,
        },
        displayName: {
          type: "string",
          required: false,
          input: true,
        },
        avatarUrl: {
          type: "string",
          required: true,
          input: true,
        },
      },
    },
    trustedOrigins: resolveTrustedOrigins(env.APP_URL),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["github"],
        allowDifferentEmails: true,
      },
    },
    databaseHooks: {
      account: {
        create: {
          before: async (accountRecord) => {
            const data = { ...accountRecord };
            if (accountRecord.accessToken) {
              data.accessToken = await encryptToken(accountRecord.accessToken, env);
            }
            if (accountRecord.refreshToken) {
              data.refreshToken = await encryptToken(
                accountRecord.refreshToken,
                env
              );
            }
            if (
              data.accessToken !== accountRecord.accessToken ||
              data.refreshToken !== accountRecord.refreshToken
            ) {
              return { data };
            }
          },
        },
        update: {
          before: async (accountRecord) => {
            const data = { ...accountRecord };
            if (accountRecord.accessToken) {
              const encrypted = await encryptToken(accountRecord.accessToken, env);
              if (encrypted !== accountRecord.accessToken) {
                data.accessToken = encrypted;
              }
            }
            if (accountRecord.refreshToken) {
              const encrypted = await encryptToken(
                accountRecord.refreshToken,
                env
              );
              if (encrypted !== accountRecord.refreshToken) {
                data.refreshToken = encrypted;
              }
            }
            if (
              data.accessToken !== accountRecord.accessToken ||
              data.refreshToken !== accountRecord.refreshToken
            ) {
              return { data };
            }
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
