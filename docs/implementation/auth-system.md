# Authentication System

GitPortrait uses [Better Auth](https://www.better-auth.com/) for authentication, providing GitHub OAuth integration with edge runtime support.

## Overview

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│   Browser    │────▶│ Better Auth  │────▶│    GitHub    │
│   (React)    │     │    (Hono)    │     │    OAuth     │
└──────────────┘     └──────────────┘     └──────────────┘
                            │
                            ▼
                     ┌──────────────┐
                     │  D1 Database │
                     │   (Sessions) │
                     └──────────────┘
```

## Configuration

### Server Setup

```typescript
// src/auth/index.ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../services/db/schema";

export function createAuth(env: Bindings) {
  const db = drizzle(env.DB, { schema });

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
    }),
    basePath: "/api/auth",
    baseURL: env.APP_URL,

    socialProviders: {
      github: {
        clientId: env.GITHUB_ID,
        clientSecret: env.GITHUB_SECRET,
        scope: ["read:user", "user:email", "repo"],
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

    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["github"],
      },
    },
  });
}
```

### Client Setup

```typescript
// src/client/lib/auth-client.ts
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  baseURL: window.location.origin,
});
```

## Database Schema

Better Auth uses these tables:

```typescript
// src/services/db/schema.ts
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }),
  name: text("name"),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => user.id),
  accountId: text("account_id"),
  providerId: text("provider_id"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  // ...
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => user.id),
  token: text("token").unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  // ...
});
```

## API Routes

### Authentication Endpoints

Better Auth handles these routes automatically:

| Route                       | Method | Purpose             |
| --------------------------- | ------ | ------------------- |
| `/api/auth/sign-in/social`  | POST   | Initiate OAuth flow |
| `/api/auth/callback/github` | GET    | OAuth callback      |
| `/api/auth/sign-out`        | POST   | Sign out            |
| `/api/auth/get-session`     | GET    | Get current session |

### Hono Integration

```typescript
// src/worker.ts
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  const auth = createAuth(c.env);
  return auth.handler(c.req.raw);
});
```

## Client Usage

### useAuth Hook

```typescript
// src/client/hooks/use-auth.ts
import { authClient } from "@/lib/auth-client";

export function useAuth() {
  const session = authClient.useSession();

  return {
    user: session.data?.user ?? null,
    isAuthenticated: !!session.data?.user,
    isLoading: session.isPending,

    signIn: () => {
      authClient.signIn.social({
        provider: "github",
        callbackURL: window.location.origin + "/git-card",
      });
    },

    signOut: async () => {
      await authClient.signOut();
      window.location.href = "/";
    },
  };
}
```

### Sign In Button

```typescript
import { useAuth } from "@/hooks/use-auth";

function SignInButton() {
  const { signIn, isLoading } = useAuth();

  return (
    <button onClick={signIn} disabled={isLoading}>
      Sign in with GitHub
    </button>
  );
}
```

### Protected Component

```typescript
import { useAuth } from "@/hooks/use-auth";

function ProtectedContent() {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <Loading />;
  if (!isAuthenticated) return <Redirect to="/" />;

  return <div>Welcome, {user.name}!</div>;
}
```

## Session Management

### Getting Session in API Routes

```typescript
// In Hono route handler
githubRoutes.get("/data", async (c) => {
  const auth = createAuth(c.env);
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!session) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  // Access user data
  const userId = session.user.id;
  const email = session.user.email;

  // Continue with authenticated request
});
```

### Session Cookies

Better Auth automatically manages session cookies:

- **Name**: `better-auth.session_token`
- **HttpOnly**: Yes
- **Secure**: Yes (in production)
- **SameSite**: Lax

## GitHub OAuth Scopes

| Scope | Purpose |
| ----- | ------- |
| `read:user` | Profile data |
| `user:email` | Email address |
| `repo` | Private repository access when user enables **Include private repositories** |

Users who enabled private repo inclusion before `repo` was added must re-authorize; owner routes return **412** (`needs_reauth`) until scope is granted.

## GitHub Access Token Storage and Refresh

OAuth access and refresh tokens are stored in the Better Auth `account` table, encrypted at rest with AES-GCM via `encryptToken()` / `decryptToken()` (`src/services/github/token-encryption.ts`).

**Encryption key:** `TOKEN_ENCRYPTION_KEY` if set, otherwise `BETTER_AUTH_SECRET` (SHA-256 derived). Ciphertext uses prefix `enc:v1:`.

**Hooks on account create/update (before):** Plaintext tokens from GitHub are encrypted before persisting.

**Proactive refresh:** `getUserGitHubTokenContext()` calls `ensureFreshAccessToken()` when `accessTokenExpiresAt` is within 5 minutes and a refresh token exists. Refresh uses GitHub's `grant_type=refresh_token` endpoint; new tokens are re-encrypted on save.

**Lazy migration:** Existing plaintext tokens are encrypted on first read via `lazyEncryptAccountTokens()`.

## GitHub Access Token

To access GitHub API on behalf of the user (owner fetch path):

```typescript
// src/services/github/user-github-token.ts
const tokenContext = await getUserGitHubTokenContext(db, env, userId);
if (!tokenContext?.accessToken) {
  return c.json({ success: false, error: "GitHub token not found" }, 401);
}
// tokenContext.accessToken is decrypted; tokenContext.privateAccessStatus reflects gate state
```

Legacy note: older docs referenced `token-manager.ts`; owner fetches now use `getUserGitHubTokenContext()`.

## Environment Variables

Required environment variables:

```env
# .dev.vars (development)
GITHUB_ID=your_github_client_id
GITHUB_SECRET=your_github_client_secret
APP_URL=http://localhost:3000
BETTER_AUTH_SECRET=your_random_secret_key
```

**Note:** The actual environment variable names used in code are `GITHUB_ID` and `GITHUB_SECRET`, not `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

