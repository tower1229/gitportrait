# GitHub Integration

GitPortrait integrates with the GitHub API to fetch user profile data, repositories, and contribution statistics.

> **相关文档：** [Data Flow](../architecture/data-flow.md) | [Backend Architecture](../architecture/backend.md) | [Database Schema](../architecture/database-schema.md)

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

### POST /api/github/data

Force refresh user's GitHub data (Pro users only, consumes quota):

- Updates both basic data and extended data
- Basic data is updated synchronously
- Extended data is updated asynchronously in the background (to avoid Cloudflare Worker 30s timeout)
- Only one quota check is performed for both data types

```typescript
// Response
{
  success: true,
  message: "基础数据更新成功，扩展数据正在后台更新",
  data: {
    // Complete user data with dataVersionLabel
    userData: UserData,
    multiDimensionScore: MultiDimensionScore,
    dataVersionLabel: string
  },
  metadata: {
    processingTime: number,
    extendedDataUpdated: "pending" | "completed" | "failed",
    extendedDataMessage: string
  }
}
```

### GET /api/github/data/validity

Checks data integrity for both basic and extended data:

```typescript
// Response
{
  success: true,
  data: {
    basicData: {
      exists: boolean,
      valid: boolean,
      updateStatus?: string,
      issues?: string[]
    },
    extendedData: {
      exists: boolean,
      valid: boolean, // Backward compatible: checks core data only
      updateStatus?: string,
      issues?: string[],
      // New fields for time stats separation
      coreDataValid?: boolean, // Core data (steps 1-4) validity
      timeStatsValid?: boolean, // Time statistics validity
      timeStatsExists?: boolean, // Whether time statistics data exists
      timeStatsFetchedAt?: number,
      timeStatsSummary?: TimeStatsSummary,
      // Multi-step fetch progress (from timeStatsSyncState.fetchJob)
      timeStatsFetchStatus?: "fetching" | "ready_continue" | "completed" | "failed",
      timeStatsFetchProgress?: { current: number; total: number; currentRepo?: string },
      timeStatsActionRequired?: "continue",
      errorMessage?: string
    },
    isComplete: boolean, // basicData.valid && extendedData.valid
    requiresRetry: boolean, // !isComplete
    privateAccessStatus: "active" | "disabled" | "needs_reauth"
  }
}
```

### POST /api/github/extended/time-stats

Manually trigger time statistics fetch (optional). **Multi-step flow**: each request fetches one repo in `waitUntil` (~28s). Unified POST auto-routes trigger/continue via `timeStatsSyncState.fetchJob`.

**Authentication:** Required

**Response:**

```typescript
{
  success: true,
  message: string,
  data: {
    actionTaken: "new" | "continued" | "in_progress" | "skipped" | "already_done",
    timeStatsFetchStatus: "fetching" | "ready_continue" | "completed" | "failed" | "idle",
    progress?: { current: number; total: number; currentRepo?: string },
    mode?: "full" | "incremental",
    skipped?: boolean,
    skippedReason?: string
  }
}
```

**Error Responses:**

- `400 TIME_STATS_CORE_REQUIRED`: Core extended data is required first
- `500 TIME_STATS_TIMEOUT`: Single-repo step exceeded 28s

**Note:** Frontend polls `/api/github/data/validity` for `timeStatsActionRequired: "continue"` and re-POSTs the same endpoint. Time stats failures do not set core `updateStatus` to `failed`.

### POST /api/github/data/retry

Free retry for incomplete data (no quota consumed, available to all users):

- Only repairs data that is invalid (`valid === false`)
- Returns 400 error if data is already complete (prevents abuse)
- Does not consume refresh quota

