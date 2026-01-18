# Getting Started

Get GitPortrait v2 running locally in 5 minutes.

## Prerequisites

- **Node.js** 18+ (recommended: 20 LTS)
- **Yarn** package manager
- **GitHub Account** (for OAuth)
- **Wrangler CLI** (automatically installed via dependencies)

## Quick Start

### 1. Clone and Install

```bash
# Clone the repository
git clone https://github.com/your-org/gitportrait-v2.git
cd gitportrait-v2

# Install dependencies
yarn
```

### 2. Configure Environment

Create a `.dev.vars` file in the project root:

```bash
# Copy the example file
cp .env.example .dev.vars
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
GITHUB_TOKENS=ghp_your_personal_access_token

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
   - **Authorization callback URL**: `http://localhost:8787/api/auth/callback/github`
4. Copy the Client ID and Client Secret to your `.dev.vars`

### 4. Initialize Database

```bash
# Apply database migrations to local D1
yarn db:push
```

### 5. Initialize Subscription Plans (Optional)

如果需要测试订阅功能，需要同步 Stripe 价格数据：

```bash
# Sync Pro monthly plan
yarn stripe:sync-plans --plan pro --interval month

# Sync Pro yearly plan
yarn stripe:sync-plans --plan pro --interval year
```

> **注意**：需要在 `.dev.vars` 中配置 `STRIPE_SECRET_KEY`。如果跳过此步骤，订阅页面会显示默认价格。

### 6. Start Development Server

```bash
# Start both frontend and backend
yarn dev
```

The application will be available at:

- **Frontend**: http://localhost:3000
- **API**: http://localhost:8787

## Verify Installation

1. Open http://localhost:3000 in your browser
2. Click "Sign in with GitHub"
3. Authorize the OAuth app
4. You should be redirected to the dashboard

## Next Steps

- Read the [Development Guide](./development.md) for the full workflow
- Check the [Architecture Overview](../architecture/overview.md) to understand the system
- Review [Coding Standards](./coding-standards.md) before making changes
- See [Subscription System](../implementation/subscription-system.md) for payment integration

## Troubleshooting

### "No such table: session" error

```bash
# Apply database migrations
yarn db:push
```

### Port already in use

```bash
# Kill processes on required ports
lsof -ti:3000,8787 | xargs kill -9
```

### GitHub OAuth callback error

Make sure your OAuth callback URL matches exactly:

- Development: `http://localhost:8787/api/auth/callback/github`
- Production: `https://your-domain.workers.dev/api/auth/callback/github`

### Stale API responses

```bash
# Clear caches and restart
yarn dev:fresh
```

See [Troubleshooting Guide](../maintenance/troubleshooting.md) for more solutions.
