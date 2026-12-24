import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../services/db/schema";
import type { Bindings } from "@/shared/types/platform/bindings";
import {
  createUserDataService,
} from "../services/user-data-service";
import { createGitHubFetchContext } from "../services/github/github-fetch-context";
import {
  evaluatePrivateAccess,
  hasRepoScope,
} from "../services/github/user-github-token";
import { encryptToken } from "../services/github/token-encryption";

/**
 * Options for creating auth instance
 */
export interface CreateAuthOptions {
  /** ExecutionContext for waitUntil support */
  executionContext?: Pick<ExecutionContext, "waitUntil">;
}

/**
 * Initialize user GitHub data silently after login
 * This runs in the background via waitUntil
 *
 * Initializes both:
 * 1. Basic GitHub data (user info, contributions, scores)
 * 2. Extended GitHub data (repos, commits, README, tech stack for AI analysis)
 */
async function initializeUserGitHubData(
  env: Bindings,
  userId: string
): Promise<void> {
  console.log(`🔄 [Auth Hook] Initializing GitHub data for user ${userId}`);

  try {
    const privateAccess = await evaluatePrivateAccess(env.DB, userId);
    if (privateAccess.status === "needs_reauth") {
      console.warn(
        `⚠️ [Auth Hook] Skipping GitHub init for ${userId}: needs_reauth`
      );
      return;
    }

    const fetchContext = await createGitHubFetchContext(env, userId);

    // Step 1: Initialize basic GitHub data
    console.log(`📊 [Auth Hook] Step 1: Fetching basic GitHub data...`);
    const userDataService = createUserDataService(
      env.DB,
      env.KV,
      fetchContext.githubService
    );
    await userDataService.initializeUserDataSilently(userId);
    console.log(`✅ [Auth Hook] Basic GitHub data completed for ${userId}`);

    // Step 2: Initialize extended GitHub data (for AI analysis)
    console.log(`📊 [Auth Hook] Step 2: Fetching extended GitHub data...`);
    const extendedService = fetchContext.extendedService;

    // Check if extended data needs update
    const extendedStatus = await extendedService.checkExtendedDataStatus(userId);
    if (!extendedStatus.exists || extendedStatus.needsUpdate) {
      // Silent check and update - won't block if already updating
      await extendedService.silentCheckAndUpdate(userId);
      console.log(`✅ [Auth Hook] Extended GitHub data initiated for ${userId}`);
    } else {
      console.log(`✅ [Auth Hook] Extended GitHub data already exists for ${userId}`);
    }

    console.log(`✅ [Auth Hook] All GitHub data initialization completed for ${userId}`);
  } catch (error) {
    console.error(`❌ [Auth Hook] GitHub data initialization failed for ${userId}:`, error);
    // Don't throw - this is a background task
  }
}

/**
 * Create auth instance factory (per-request to access env bindings)
 *
 * @param env - Cloudflare bindings
 * @param options - Optional configuration including ExecutionContext for background tasks
 */
export function createAuth(env: Bindings, options: CreateAuthOptions = {}) {
  const db = drizzle(env.DB, { schema });
  const { executionContext } = options;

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
        scope: ["read:user", "user:email", "repo"],
        // Map GitHub profile to our user model
        mapProfileToUser: (profile) => {
          return {
            name: profile.name || profile.login,
            email: profile.email,
            image: profile.avatar_url,
            // Custom fields for our users table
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
    trustedOrigins: [
      env.APP_URL,
      "http://localhost:3000",
      "http://localhost:8787",
      "http://localhost:8797",
      "http://127.0.0.1:8797",
    ],
    // Database hooks for login event handling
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
          after: async (accountRecord) => {
            if (
              accountRecord.providerId !== "github" ||
              !accountRecord.userId ||
              !executionContext
            ) {
              return;
            }

            const evaluation = await evaluatePrivateAccess(
              env.DB,
              accountRecord.userId
            );

            if (
              evaluation.status === "active" &&
              hasRepoScope(accountRecord.scope)
            ) {
              console.log(
                `🔗 [Auth Hook] GitHub account updated for user ${accountRecord.userId}, triggering data init`
              );
              executionContext.waitUntil(
                initializeUserGitHubData(env, accountRecord.userId)
              );
            }
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            // Trigger silent GitHub data initialization after session creation (login)
            if (session.userId && executionContext) {
              console.log(`🔗 [Auth Hook] Session created for user ${session.userId}, triggering data init`);

              // Use waitUntil to run in background without blocking response
              executionContext.waitUntil(
                initializeUserGitHubData(env, session.userId)
              );
            }
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