```typescript
// Request
{
  fixBasicData?: boolean, // Optional: specify which data to fix
  fixExtendedData?: boolean
}

// Response
{
  success: true,
  message: "Data retry completed",
  data: {
    basicDataFixed: boolean,
    extendedDataFixed: boolean,
    beforeFix: {
      basicDataValid: boolean,
      extendedDataValid: boolean,
      basicDataIssues?: string[],
      extendedDataIssues?: string[]
    },
    afterFix: {
      basicDataValid: boolean,
      extendedDataValid: boolean
    }
  },
  metadata: {
    processingTime: number
  }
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

### Extended Data (V5)

Extended data provides detailed information for AI analysis and advanced features. **Note:** Time statistics (`timeStats`) are now optional and fetched separately to avoid Cloudflare Worker timeout issues.

```typescript
interface GitHubExtendedData {
  // Metadata
  version: string; // Data format version (e.g., "1.1.0")
  fetchedAt: number; // Timestamp when data was fetched
  username: string; // GitHub username

  // Repository Details
  recentRepositories: RepositoryDetailData[]; // Recently updated repos (max 5)
  popularRepositories: RepositoryDetailData[]; // Most starred repos (max 5)

  // Contribution Details
  commits: CommitDetailData[]; // Recent commits (max 200)
  readmes: ReadmeDetailData[]; // Repository README contents
  techStackFiles: TechStackFileData[]; // package.json, Cargo.toml, etc.
  timeStats: TimeStatsData[]; // Commit time distribution (optional, fetched separately)
}
```

**Data Fetching Strategy:**

- **Core Data (Auto-fetched)**: Steps 1-4 (repositories, commits, READMEs, tech stack files) - automatically fetched when user refreshes basic data
- **Time Statistics (Optional)**: Step 5 - manually triggered by user in Settings page to enhance AI analysis accuracy

interface RepositoryDetailData {
  name: string;
  fullName: string;
  description: string;
  language: string;
  stargazersCount: number;
  forksCount: number;
  topics: string[];
  hasReadme: boolean;
  readmeContent?: string;
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
}

interface CommitDetailData {
  sha: string;
  message: string;
  author: { name: string; email: string; date: string };
  committer: { name: string; email: string; date: string };
  repository: string;
}

interface TechStackFileData {
  repository: string;
  name: string;
  fileType: TechStackFileType; // 'package.json', 'Cargo.toml', etc.
  content: string; // Base64 encoded
  size: number;
}

interface TimeStatsData {
  repository: string;
  punchCard: [number, number, number][]; // [day, hour, commits]
  commitActivity: CommitActivityWeek[];
  codeFrequency: [number, number, number][]; // [unixWeek, additions, deletions]
  contributors: ContributorStats[]; // legacy; new fetch uses code_frequency
}
```

### Extended Data Status

```typescript
interface ExtendedDataStatusInfo {
  exists: boolean; // Data record exists
  expired: boolean; // Data has expired (>30 days)
  needsUpdate: boolean; // Data should be refreshed
  lastFetchedAt?: number; // Last successful fetch timestamp
  expiresAt?: number; // When data expires
  updateStatus?: ExtendedDataStatus; // 'pending' | 'updating' | 'completed' | 'failed'
  valid?: boolean; // Data integrity (backward compatible: checks core data only)
  issues?: string[]; // Specific data issues found

  // New fields for time stats separation
  coreDataValid?: boolean; // Core data (steps 1-4) validity
  timeStatsValid?: boolean; // Time statistics validity
  timeStatsExists?: boolean; // Whether time statistics data exists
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

GitPortrait uses a three-layer caching architecture for optimal performance:

```
┌─────────────────────────────────────────────────────────────┐
│                    Three-Layer Cache                        │
├─────────────────┬───────────────────┬─────────────────────-─┤
│   L1: KV Cache  │  L2: D1 Database  │  L3: GitHub API       │
│   (Edge, Fast)  │  (Persistent)     │  (Source of Truth)    │
│   TTL: 30 days  │  Expiry: 30 days  │  Rate Limited         │
└─────────────────┴───────────────────┴───────────────────────┘
```

### KV Cache (L1 - Edge)

```typescript
// Cache key format
`vk-cache:github_extended:${userId}`; // Extended data

