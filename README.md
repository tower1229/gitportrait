# GitPortrait v2

GitPortrait v2 - GitHub profile visualization and AI-powered insights.

> **完整技术栈列表：** 查看 [文档技术栈](./docs/README.md#technology-stack)

**核心技术：**

- **Hono** - Edge-native web framework
- **React SPA** - Single Page Application
- **Better Auth** - Authentication
- **Cloudflare Workers** - Edge compute platform

## Quick start · feat-lean-v4

[Antigravity 交接文档](./docs/handoffs/antigravity.md) · [本机海报和素材](./docs/guides/poster-wallpapers.md) · [离线判词盲评](./scripts/local98/verdict-pairs.md)

Use Node 24 and npm. On a fresh checkout, install the locked dependencies including devDependencies. Reuse an existing installation when available.

```bash
npm ci
npm run doctor:98
npm run test:handoff
```

For a public GitHub profile preview, configure `GITHUB_TOKENS` in the ignored `.dev.vars` file. Add `AI_GATEWAY_API_KEY` for AI text. Start one preview mode at a time.

```bash
LOCAL98_SOUL_MODE=free npm run dev:public
```

Open <http://127.0.0.1:47867/p/octocat>. This uses the four bundled photos. The separate `npm run dev:98:full` mode requires the local 98-photo inventory and verification records. Neither the inventory nor personal review data is distributed here. The regular `npm run dev` workflow runs the full Wrangler-backed application.

## Project Structure

```
gitportrait-v2/
├── src/
│   ├── worker/           # Cloudflare Worker entry point
│   ├── api/              # Hono API routes
│   │   ├── routes/       # Individual route handlers
│   │   └── middleware/   # Auth and other middleware
│   ├── auth/             # Better Auth configuration
│   ├── client/           # React SPA
│   │   ├── components/   # React components
│   │   ├── pages/        # Page components
│   │   └── hooks/        # Custom React hooks
│   ├── services/         # Business logic and services
│   └── shared/           # Shared types and constants
├── drizzle/              # Database migrations
├── public/               # Static assets
└── dist/                 # Build output
    ├── client/           # Client bundle (served as assets)
    └── worker/           # Worker bundle
```

## Environment Variables

Core secrets (auth, GitHub, AI, image services) are required for production and most local workflows.

Full variable list, descriptions, and setup examples:
- [docs/guides/environment-variables.md](./docs/guides/environment-variables.md)

## Scripts

### Development

- `npm run dev` - Start local development server (API + Client) with hot reload
- `npm run dev:fresh` - Clean cache, apply migrations, then start
- `npm run dev:reset` - Full reset: clean all, apply migrations, then start

> **Hot Reload**: Both frontend and backend support hot reload. When you modify:
>
> - `src/client/**` - Vite HMR updates the browser instantly
> - `src/api/**` or `src/services/**` - Vite rebuilds the worker, Wrangler auto-reloads

### Build & Deploy

- `npm run build` - Build both client and worker
- `npm run build:client` - Build client only
- `npm run build:worker` - Build worker only
- `npm run deploy` - Build and deploy to Cloudflare

### Database

- `npm run db:generate` - Generate database migrations
- `npm run db:push` - Apply migrations locally
- `npm run db:push-remote` - Apply migrations to production

### Utilities

- `npm run clean:cache` - Clear Wrangler and Vite caches
- `npm run clean:all` - Clear all caches and build artifacts

## Troubleshooting

- **Public preview cannot load GitHub** — check that the local API responds at `http://127.0.0.1:47867/api/local98/status`, that `.dev.vars` contains a valid GitHub token and that the public calendar is reachable. The client alone cannot serve a profile.
- **Port already in use** — check listeners with `lsof -nP -iTCP:47867 -iTCP:8797 -sTCP:LISTEN`. Reuse a running preview or stop your own instance from its terminal.
- **Missing D1 schema in Wrangler** — use `npm run db:push` locally. Cache cleanup and reset commands can remove local data. The public preview creates its own ephemeral D1 database.

Deployment, production migrations and publication of new photos are separate release steps. See the [handoff](./docs/handoffs/antigravity.md) before planning a release.

## Architecture Migration

This project is a complete rewrite from Next.js to Hono + React SPA:

| Feature       | Before (Next.js)   | After (Hono + SPA) |
| ------------- | ------------------ | ------------------ |
| Framework     | Next.js 16         | Hono + React       |
| Auth          | NextAuth.js 5      | Better Auth        |
| Routing       | Next.js App Router | React Router       |
| Data Fetching | Server Components  | SWR                |
| Build         | OpenNext.js        | Vite               |

Benefits of the new architecture:

- ✅ Smaller bundle size
- ✅ Faster cold starts
- ✅ Native Cloudflare Workers support
- ✅ Simpler deployment
- ✅ Better Edge compatibility
