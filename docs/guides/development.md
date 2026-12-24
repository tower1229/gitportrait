# Development Guide

Complete guide for local development of GitPortrait v2.

## Development Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Development Setup                        │
├──────────────────────────┬──────────────────────────────────┤
│    Vite Dev Server       │      Wrangler Dev Server         │
│    (Port 3000)           │      (Port 8797)                 │
├──────────────────────────┼──────────────────────────────────┤
│  • React SPA             │  • Hono API                      │
│  • Hot Module Reload     │  • Local D1 Database             │
│  • Tailwind CSS          │  • Local KV Namespace            │
│  • Proxies /api → 8797   │  • Better Auth                   │
└──────────────────────────┴──────────────────────────────────┘
```

## Available Scripts

### Development

| Command          | Description                                   |
| ---------------- | --------------------------------------------- |
| `npm run dev`       | Start both frontend (3000) and backend (8797) |
| `npm run dev:fresh` | Clean cache, apply migrations, then start     |
| `npm run dev:reset` | Remove local state, apply migrations, then start  |
| `npm run dev:api`   | Start only the API server with watch mode     |

### Build

| Command             | Description                                 |
| ------------------- | ------------------------------------------- |
| `npm run build`        | Build both client and worker for production |
| `npm run build:client` | Build only the React SPA                    |
| `npm run build:worker` | Build only the Cloudflare Worker            |

### Database

| Command               | Description                                |
| --------------------- | ------------------------------------------ |
| `npm run db:generate`    | Generate new migration from schema changes |
| `npm run db:push`        | Apply migrations to local D1 database      |
| `npm run db:push-remote` | Apply migrations to production D1          |
| `npm run db:reset-data`  | Clear all data in local D1 (keeps schema)  |
| `npm run db:reset-user`  | Clear only user-related data for testing   |

### Utilities

| Command            | Description                          |
| ------------------ | ------------------------------------ |
| `npm run clean:cache` | Clear Vite and Wrangler caches       |
| `npm run clean:all`   | Clear all caches and build artifacts |
| `npm run typecheck`   | Run TypeScript type checking         |
| `npm run lint`        | Run ESLint                           |

### Testing

| Command               | Description                                      |
| --------------------- | ------------------------------------------------ |
| `npm run test`           | Run all unit tests once                          |
| `npm run test:watch`     | Run tests in watch mode                          |
| `npm run test:ci`        | Run all tests with coverage (non-interactive)    |
| `npm run test:gaze-timing` | Opt-in Gaze LLM timing integration test        |

See [Testing Organization](../architecture/testing-organization.md) for file layout and conventions.

## Hot Reload

Both frontend and backend support hot reload:

### Frontend (Vite HMR)

- Changes to `src/client/**` trigger instant browser updates
- No page refresh needed for most changes
- State is preserved during updates

### Backend (Wrangler Watch)

- Changes to `src/api/**` or `src/services/**` trigger worker rebuild
- Wrangler automatically reloads the worker
- API changes available in ~2-3 seconds

## Project Structure

```
src/
├── api/                    # API Routes (Hono)
│   ├── middleware/         # Auth middleware
│   └── routes/             # Individual route handlers
├── auth/                   # Better Auth configuration
├── client/                 # React SPA
│   ├── components/         # UI components
│   ├── hooks/              # Custom React hooks
│   ├── lib/                # Utilities and helpers
│   ├── pages/              # Route page components
│   └── stores/             # Zustand state stores
├── services/               # Business logic
│   ├── ai/                 # AI analysis system
│   ├── cloudflare/         # KV, R2 services
│   ├── db/                 # Drizzle schema
│   ├── github/             # GitHub API integration
│   └── portrait/           # AI portrait generation and storage
├── shared/                 # Shared code
│   ├── constants/          # Configuration constants
│   └── types/              # TypeScript types
└── worker/                 # Worker entry point
```

## Import Aliases

| Alias          | Path                     | Use For             |
| -------------- | ------------------------ | ------------------- |
| `@/`           | `src/client/`            | Client code imports |
| `@/components` | `src/client/components/` | UI components       |
| `@/hooks`      | `src/client/hooks/`      | React hooks         |
| `@/lib`        | `src/client/lib/`        | Client utilities    |
| `@/constants`  | `src/shared/constants/`  | Constants           |
| `@/types`      | `src/shared/types/`      | Type definitions    |
| `@/services`   | `src/services/`          | Business logic      |
| `@shared/`     | `src/shared/`            | Shared modules      |

## Environment Variables

### Local Development (`.dev.vars`)

**Required variables:**

```bash
APP_URL=http://localhost:3000
BETTER_AUTH_SECRET=your-secret-key
GITHUB_ID=your-github-oauth-id
GITHUB_SECRET=your-github-oauth-secret
GITHUB_TOKENS=ghp_your_token
R2_PUBLIC_URL=https://pub-xxx.r2.dev
```

**For complete environment variable documentation including all optional variables (AI services, image providers, etc.), see [Environment Variables Guide](./environment-variables.md).**

### Client-Side Environment

Use `import.meta.env.VITE_*` for client-side variables:

```typescript
// ✅ Correct
const isDev = import.meta.env.DEV;
const apiUrl = import.meta.env.VITE_API_URL;

// ❌ Wrong (process.env not available in browser)
const isDev = process.env.NODE_ENV === "development";
```

## Database Development

### Schema Changes

1. Edit `src/services/db/schema.ts`
2. Generate migration: `npm run db:generate`
3. Apply locally: `npm run db:push`
4. Test the changes
5. Apply to production: `npm run db:push-remote`

### Reset Local Database

```bash
# Clear wrangler cache (resets D1)
npm run clean:cache

# Reapply migrations
npm run db:push
```

### Testing GitHub Data Initialization

To test the post-login data initialization flow:

```bash
# Method 1: Reset only user data (faster, recommended)
npm run db:reset-user

# Method 2: Reset all data
npm run db:reset-data

# Then restart dev server and log in again
npm run dev
```

After logging in, check terminal logs for:

```
🔄 [Auth Hook] Initializing GitHub data for user xxx
📊 [Auth Hook] Step 1: Fetching basic GitHub data...
✅ [Auth Hook] Basic GitHub data completed for xxx
📊 [Auth Hook] Step 2: Fetching extended GitHub data...
✅ [Auth Hook] Extended GitHub data initiated for xxx
✅ [Auth Hook] All GitHub data initialization completed for xxx
```

**Partial Data Testing**: If you only want to test extended data fetch (basic data already exists), simply log out and log back in - the system will skip basic data and only fetch missing extended data.

## API Development

### Adding a New Route

1. Create route file in `src/api/routes/`:

```typescript
// src/api/routes/example.ts
import { Hono } from "hono";
import type { Bindings } from "@shared/types";

const app = new Hono<{ Bindings: Bindings }>();

app.get("/", async (c) => {
  return c.json({ success: true, data: "Hello" });
});

export default app;
```

2. Register in `src/api/routes/index.ts`:

```typescript
import example from "./example";

app.route("/example", example);
```

### Using Cloudflare Bindings

```typescript
app.get("/data", async (c) => {
  // Database
  const db = c.env.DB;

  // KV Cache
  const cache = c.env.CACHE;

  // R2 Storage
  const storage = c.env.R2;

  // Environment secrets
  const apiKey = c.env.GITHUB_TOKENS;
});
```

## Common Development Tasks

### Adding a New Hook

1. Create in `src/client/hooks/` with kebab-case:

```typescript
// src/client/hooks/use-example.ts
import useSWR from "swr";
import { fetcher, swrConfigs } from "@/lib/swr-config";

export function useExample() {
  const { data, error, isLoading } = useSWR(
    "/api/example",
    fetcher,
    swrConfigs.default
  );
  return { data, error, isLoading };
}
```

### Adding a New Component

1. Create in `src/client/components/` with PascalCase:

```typescript
// src/client/components/ExampleCard.tsx
interface ExampleCardProps {
  title: string;
}

export function ExampleCard({ title }: ExampleCardProps) {
  return (
    <div className="card bg-base-200">
      <h2>{title}</h2>
    </div>
  );
}
```

### Adding a New Page

1. Create in `src/client/pages/`:

```typescript
// src/client/pages/Example.tsx
export default function ExamplePage() {
  return (
    <div className="container mx-auto py-8">
      <h1>Example Page</h1>
    </div>
  );
}
```

2. Add route in `src/client/router.tsx`:

```typescript
{ path: "/example", element: <ExamplePage /> }
```

## Debugging

### View API Requests

Open browser DevTools → Network tab to see all API calls.

### View Wrangler Logs

Wrangler outputs logs to the terminal where `npm run dev` is running.

### Check TypeScript Errors

```bash
npm run typecheck
```

### Inspect Local Database

```bash
# Open D1 database shell
wrangler d1 execute gitportrait --local --command "SELECT * FROM users LIMIT 10"
```

## Best Practices

1. **Use SWR for data fetching** - Don't use `useState` + `useEffect` for API calls
2. **Use Zustand for client state** - Don't create new React Contexts
3. **Use kebab-case for hooks** - `use-example.ts`, not `useExample.ts`
4. **Use PascalCase for components** - `ExampleCard.tsx`, not `example-card.tsx`
5. **Import from `@/` aliases** - Don't use relative paths like `../../`
6. **Add types** - Don't use `any`, define proper interfaces
7. **Never use `process.env`** - Use `c.env` for API routes, `import.meta.env` for client (enforced by ESLint)
8. **Use i18n for user-facing text** - Import `useTranslation` from `react-i18next` for translatable strings

## Internationalization (i18n)

The project uses `i18next` for internationalization:

```typescript
import { useTranslation } from "react-i18next";

function MyComponent() {
  const { t } = useTranslation();
  return <button>{t("cta.getStarted")}</button>;
}
```

Translations are in:
- `src/client/locales/en.json` - English (default)
- `src/client/locales/zh.json` - Chinese

## API Error Handling

Use the standardized error response utilities for consistent API responses:

```typescript
import { errorResponse, handleError, HttpStatus } from "../utils/response";

// Simple error response
return errorResponse(c, HttpStatus.NOT_FOUND, "User not found");

// Handle unknown errors in catch blocks
catch (error) {
  return handleError(c, error, "Failed to process request");
}
```

Available status codes: `OK`, `CREATED`, `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `GONE`, `TOO_MANY_REQUESTS`, `INTERNAL_SERVER_ERROR`

## Linting

Run ESLint to check for issues:

```bash
npm run lint
```

Key rules enforced:
- **No `process.env`** - Will error if used outside legacy AI code
- **No unused variables** - Prefix with `_` if intentionally unused
- **No `any` types** - Use proper TypeScript types