// Configuration (src/shared/constants/github-extended-cache.ts)
export const KV_EXTENDED_CACHE_CONFIG = {
  TTL_SECONDS: 30 * 24 * 60 * 60, // 30 days
  KEY_PREFIX: "github_extended:",
};
```

### D1 Database (L2 - Persistent)

```sql
-- Extended data stored in github_extended_datas table
CREATE TABLE github_extended_datas (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),

  -- JSON-encoded extended data fields
  recent_repositories_data TEXT,
  popular_repositories_data TEXT,
  commits_data TEXT,
  readme_data TEXT,
  tech_stack_files_data TEXT,
  time_stats_data TEXT,

  -- Metadata
  data_version TEXT DEFAULT '1.0.0',
  fetched_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  update_status TEXT DEFAULT 'pending',
  error_message TEXT,

  -- Statistics
  repositories_count INTEGER DEFAULT 0,
  commits_count INTEGER DEFAULT 0,

  -- Timestamps
  created_at INTEGER,
  updated_at INTEGER
);
```

### Cache Flow

```typescript
// Reading data:
async function getExtendedData(userId: string) {
  // 1. Try L1 (KV Cache)
  const cached = await kvCache.get(userId);
  if (cached) return cached;

  // 2. Try L2 (Database)
  const dbData = await db.getExtendedDataFromDb(userId);
  if (dbData && !isExpired(dbData.expiresAt)) {
    // Async write to L1
    kvCache.setAsync(userId, dbData);
    return dbData;
  }

  // 3. Fetch from L3 (GitHub API)
  const freshData = await fetchFromGitHub(userId);
  await saveToDatabase(userId, freshData);
  kvCache.setAsync(userId, freshData);
  return freshData;
}
```

## Service Architecture

### Extended Data Service

The `GitHubExtendedService` provides a unified interface for extended data management:

```typescript
// src/services/github/extended-service.ts
import { createGitHubExtendedService } from "@services/github";

// In Hono routes:
github.get("/extended", authMiddleware, async (c) => {
  const extendedService = createGitHubExtendedService(
    c.env.DB, // D1 database binding
    c.env.KV, // KV namespace binding
    c.env.GITHUB_TOKENS // GitHub tokens
  );

  const data = await extendedService.getExtendedData(user.id);
  return c.json({ success: true, data });
});
```

### Key Methods

| Method                            | Description                                |
| --------------------------------- | ------------------------------------------ |
| `checkExtendedDataStatus(userId)` | Check if extended data exists and is valid (returns coreDataValid, timeStatsValid, timeStatsExists) |
| `getExtendedData(userId)`         | Get extended data (waits if updating)      |
| `fetchTimeStatsData(userId)`      | Fetch time statistics from saved core data |
| `updateTimeStatsData(userId)`     | Update and save time statistics separately |
| `silentCheckAndUpdate(userId)`    | Check and update if needed (non-blocking, only core data) |
| `forceUpdateExtendedData(userId)` | Force refresh regardless of status (only core data) |
| `invalidateUserCaches(userId)`    | Clear all caches for user                  |

## Data Completeness & Status Management

### Independent Data Tracking

GitPortrait tracks basic data and extended data **independently**, allowing partial updates:

```
┌─────────────────────────────────────────────────────────────┐
│               Data Completeness Matrix                       │
├───────────────┬────────────────────┬────────────────────────┤
│   Data Type   │   Storage Table    │   Status Check         │
├───────────────┼────────────────────┼────────────────────────┤
│ Basic Data    │ contribute_datas   │ checkDataStatus()      │
│ Extended Data │ github_extended_datas │ checkExtendedDataStatus() │
└───────────────┴────────────────────┴────────────────────────┘
```

### Status Fields

Both tables include an `updateStatus` field for request deduplication:

```sql
-- Status values
'pending'   -- Initial state, needs data fetch
'updating'  -- Currently fetching data (prevents duplicates)
'completed' -- Data fetch successful
'failed'    -- Data fetch failed (will retry on next request)
```

### Status Check Logic

```typescript
// Basic data status check
interface DataStatus {
  exists: boolean;        // Record exists in database
  expired: boolean;       // Data older than TTL (30 days)
  needsUpdate: boolean;   // expired || failed
  updateStatus?: 'pending' | 'updating' | 'completed' | 'failed';
  valid?: boolean;        // Data integrity check (key fields complete)
  issues?: string[];      // Specific data issues found
}

