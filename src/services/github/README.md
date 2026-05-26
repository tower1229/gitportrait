# GitHub Services Module

This module provides all GitHub-related functionality for GitPortrait V2, built for the Hono DI architecture.

## 📦 Module Structure

```
src/services/github/
├── index.ts                      # Unified exports
├── token-manager.ts              # GitHub token management with rotation
├── fetch.ts                      # Basic GitHub API fetching (user, contributions)
├── score.ts                      # Multi-dimension score calculation
├── extended-fetch.ts             # Extended data fetching (repos, commits, tech stack)
├── extended-service.ts           # Extended data service with caching
├── smart-repository-filtering.ts # Candidate repository filtering for analysis
├── architecture/                 # Repository architecture analysis pipeline
│   ├── repository-analysis-service.ts
│   ├── analysis-computation-service.ts
│   ├── analysis-cache-service.ts
│   ├── tech-stack-parser.ts
│   ├── config-loader.ts
│   ├── rule-loader.ts
│   ├── rule-engine.ts
│   └── parsers/                  # Language/framework specific parsers
└── README.md                     # This documentation
```

## 🧩 Architecture Subtree Responsibilities

- `architecture/repository-analysis-service.ts`: Orchestrates repository architecture analysis lifecycle.
- `architecture/analysis-computation-service.ts`: Computes architecture insights/signals from repository metadata.
- `architecture/analysis-cache-service.ts`: Handles cached analysis reads/writes.
- `architecture/tech-stack-parser.ts`: Parses tech stack descriptors from repository files.
- `architecture/rule-loader.ts` + `architecture/rule-engine.ts`: Loads and applies analysis rules.
- `architecture/parsers/*`: File-format specific parsing (`package.json`, `pyproject.toml`, `go.mod`, etc.).

## 🔧 Usage with Hono

### Basic Data Service

Use `createGitHubService` for basic GitHub data:

```typescript
import { createGitHubService } from "@services/github";

// In Hono route
app.get("/api/github/user/:username", async (c) => {
  const githubService = createGitHubService(c.env.GITHUB_TOKENS);
  const data = await githubService.getCompleteUserData(username);
  return c.json({ success: true, data });
});
```

### Extended Data Service

Use `createGitHubExtendedService` for AI analysis data:

```typescript
import { createGitHubExtendedService } from "@services/github";

// In Hono route
app.get("/api/github/extended", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  const extendedService = createGitHubExtendedService(
    c.env.DB, // D1 database binding
    c.env.KV, // KV namespace binding
    c.env.GITHUB_TOKENS // GitHub tokens
  );

  const data = await extendedService.getExtendedData(user.id);
  return c.json({ success: true, data });
});
```

## 📊 Service Capabilities

### GitHubService

| Method                          | Description                                |
| ------------------------------- | ------------------------------------------ |
| `fetchUserData(username)`       | Fetch basic user profile                   |
| `fetchContributions(username)`  | Fetch contributions, repos, language stats |
| `getCompleteUserData(username)` | Combined user + contributions data         |

### GitHubExtendedService

| Method                            | Description                             |
| --------------------------------- | --------------------------------------- |
| `checkExtendedDataStatus(userId)` | Check if extended data exists and valid |
| `getExtendedData(userId)`         | Get or fetch extended data              |
| `forceUpdateExtendedData(userId)` | Force refresh extended data             |
| `silentCheckAndUpdate(userId)`    | Background update without blocking      |
| `invalidateUserCaches(userId)`    | Clear all caches for user               |

## 🗄️ Data Types

### Basic Data

```typescript
interface GitHubUserData {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  publicRepos: number;
  followers: number;
  following: number;
  createdAt: string;
}

interface GitHubContributionsData {
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
  totalStars: number;
  totalForks: number;
  contributedRepos: number;
  languageStats: LanguageStatsSummary;
  scores: DimensionScores;
}
```

### Extended Data

```typescript
interface GitHubExtendedData {
  version: string;
  fetchedAt: number;
  username: string;
  recentRepositories: RepositoryDetailData[];
  popularRepositories: RepositoryDetailData[];
  commits: CommitDetailData[];
  readmes: ReadmeDetailData[];
  techStackFiles: TechStackFileData[];
  timeStats: TimeStatsData;
  analysisResult?: ExpansionAnalysisResult;
}
```

## 🔐 Token Management

The `GitHubTokenManager` handles:

- Multiple token rotation to avoid rate limits
- Automatic failover on token exhaustion
- Rate limit tracking per token

```typescript
import { createTokenManager } from "@services/github";

const tokenManager = createTokenManager(c.env.GITHUB_TOKENS);
const token = tokenManager.getNextAvailableToken();
```

## 💾 Caching Strategy

Extended data uses a three-layer cache:

```
┌─────────────────────────────────────────────────┐
│               Three-Layer Cache                  │
├─────────────────┬───────────────────┬───────────┤
│   L1: KV Cache  │  L2: D1 Database  │ L3: API   │
│    (30 days)    │    (persistent)   │ (source)  │
└─────────────────┴───────────────────┴───────────┘
```

- **L1 KV Cache**: Fastest access, 30-day TTL
- **L2 Database**: Persistent storage with expiration tracking
- **L3 GitHub API**: Source of truth, rate-limited

## 📈 Score Calculation

Multi-dimension scoring for user contribution analysis:

```typescript
import { calculateMultiDimensionScores } from "@services/github";

const scores = calculateMultiDimensionScores(contributionData, accountAge);
// Returns: { commit, collaboration, influence, exploration, overall, grade }
```

## 🏗️ Architecture

All services use factory functions for Hono DI:

```
┌─────────────────────────────────────────────────────────────┐
│                     Hono Route Handler                       │
├─────────────────────────────────────────────────────────────┤
│  const service = createGitHubExtendedService(               │
│    c.env.DB,           // D1Database binding                │
│    c.env.KV,           // KVNamespace binding               │
│    c.env.GITHUB_TOKENS // Environment variable              │
│  );                                                          │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                  GitHubExtendedService                       │
├─────────────────────────────────────────────────────────────┤
│  - DrizzleD1Database (from d1Binding)                       │
│  - CacheManager (from kvBinding)                            │
│  - ExtendedFetchService (from githubTokens)                 │
└─────────────────────────────────────────────────────────────┘
```

## ✅ Design Principles

- **Dependency Injection**: All services receive dependencies via factory functions
- **Type Safety**: Full TypeScript coverage, no `any` types in public APIs
- **Fail Fast**: Early validation and clear error messages
- **Reuse First**: Shared token manager and cache utilities
- **Simple**: No backward compatibility layers or legacy code
