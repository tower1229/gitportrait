# Backend Architecture

The GitPortrait backend runs on Cloudflare Workers using the Hono framework, providing a fast, globally-distributed API.

## Technology Stack

| Technology    | Version | Purpose                   |
| ------------- | ------- | ------------------------- |
| Hono          | 4.x     | Edge-native web framework |
| Better Auth   | 1.x     | Authentication            |
| Drizzle ORM   | 0.36.x  | Database ORM              |
| Cloudflare D1 | -       | SQLite database           |
| Cloudflare KV | -       | Key-value cache           |
| Cloudflare R2 | -       | Object storage            |

## Directory Structure

```
src/
├── api/                    # Hono API routes
│   └── routes/
│       ├── analysis.ts   # AI Analysis endpoints
│       ├── portrait.ts   # AI Portrait endpoints
│       ├── github.ts      # GitHub data endpoints
│       ├── leaderboard.ts # Leaderboard endpoints
│       ├── share.ts       # Share link endpoints
│       ├── stripe.ts      # Payment endpoints
│       └── subscription.ts # Subscription endpoints
├── auth/
│   └── index.ts           # Better Auth configuration
├── services/              # Business logic
│   ├── ai-analysis/       # AI Analysis service (pipeline, analyzers, prompts)
│   ├── cloudflare/       # KV, R2 services
│   ├── db/               # Drizzle schema
│   ├── github/           # GitHub API integration
│   ├── leaderboard.ts    # Leaderboard service
│   ├── llm-clients/      # LLM client implementations
│   ├── portrait/         # AI Portrait image generation service
│   ├── share-link-cleanup.ts  # Cron: share link expiration
│   ├── stripe/           # Payment service
│   └── user-data-service.ts
└── worker/
    └── index.ts           # Worker entry point (fetch + scheduled)
```

## Worker Entry Point

```typescript
// src/worker/index.ts
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { api } from "../api/routes";
// Import unified Bindings type from shared types
import type { Bindings } from "../shared/types/platform/bindings";
export type { Bindings };

const app = new Hono<{ Bindings: Bindings }>();

// Global middleware
app.use("*", logger()); // Optional: request logging
app.use(
  "/api/*",
  cors({
    origin: (origin) => origin || "*",
    credentials: true,
  })
);

// Mount all API routes (includes auth, github, share, etc.)
app.route("/api", api);

// SPA fallback - serve index.html for client-side routing
app.get("*", async (c) => {
  // Serve static assets or index.html
  // ...
});

// Export worker with both fetch and scheduled handlers
export default {
  fetch: app.fetch,
  scheduled: async (event, env, ctx) => {
    // Cron tasks
    // ...
  },
};
```

## Authentication

Better Auth handles GitHub OAuth and session management. For complete configuration details, see [Auth System Implementation](../implementation/auth-system.md).

**Quick Overview:**

```typescript
// src/auth/index.ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

export function createAuth(env: Bindings) {
  const db = drizzle(env.DB, { schema });

  return betterAuth({
    database: drizzleAdapter(db, { provider: "sqlite" }),
    basePath: "/api/auth",
    baseURL: env.APP_URL,
    socialProviders: {
      github: {
        clientId: env.GITHUB_ID,
        clientSecret: env.GITHUB_SECRET,
        scope: ["read:user", "user:email"],
      },
    },
    // ... session configuration, hooks, etc.
  });
}
```

**See also:** [Auth System Implementation](../implementation/auth-system.md) for complete setup, client usage, and troubleshooting.

## API Route Pattern

All routes follow a consistent pattern:

```typescript
// src/api/routes/github.ts
import { Hono } from "hono";
import type { Bindings } from "../../worker";

export const githubRoutes = new Hono<{ Bindings: Bindings }>();

// GET /api/github/data
githubRoutes.get("/data", async (c) => {
  const auth = createAuth(c.env);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session) {
    return c.json({ success: false, error: "Unauthorized" }, 401);
  }

  const db = drizzle(c.env.DB, { schema });
  const userData = await getUserData(db, session.user.id);

  return c.json({ success: true, data: userData });
});
```