// Extended data status check
interface ExtendedDataStatus {
  exists: boolean;
  expired: boolean;
  needsUpdate: boolean;   // expired || failed || pending
  lastFetchedAt?: number;
  expiresAt?: number;
  updateStatus?: ExtendedDataStatus;
  valid?: boolean;        // Data integrity check (key fields complete)
  issues?: string[];      // Specific data issues found
}
```

### Data Integrity Validation

Both `checkDataStatus()` and `checkExtendedDataStatus()` methods now include comprehensive field validation:

**Basic Data Validation:**
- Checks `login` field is not empty
- Validates numeric fields (`commits`, `pullRequests`, `issues`, `reviews`) are not null
- Verifies `languageStats` JSON can be parsed (if present)
- Returns `valid: true` only if `updateStatus === "completed"` and all key fields are valid

**Extended Data Validation:**
- **Core Data Fields** (required):
  - `recentRepositoriesData`
  - `popularRepositoriesData`
  - `commitsData`
  - `readmeData`
  - `techStackFilesData`
- **Time Statistics Field** (optional):
  - `timeStatsData` - checked separately, does not affect core data validity
- Returns `coreDataValid: true` only if `updateStatus === "completed"` and all core fields are valid
- Returns `timeStatsValid: true` only if stored time stats pass aggregate validation (`isTimeStatsAggregateValid`: at least one repo with contributor weeks and `fetchStatus === "ok"`)
- Returns `timeStatsSummary` with per-repo `fetchStatus` for Settings preview
- Returns `valid: true` (backward compatible) only if core data is valid

**Note:** Data integrity checks do not validate expiration time, as automatic refresh mechanisms handle data freshness.

### Request Deduplication

When multiple requests arrive simultaneously:

```typescript
// In UserDataService
async getUserCompleteData(userId: string) {
  const status = await this.checkDataStatus(userId);

  // If already updating, wait for completion instead of duplicate fetch
  if (status.updateStatus === 'updating') {
    return await this.waitForCompletion(userId, 30000);
  }

  // Mark as updating before fetch
  if (status.needsUpdate) {
    await this.markAsUpdating(userId);
    // ... fetch data ...
  }
}
```

### Scenarios

| Scenario                          | Basic Data | Extended Data (Core) | Time Stats | Action on Login        |
| --------------------------------- | ---------- | -------------------- | ---------- | ---------------------- |
| New user (first login)            | Missing    | Missing              | Missing    | Fetch basic + core ext |
| Returning user (data fresh)       | Exists     | Exists               | Optional   | Skip all              |
| Returning user (data expired)     | Expired    | Expired              | Preserved  | Refresh basic + core  |
| Code update (extended added)      | Exists     | Missing              | Missing    | Skip basic, fetch core |
| Partial failure                   | Exists     | Failed               | Preserved  | Skip basic, retry core |
| User wants enhanced analysis      | Exists     | Exists               | Missing    | Manual fetch time stats|

### Extended Fetch Service

The `ExtendedFetchService` handles actual GitHub API calls:

```typescript
// src/services/github/extended-fetch.ts
const fetchService = createExtendedFetchService(githubTokens);

