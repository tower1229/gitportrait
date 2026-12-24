# Getting Started

For a public profile preview without OAuth or a private wallpaper collection, follow the [local handoff](../handoffs/antigravity.md). The steps below cover the login-enabled development server.

## Prerequisites

- **Node.js** 22.12+ (recommended 24)
- **npm** package manager
- **GitHub Account** (for OAuth)
- **Wrangler CLI** (automatically installed via dependencies)

## Quick Start

### 1. Clone and Install

```bash
# Clone the repository
git clone -b feat-lean-v4 https://github.com/tower1229/gitportrait-v2.git
cd gitportrait-v2

# Install dependencies
npm ci
```

### 2. Configure Environment

Create a `.dev.vars` file in the project root:

```bash
# Copy the example file
cp -n .env.example .dev.vars
```

Edit `.dev.vars` with your credentials. **Required variables:**

```bash
# Application URL (must match GitHub OAuth callback)
APP_URL=http://localhost:3000

# Better Auth secret (generate with: openssl rand -base64 32)
BETTER_AUTH_SECRET=your-secret-key-here

# GitHub OAuth App credentials
GITHUB_ID=your-github-oauth-app-id
GITHUB_SECRET=your-github-oauth-app-secret

# GitHub Personal Access Token (for API access)
GITHUB_TOKENS=your_personal_access_token

# R2 Public URL
R2_PUBLIC_URL=https://pub-xxx.r2.dev
```

**For complete environment variable documentation including optional variables, see [Environment Variables Guide](./environment-variables.md).**

### 3. Create GitHub OAuth App

1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Click "New OAuth App"
3. Fill in the details:
   - **Application name**: GitPortrait Local
   - **Homepage URL**: `http://localhost:3000`
   - **Authorization callback URL**: `http://localhost:3000/api/auth/callback/github`
4. Copy the Client ID and Client Secret to your `.dev.vars`

### 4. Initialize Database

```bash
# Apply database migrations to local D1
npm run db:push
```

### 5. Start Development Server

```bash
# Start both frontend and backend
npm run dev
```

The application will be available at:

- **Frontend**: http://localhost:3000
- **API**: http://localhost:8797

## Verify Installation

1. Open http://localhost:3000 in your browser
2. Click "Sign in with GitHub"
3. Authorize the OAuth app
4. You should be redirected to the dashboard

## Next Steps

- Read the [Development Guide](./development.md) for the full workflow
- Check the [Architecture Overview](../architecture/overview.md) to understand the system
- Review [Coding Standards](./coding-standards.md) before making changes

## Troubleshooting

### "No such table: session" error

```bash
# Apply database migrations
npm run db:push
```

### Port already in use

```bash
# Inspect the listeners and stop your own server from its terminal if needed
lsof -nP -iTCP:3000 -iTCP:8797 -sTCP:LISTEN
```

### GitHub OAuth callback error

Make sure your OAuth callback URL matches exactly:

- Development: `http://localhost:3000/api/auth/callback/github`
- Production: `https://your-domain.workers.dev/api/auth/callback/github`

### Stale API responses

```bash
# Only with disposable local state. This clears Wrangler and Vite caches.
npm run dev:fresh
```

See [Troubleshooting Guide](../maintenance/troubleshooting.md) for more solutions.