### Setting Up GitHub OAuth App

1. Go to GitHub → Settings → Developer settings → OAuth Apps
2. Create new OAuth App:
   - **Homepage URL**: `http://localhost:3000` (dev) or your production URL
   - **Authorization callback URL**: `http://localhost:3000/api/auth/callback/github`
3. Copy Client ID and Client Secret

## Security Best Practices

1. **Never expose secrets**: Keep `GITHUB_CLIENT_SECRET` and `BETTER_AUTH_SECRET` in environment variables
2. **Use HTTPS**: Always use HTTPS in production
3. **Validate sessions**: Always check session validity in protected routes
4. **Token storage**: Access and refresh tokens are encrypted in D1 (`enc:v1:` prefix)

## Troubleshooting

### Common Issues

| Issue                  | Cause              | Solution                               |
| ---------------------- | ------------------ | -------------------------------------- |
| Redirect loop          | Wrong `APP_URL`    | Ensure `APP_URL` matches client origin |
| Session not persisting | Cookie settings    | Check domain and secure settings       |
| OAuth error            | Wrong callback URL | Verify GitHub OAuth app settings       |

### Debug Logging

```typescript
// Enable in development
export function createAuth(env: Bindings) {
  return betterAuth({
    // ...
    logger: {
      level: env.NODE_ENV === "development" ? "debug" : "error",
    },
  });
}
```

## Post-Login Data Initialization

After a successful GitHub OAuth login, GitPortrait automatically initializes user data in the background using Cloudflare Workers' `waitUntil`:

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  OAuth Callback │────▶│  Session Create │────▶│   waitUntil     │
│    (GitHub)     │     │     (Hook)      │     │  (Background)   │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                        │
                        ┌───────────────────────────────┴───────────┐
                        │                                           │
                        ▼                                           ▼
              ┌─────────────────┐                        ┌─────────────────┐
              │  Basic Data     │                        │  Extended Data  │
              │  (UserService)  │                        │ (ExtendedSvc)   │
              └─────────────────┘                        └─────────────────┘
```

### Implementation

Post-login initialization runs on **session create** and again on **GitHub account update** when private access becomes active (re-auth with `repo` scope):

```typescript
// src/auth/index.ts — session.create.after
executionContext.waitUntil(initializeUserGitHubData(env, session.userId));

// account.update.after — re-init after successful re-authorization
if (evaluation.status === "active" && hasRepoScope(accountRecord.scope)) {
  executionContext.waitUntil(
    initializeUserGitHubData(env, accountRecord.userId)
  );
}
```

`initializeUserGitHubData()` skips fetch when `privateAccessStatus === "needs_reauth"` to avoid failing owner routes before re-auth.

### Independent Data Completeness

Basic data and extended data are **independently tracked** for completeness:

| Data Type     | Status Table         | Check Method                    |
| ------------- | -------------------- | ------------------------------- |
| Basic Data    | `contribute_datas`   | `checkDataStatus(userId)`       |
| Extended Data | `github_extended_datas` | `checkExtendedDataStatus(userId)` |

**Scenario Example**: If basic data exists but extended data is missing (e.g., after code update), re-login will:
1. Skip basic data (already exists, not expired)
2. Fetch extended data (missing)

### Request Deduplication

Both services implement request deduplication using `updateStatus` field:

```typescript
// Status values: 'pending' | 'updating' | 'completed' | 'failed'

// If status is 'updating', skip duplicate fetch
if (status.updateStatus === 'updating') {
  console.log('Already updating, skipping');
  return;
}
```

## Related Documentation

- [Backend Architecture](../architecture/backend.md) - Backend API architecture
- [Data Flow](../architecture/data-flow.md) - Authentication flow diagram
- [Database Schema](../architecture/database-schema.md) - Better Auth tables (session, account, verification)
- [GitHub Integration](./github-integration.md) - GitHub OAuth integration
- [API Reference](../api/api-reference.md) - Authentication endpoints