// Fetches core data (steps 1-4):
// - Repository details (recent + popular)
// - Commit history via Search API
// - README content
// - Tech stack files (package.json, etc.)
// Note: timeStats is now empty array, fetched separately
const extendedData = await fetchService.fetchExtendedGitHubData(
  username,
  repositories
);

// Fetch time statistics separately (optional):
// - Requires core data to exist first
// - Fetches from saved recentRepositoriesData
const timeStats = await fetchService.fetchTimeStats(username, repos);
```

### Data Flow

```
User Request → API Route → GitHubExtendedService
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
              Check Cache    Check Database    Check Status
                    │               │               │
                    └───────────────┴───────────────┘
                                    │
                            Data Available?
                          /                 \
                        Yes                  No
                         │                    │
                    Return Data        Trigger Update
                                              │
                                    ExtendedFetchService
                                              │
                                       GitHub API
                                              │
                                    Save to Database
                                              │
                                    Update KV Cache
                                              │
                                     Return Data
```

## Private Repository Access

When a user enables **Include private repositories** in Settings, owner-scoped GitHub fetches use the user's OAuth token—not the shared `GITHUB_TOKENS` PAT pool.

### User OAuth Token Path

Owner data routes resolve a per-user fetch context via `createGitHubFetchContext()`:

```typescript
// src/services/github/github-fetch-context.ts
const tokenContext = await getUserGitHubTokenContext(env.DB, env, userId);
const apiClient = createUserGitHubApiClient(tokenContext.accessToken, userId, env.KV);
```

- **Owner fetches** (dashboard, refresh, extended data, analysis trigger): user OAuth token via `UserGitHubTokenService` (`getUserGitHubTokenContext`)
- **PAT pool** (`GITHUB_TOKENS`): deprecated for owner fetches; retained for public username lookup and tests via `createPatGitHubFetchContext()`

Tokens are decrypted at use time, refreshed proactively when `accessTokenExpiresAt` is within 5 minutes, and encrypted at rest (see [Auth System](./auth-system.md)).

### Repository List: GET /user/repos

When `includePrivateRepos` is enabled, repo lists come from the authenticated-user endpoint with pagination and affiliation filtering:

```typescript
// src/services/github/github-repo-list.ts
const url =
  `https://api.github.com/user/repos?per_page=100&page=${page}` +
  `&sort=pushed&visibility=all&affiliation=${encodeURIComponent("owner,collaborator,organization_member")}`;
```

When private access is disabled, the same endpoint is called with `visibility=public`, falling back to `GET /users/:username/repos` if the authenticated call fails.

### Private Access Gate and HTTP 412

`PrivateAccessGate` evaluates `user_settings.include_private_repos` against the GitHub account's `repo` scope. Owner routes call `assertOwnerDataAccess()` before fetching; status `needs_reauth` returns **412 Precondition Failed**:

```typescript
// Response shape (src/api/utils/response.ts)
{
  success: false,
  code: "needs_reauth",
  privateAccessStatus: "needs_reauth",
  message: "GitHub re-authorization required for private repository access"
}
```

| `privateAccessStatus` | Meaning |
| --------------------- | ------- |
| `disabled` | User has not enabled private repo inclusion |
| `active` | Setting enabled and GitHub account has `repo` scope |
| `needs_reauth` | Setting enabled but token missing `repo` scope → owner routes return 412 |

Affected owner routes include `GET/POST /api/github/data`, extended fetch routes, analysis trigger, and share create (when private access is enabled).

### UserGitHubRateLimiter

Per-user GitHub API consumption is tracked in KV to protect shared quota:

| Class | Limit | Window | Applies to |
| ----- | ----- | ------ | ---------- |
| `core` | 4,800 | 1 hour | Most REST endpoints |
| `search` | 30 | 1 minute | URLs containing `/search/` |

`GitHubApiClient.fetchWithAuth()` calls `UserGitHubRateLimiter.consume(userId, endpointClass)` before each request. When exceeded, it throws `GitHubRateLimitExceededError` with `retryAfterMs`.

### Share Response Sanitizer

Share GET responses pass through `sanitizeShareResponse()` before returning to clients. Repository names in `languageStats.languages[].repos` (and `primaryLanguage.repos`) are stripped; aggregate counts may still reflect private-repo activity. See PRD privacy table: share surfaces hide repo names/code but may include private-inclusive numbers.

## Token Management

GitHub OAuth access tokens for owner fetches are stored encrypted in the Better Auth `account` table and loaded via `getUserGitHubTokenContext()` (see [Private Repository Access](#private-repository-access) above). The legacy PAT pool (`GITHUB_TOKENS`) is not used on the owner fetch path.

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

## Repository Architecture Analysis

### Runtime Computation Mechanism

Repository architecture analysis results are computed at runtime, not stored in the database:

```typescript
// Architecture analysis flow
techStackFiles → File Parsers → Rule Engine → Architecture Signals
                                                      ↓
                                    Analysis Computation Service
                                                      ↓
                                    project_type (runtime, no cache)
                                    tech_stack_list (runtime + KV cache)
