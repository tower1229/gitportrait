# GitHub Integration

GitPortrait integrates with the GitHub API to fetch user profile data, repositories, and contribution statistics.

## Overview

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Client Hooks  │────▶│  Worker APIs    │────▶│   GitHub API    │
│  useGithubData  │     │ /api/github/*   │     │  api.github.com │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                               │
                               ▼
                        ┌─────────────────┐
                        │  Cache Layer    │
                        │  (KV + D1)      │
                        └─────────────────┘
```

## Authentication

GitHub OAuth is handled by Better Auth:

```typescript
// src/auth/index.ts
export function createAuth(env: Bindings) {
  return betterAuth({
    socialProviders: {
      github: {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
        scope: ["read:user", "user:email", "repo"],
      },
    },
  });
}
```

### Required Scopes

| Scope        | Purpose                                  |
| ------------ | ---------------------------------------- |
| `read:user`  | User profile data                        |
| `user:email` | Email address                            |
| `repo`       | Repository data (for private repo stats) |

## API Endpoints

### GET /api/github/data

Fetches basic GitHub profile data:

```typescript
// Response
{
  success: true,
  data: {
    login: "username",
    name: "Display Name",
    avatarUrl: "https://...",
    bio: "Developer bio",
    company: "@company",
    location: "City, Country",
    publicRepos: 42,
    followers: 100,
    following: 50,
    createdAt: "2015-01-01T00:00:00Z",
    contributions: 1234,
    score: 85.5
  }
}
```

### POST /api/github/extended

Triggers background fetch of extended data:

```typescript
// Request
{ "forceRefresh": false }

// Response
{ "success": true, "message": "Extended data fetch triggered" }
```

### GET /api/github/extended/status

Checks extended data status:

```typescript
// Response
{
  success: true,
  status: "ready" | "pending" | "error",
  data: { /* extended data if ready */ }
}
```

## Data Structure

### Basic Profile Data

```typescript
interface GitHubProfile {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  email: string | null;
  publicRepos: number;
  followers: number;
  following: number;
  createdAt: string;
}
```

### Extended Data

```typescript
interface GitHubExtendedData {
  // Repository statistics
  totalStars: number;
  totalForks: number;
  topLanguages: Array<{ name: string; bytes: number; percentage: number }>;

  // Contribution data
  contributionCalendar: {
    totalContributions: number;
    weeks: Array<{
      contributionDays: Array<{
        date: string;
        contributionCount: number;
        contributionLevel: string;
      }>;
    }>;
  };

  // Calculated scores
  scores: {
    overall: number;
    activity: number;
    influence: number;
    consistency: number;
    diversity: number;
    quality: number;
  };
}
```

## Client-Side Usage

### useGithubData Hook

```typescript
import { useGithubData } from "@/hooks/use-github-data";

function ProfileCard() {
  const { data, error, isLoading, refresh } = useGithubData();

  if (isLoading) return <Loading />;
  if (error) return <Error message={error} />;

  return (
    <div>
      <img src={data.avatarUrl} alt={data.name} />
      <h2>{data.name}</h2>
      <p>{data.bio}</p>
    </div>
  );
}
```

### useExtendedData Hook

```typescript
import {
  useExtendedData,
  useAutoTriggerExtendedData,
} from "@/hooks/use-extended-data";

function Dashboard() {
  // Auto-trigger extended data fetch on login
  useAutoTriggerExtendedData();

  const { data, status, isLoading } = useExtendedData();

  if (status === "pending") {
    return <div>Fetching extended data...</div>;
  }

  return <LanguageChart languages={data.topLanguages} />;
}
```

## Caching Strategy

### KV Cache (Edge)

```typescript
// Cache key format
`github:user:${userId}` // Basic profile
`github:extended:${userId}` // Extended data
`github:repos:${userId}`; // Repository list

// TTL
const CACHE_TTL = 3600; // 1 hour
```

### D1 Database (Persistent)

```sql
-- User data stored for historical comparison
CREATE TABLE user_github_data (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES user(id),
  login TEXT,
  data JSON,
  extended_data JSON,
  fetched_at INTEGER,
  updated_at INTEGER
);
```

## Token Management

GitHub access tokens are managed securely:

```typescript
// src/services/github/token-manager.ts
export async function getGitHubToken(
  db: DrizzleD1Database,
  userId: string
): Promise<string | null> {
  // Fetch from account table (stored by Better Auth)
  const account = await db.query.account.findFirst({
    where: eq(account.userId, userId),
    columns: { accessToken: true },
  });

  return account?.accessToken ?? null;
}
```

## Rate Limiting

GitHub API has rate limits:

| Type          | Limit        | Window |
| ------------- | ------------ | ------ |
| Authenticated | 5,000        | 1 hour |
| GraphQL       | 5,000 points | 1 hour |

### Handling Rate Limits

```typescript
async function fetchWithRateLimit(url: string, token: string) {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  const remaining = response.headers.get("X-RateLimit-Remaining");
  const reset = response.headers.get("X-RateLimit-Reset");

  if (response.status === 403 && remaining === "0") {
    const resetTime = new Date(parseInt(reset!) * 1000);
    throw new Error(`Rate limited until ${resetTime.toISOString()}`);
  }

  return response.json();
}
```

## Error Handling

```typescript
// API error response format
{
  success: false,
  error: "GitHub API error: Not Found",
  code: "GITHUB_ERROR"
}

// Common error codes
const ErrorCodes = {
  GITHUB_ERROR: "GitHub API returned an error",
  RATE_LIMITED: "Rate limit exceeded",
  TOKEN_EXPIRED: "GitHub token expired",
  NOT_FOUND: "User not found",
};
```

## Contribution Calendar

Fetches contribution data using GitHub GraphQL API:

```graphql
query {
  user(login: $username) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
```

## Score Calculation

User scores are calculated based on multiple factors:

```typescript
interface ScoreWeights {
  stars: 0.2; // Repository stars
  followers: 0.15; // Follower count
  contributions: 0.25; // Contribution activity
  consistency: 0.2; // Regular commits
  diversity: 0.2; // Language diversity
}

function calculateScore(data: GitHubExtendedData): number {
  // Normalized score from 0-100
  return (
    normalizeStars(data.totalStars) * 0.2 +
    normalizeFollowers(data.followers) * 0.15 +
    normalizeContributions(data.contributions) * 0.25 +
    calculateConsistency(data.contributionCalendar) * 0.2 +
    calculateDiversity(data.topLanguages) * 0.2
  );
}
```

## Related Documentation

- [Backend Architecture](../architecture/backend.md)
- [Data Flow](../architecture/data-flow.md)
- [API Reference](../api/api-reference.md)