## Database Schema

Drizzle ORM with D1:

```typescript
// src/services/db/schema.ts
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  githubId: text("github_id"),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => user.id),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  // ...
});

export const userSubscriptions = sqliteTable("user_subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => user.id),
  planId: text("plan_id"),
  status: text("status"),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  // ...
});
```

## Service Layer

Services use dependency injection:

```typescript
// src/services/github/fetch.ts
import { DrizzleD1Database } from "drizzle-orm/d1";

export async function fetchGitHubData(
  db: DrizzleD1Database,
  kv: KVNamespace,
  userId: string,
  accessToken: string
) {
  // Check KV cache first
  const cached = await kv.get(`github:${userId}`, "json");
  if (cached) return cached;

  // Fetch from GitHub API
  const data = await fetchFromGitHub(accessToken);

  // Cache in KV
  await kv.put(`github:${userId}`, JSON.stringify(data), {
    expirationTtl: 3600, // 1 hour
  });

  // Store in D1
  await db.insert(githubData).values({ userId, ...data });

  return data;
}
```

## Cloudflare Bindings

Environment bindings defined in `wrangler.jsonc`:

```jsonc
{
  "name": "gitportrait",
  "main": "./dist/worker.js",
  "compatibility_date": "2024-01-01",
  "d1_databases": [{ "binding": "DB", "database_name": "gitportrait-db" }],
  "kv_namespaces": [{ "binding": "KV", "id": "xxx" }],
  "r2_buckets": [{ "binding": "R2", "bucket_name": "gitportrait-assets" }]
}
```

## Error Handling

Consistent error responses:

```typescript
// Standard API response format
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

// Error handling middleware
app.onError((err, c) => {
  console.error("API Error:", err);
  return c.json(
    {
      success: false,
      error: err.message || "Internal server error",
    },
    500
  );
});
```

## Scheduled Tasks (Cron)

Cloudflare Workers support Cron Triggers for executing scheduled tasks.

### Configuration

```jsonc
// wrangler.jsonc
{
  "triggers": {
    "crons": ["0 0 * * *"] // Daily at UTC 00:00
  }
}
```

### Worker Entry Point

```typescript
// src/worker/index.ts
import { processExpiredShareLinks } from "../services/share-link-cleanup";

export default {
  fetch: app.fetch,
  scheduled: async (event, env, ctx) => {
    // Task 1: Process expired share links
    const result = await processExpiredShareLinks(env.DB);
    console.log(
      `[Cron] Share links: ${result.renewed} renewed, ${result.deleted} deleted`
    );
  },
};
```

### Current Task List

| Task                  | Trigger Time | Description                             |
| --------------------- | ------------ | --------------------------------------- |
| Share link expiration | UTC 00:00    | Auto-renew Pro links, delete Free links |

### Constraints

- **Execution time limit**: 30 seconds (Cloudflare Workers free plan)
- **Optimization strategy**: Use SQL JOIN + batch operations to avoid N+1 queries

### Testing

For development, a debug endpoint can be added:

```typescript
// GET /api/cron/cleanup-share-links (development only)
app.get("/api/cron/cleanup-share-links", async (c) => {
  if (c.env.ENVIRONMENT !== "development") {
    return c.json({ error: "Not available in production" }, 403);
  }
  const result = await processExpiredShareLinks(c.env.DB);
  return c.json({ success: true, ...result });
});
```

## Development

```bash
# Local development with Wrangler
yarn dev:api

# Database migrations
yarn db:generate   # Generate migration
yarn db:push       # Apply to local D1

# Deploy
yarn deploy        # Deploy to Cloudflare Workers
```

## Related Documentation

- [Frontend Architecture](./frontend.md) - React SPA architecture
- [Data Flow](./data-flow.md) - Data flow patterns
- [Database Schema](./database-schema.md) - Complete database schema reference
- [API Reference](../api/api-reference.md) - API endpoints documentation
- [Authentication System](../implementation/auth-system.md) - Better Auth implementation
- [GitHub Integration](../implementation/github-integration.md) - GitHub API integration