```

**Key Components:**

1. **File Parsers** (`src/services/github/architecture/parsers/`)
   - Parse `package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`
   - Extract dependencies, devDependencies, scripts, file paths

2. **Rule Engine** (`src/services/github/architecture/rule-engine.ts`)
   - Load rules from `src/shared/config/rules.json`
   - Match rules against parsed files
   - Generate architecture signals with categories

3. **Repository Analysis Service** (`src/services/github/architecture/repository-analysis-service.ts`)
   - Analyze individual repositories
   - Batch parallel analysis for multiple repositories
   - Returns `RuleEngineResult` with signals and evidence

4. **Analysis Computation Service** (`src/services/github/architecture/analysis-computation-service.ts`)
   - `getProjectType()`: Runtime computation, no caching
   - `getTechStack()`: Runtime computation + KV caching (7 days TTL)

### KV Cache for Analysis Results

**Cache Strategy:**

- **`tech_stack_list`**: Cached in KV (involves LLM calls, expensive)
- **`project_type`**: Not cached (pure algorithm, fast computation)

**Cache Structure:**

```typescript
interface AnalysisCacheData {
  techStackList: string[]; // Only tech_stack_list is cached
  extendedDataVersion: string; // Data version dependency
  analysisVersion: string; // Analysis logic version
  expiresAt: number; // Expiration timestamp
}
```

**Cache Key Format:**

```
analysis_result:{userId}:{extendedDataVersion}
```

**Version Dependency Check:**

- Cache is invalidated if `extendedDataVersion` or `analysisVersion` mismatch
- Cache is invalidated if expired (`expiresAt` check)
- Automatic cache deletion on version mismatch

**Configuration:**

```typescript
// src/shared/constants/analysis-cache.ts
export const ANALYSIS_CACHE_CONFIG = {
  KEY_PREFIX: "analysis_result:",
  TTL_SECONDS: 604800, // 7 days
};
```

### Analysis Result Formats

**`project_type` Format:**

```typescript
// New format: string[] (Top 2 project types)
["web_application", "mobile_application"]

// Status: "success" | "insufficient_signals" | "fallback"
```

**`tech_stack_list` Format:**

```typescript
// New format: string[] (3-8 core technologies)
["React", "TypeScript", "Node.js", "Vite"]
```

Both formats are returned as JSON strings in the analysis results, compatible with existing frontend code.

## Related Documentation

- [Backend Architecture](../architecture/backend.md)
- [Data Flow](../architecture/data-flow.md)
- [API Reference](../api/api-reference.md)
- [Extended Data Time Stats Split](./extended-data-time-stats-split.md) - Time statistics as optional data
- [Repository Architecture Analysis PRD](../prd/repository-architecture-storage-and-analysis-prd.md)
