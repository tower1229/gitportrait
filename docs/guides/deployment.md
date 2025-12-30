# Deployment Guide

GitPortrait is deployed to Cloudflare Workers. This guide covers the full deployment process.

## Prerequisites

- Node.js 18+
- Wrangler CLI (`npm install -g wrangler`)
- Cloudflare account
- GitHub OAuth App (production)
- Stripe account (for payments)

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Cloudflare Network                        │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────┐  │
│  │   Workers    │  │      D1      │  │       R2          │  │
│  │ (API + SSG)  │  │  (Database)  │  │  (Card Images)    │  │
│  └──────────────┘  └──────────────┘  └───────────────────┘  │
│  ┌──────────────┐  ┌──────────────┐                         │
│  │      KV      │  │    Custom    │                         │
│  │   (Cache)    │  │    Domain    │                         │
│  └──────────────┘  └──────────────┘                         │
└─────────────────────────────────────────────────────────────┘
```

## Step 1: Cloudflare Setup

### Create Resources

```bash
# Login to Cloudflare
wrangler login

# Create D1 database
wrangler d1 create gitportrait-db

# Create KV namespace
wrangler kv:namespace create CACHE

# Create R2 bucket
wrangler r2 bucket create gitportrait-assets
```

### Update wrangler.jsonc

```jsonc
{
  "name": "gitportrait",
  "main": "./dist/worker.js",
  "compatibility_date": "2024-01-01",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "gitportrait-db",
      "database_id": "YOUR_D1_DATABASE_ID"
    }
  ],
  "kv_namespaces": [
    {
      "binding": "KV",
      "id": "YOUR_KV_NAMESPACE_ID"
    }
  ],
  "r2_buckets": [
    {
      "binding": "R2",
      "bucket_name": "gitportrait-assets"
    }
  ]
}
```

## Step 2: Environment Variables

### Set Secrets

```bash
# GitHub OAuth
wrangler secret put GITHUB_ID
wrangler secret put GITHUB_SECRET
wrangler secret put GITHUB_TOKENS  # Comma-separated PATs for API rate limiting

# Better Auth (session encryption)
wrangler secret put BETTER_AUTH_SECRET

# Stripe (server-side only, no client SDK needed)
wrangler secret put STRIPE_SECRET_KEY
wrangler secret put STRIPE_WEBHOOK_SECRET

# Image APIs
wrangler secret put PEXELS_API_KEY
wrangler secret put PIXABAY_API_KEY
wrangler secret put UNSPLASH_ACCESS_KEY

# AI Services
wrangler secret put AI_GATEWAY_API_KEY
wrangler secret put DOUBAO_API_KEY
wrangler secret put OPENROUTER_API_KEY
```

> **Note:** Stripe uses server-side checkout session redirect. No client-side
> `VITE_STRIPE_PUBLISHABLE_KEY` is needed as the app uses Stripe Checkout URLs.

### Production Config

Create `wrangler.jsonc` variables:

```jsonc
{
  "vars": {
    "APP_URL": "https://gitportrait.dev",
    "NODE_ENV": "production"
  }
}
```

## Step 3: Database Migration

### Generate and Apply Migrations

```bash
# Generate migration from schema
yarn db:generate

# Push to production D1
wrangler d1 execute gitportrait-db --remote --file=./drizzle/0001_initial.sql
```

### Verify Tables

```bash
wrangler d1 execute gitportrait-db --remote --command="SELECT name FROM sqlite_master WHERE type='table'"
```

## Step 4: Build and Deploy

### Build

```bash
# Build both client and worker
yarn build
```

This produces:

- `dist/client/` - Static assets (served from R2 or Pages)
- `dist/worker.js` - Worker bundle

### Deploy Worker

```bash
# Deploy to production
wrangler deploy

# Or deploy to staging
wrangler deploy --env staging
```

## Step 5: Custom Domain

### Add Custom Domain

1. Go to Cloudflare Dashboard → Workers → Your Worker
2. Click "Triggers" tab
3. Add custom domain: `gitportrait.dev`

### DNS Configuration

If using Cloudflare DNS:

- Automatically configured when adding custom domain

If using external DNS:

- Add CNAME record pointing to `gitportrait.workers.dev`

## Step 6: GitHub OAuth (Production)

1. Create new GitHub OAuth App for production:

   - Homepage URL: `https://gitportrait.dev`
   - Callback URL: `https://gitportrait.dev/api/auth/callback/github`

2. Update secrets:
   ```bash
   wrangler secret put GITHUB_CLIENT_ID
   wrangler secret put GITHUB_CLIENT_SECRET
   ```

## Deployment Environments

### Environment Configuration

```jsonc
// wrangler.jsonc
{
  "env": {
    "staging": {
      "name": "gitportrait-staging",
      "vars": {
        "APP_URL": "https://staging.gitportrait.dev"
      }
    },
    "production": {
      "name": "gitportrait",
      "vars": {
        "APP_URL": "https://gitportrait.dev"
      }
    }
  }
}
```

### Deploy to Environment

```bash
# Staging
wrangler deploy --env staging

# Production
wrangler deploy --env production
```

## Continuous Deployment

### GitHub Actions

```yaml
# .github/workflows/deploy.yml
name: Deploy

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: yarn

      - name: Install dependencies
        run: yarn install --frozen-lockfile

      - name: Build
        run: yarn build

      - name: Deploy to Cloudflare
        uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          command: deploy --env production
```

### Required Secrets

Add to GitHub repository secrets:

- `CLOUDFLARE_API_TOKEN` - API token with Workers permissions

## Monitoring

### View Logs

```bash
# Real-time logs
wrangler tail

# Filter by status
wrangler tail --status error
```

### Analytics

1. Cloudflare Dashboard → Analytics → Workers
2. View requests, errors, CPU time

## Rollback

### Quick Rollback

```bash
# List deployments
wrangler deployments list

# Rollback to previous version
wrangler rollback
```

### Manual Rollback

```bash
# Deploy specific version
git checkout <commit>
yarn build
wrangler deploy
```

## Health Checks

### API Health Endpoint

```typescript
// In worker.ts
app.get("/api/health", (c) => {
  return c.json({ status: "ok", timestamp: Date.now() });
});
```

### Uptime Monitoring

Use Cloudflare Health Checks or external services:

- UptimeRobot
- Pingdom
- Cloudflare Health Checks

## Troubleshooting

### Common Issues

| Issue                   | Solution                                       |
| ----------------------- | ---------------------------------------------- |
| 500 errors after deploy | Check `wrangler tail` for error details        |
| Auth not working        | Verify `APP_URL` and GitHub OAuth callback     |
| D1 errors               | Run migrations: `wrangler d1 execute --remote` |
| Assets not loading      | Check R2 bucket permissions                    |

### Debug in Production

```bash
# Tail logs with filtering
wrangler tail --format pretty --status error

# Check specific route
curl -v https://gitportrait.dev/api/health
```

## Related Documentation

- [Development Guide](./development.md) - Local development setup
- [Environment Variables](./environment-variables.md) - Complete environment variable reference
- [Backend Architecture](../architecture/backend.md) - Backend API architecture
- [Troubleshooting](../maintenance/troubleshooting.md) - Common issues and solutions
