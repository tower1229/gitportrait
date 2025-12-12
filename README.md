# GitPortrait v2 - Hono + React SPA Architecture

This is the new architecture for GitPortrait, built with:

- **Hono** - Lightweight web framework for Cloudflare Workers
- **React SPA** - Single Page Application with React Router
- **Better Auth** - Modern authentication library with native Edge support
- **Vite** - Fast build tool for both client and worker bundles

## Quick Start

```bash
# Install dependencies
yarn

# Start local development
yarn dev

# Build for production
yarn build

# Deploy to Cloudflare
yarn deploy
```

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

Set these secrets in Cloudflare dashboard:

```bash
# Authentication
BETTER_AUTH_SECRET=<your-secret-key>

# GitHub OAuth
GITHUB_ID=<your-github-oauth-app-id>
GITHUB_SECRET=<your-github-oauth-app-secret>
GITHUB_TOKENS=<github-pat-for-api-access>

# Stripe (for subscriptions)
STRIPE_SECRET_KEY=<stripe-secret-key>
STRIPE_WEBHOOK_SECRET=<stripe-webhook-secret>

# AI Services
DOUBAO_API_KEY=<doubao-api-key>
OPENROUTER_API_KEY=<openrouter-api-key>
AI_GATEWAY_API_KEY=<cloudflare-ai-gateway-key>

# Image Services
PEXELS_API_KEY=<pexels-api-key>
PIXABAY_API_KEY=<pixabay-api-key>
UNSPLASH_ACCESS_KEY=<unsplash-access-key>
```

## Scripts

### Development

- `yarn dev` - Start local development server (API + Client) with hot reload
- `yarn dev:fresh` - Clean cache, apply migrations, then start (recommended after code changes)
- `yarn dev:reset` - Full reset: clean all, apply migrations, then start

> **Hot Reload**: Both frontend and backend support hot reload. When you modify:
>
> - `src/client/**` - Vite HMR updates the browser instantly
> - `src/api/**` or `src/services/**` - Vite rebuilds the worker, Wrangler auto-reloads

### Build & Deploy

- `yarn build` - Build both client and worker
- `yarn build:client` - Build client only
- `yarn build:worker` - Build worker only
- `yarn deploy` - Build and deploy to Cloudflare

### Database

- `yarn db:generate` - Generate database migrations
- `yarn db:push` - Apply migrations locally
- `yarn db:push-remote` - Apply migrations to production

### Utilities

- `yarn clean:cache` - Clear Wrangler and Vite caches
- `yarn clean:all` - Clear all caches and build artifacts

## Troubleshooting

### Common Issues

**1. API returns stale/cached responses**

```bash
# Clear caches and restart
yarn dev:fresh
```

**2. Database table not found errors**

```bash
# Apply database migrations
yarn db:push
# Then restart
yarn dev
```

**3. Port already in use**

```bash
# Kill processes using the ports
lsof -ti:3000,8787 | xargs kill -9
# Then restart
yarn dev
```

**4. Authentication not working after restart**
The local D1 database is reset when wrangler cache is cleared. You need to:

```bash
yarn db:push  # Re-apply migrations
yarn dev      # Restart server
# Then login again in the browser
```

**5. Vite hot reload not working**

```bash
yarn clean:cache
yarn dev
```

## Deployment Checklist

1. ✅ Set environment secrets in Cloudflare dashboard
2. ✅ Configure GitHub OAuth callback URL: `https://gitportrait.refined-x.workers.dev/api/auth/callback/github`
3. ✅ Run `yarn deploy`
4. ✅ Verify the deployment at https://gitportrait.refined-x.workers.dev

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
