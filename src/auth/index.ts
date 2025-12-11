import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../services/db/schema";
import type { Bindings } from "../worker/index";

// Create auth instance factory (per-request to access env bindings)
export function createAuth(env: Bindings) {
  const db = drizzle(env.DB, { schema });

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
    }),
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: {
      github: {
        clientId: env.GITHUB_ID,
        clientSecret: env.GITHUB_SECRET,
        scope: ["read:user", "user:email"],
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
        },
        username: {
          type: "string",
          required: true,
        },
        displayName: {
          type: "string",
          required: false,
        },
        avatarUrl: {
          type: "string",
          required: true,
        },
      },
    },
    callbacks: {
      session: async ({ session, user }) => {
        return {
          ...session,
          user: {
            ...session.user,
            githubId: user.githubId,
            username: user.username,
          },
        };
      },
    },
    trustedOrigins: [
      env.APP_URL,
      "http://localhost:3000",
      "http://localhost:8787",
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
