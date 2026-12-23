# API Reference

Paths below use the `/api` prefix. The [route registry](../../src/api/routes/index.ts) lists the endpoints mounted in Lean v4. Earlier v2 sections describe legacy functionality.

## Base URL

- **Development**: `http://localhost:8787/api`
- **Production**: `https://gitportrait.refined-x.workers.dev/api`

## Authentication

Most endpoints require authentication via Better Auth session cookies.
The session is managed automatically after GitHub OAuth login.

## Common Response Format

### Success Response

```json
{
  "success": true,
  "data": { ... },
  "message": "Optional success message"
}
```

### Error Response

```json
{
  "success": false,
  "error": "Error description",
  "message": "Optional details"
}
```

---

## Health Check

### GET /health

Check API server status.

**Response:**

```json
{
  "status": "ok",
  "timestamp": "2024-12-12T00:00:00.000Z"
}
```

---

## Authentication

### GET /auth/session

Get current user session.

**Response (authenticated):**

```json
{
  "user": {
    "id": "user_123",
    "name": "John Doe",
    "email": "john@example.com",
    "image": "https://avatars.githubusercontent.com/..."
  },
  "session": { ... }
}
```

### GET /auth/callback/github

GitHub OAuth callback endpoint. Handles OAuth code exchange.

**Query Parameters:**

- `code` - OAuth authorization code
- `state` - CSRF protection state

---

## GitHub Data

### GET /github/data

Get user's GitHub profile and contribution data.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "userData": {
      "commits": 1234,
      "contributedRepos": 56,
      "pullRequests": 78,
      "reviews": 90,
      "issues": 12,
      "totalStars": 345,
      "totalForks": 67,
      "followers": 89,
      "following": 10,
      "publicRepos": 45,
      "languageStats": {
        "topLanguages": [
          { "name": "TypeScript", "percentage": 45.5 },
          { "name": "JavaScript", "percentage": 30.2 }
        ],
        "totalLanguages": 8
      }
    },
    "multiDimensionScore": {
      "codeArchitect": { "score": 85, "percentage": 85 },
      "communityBuilder": { "score": 70, "percentage": 70 },
      "openSourcePioneer": { "score": 60, "percentage": 60 },
      "innovationExplorer": { "score": 75, "percentage": 75 },
      "overallScore": 72,
      "overallGrade": "A"
    }
  }
}
```

### GET /github/data/validity

Check data integrity for basic and extended GitHub data.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "basicData": { "exists": true, "valid": true, "updateStatus": "completed" },
    "extendedData": {
      "exists": true,
      "valid": true,
      "coreDataValid": true,
      "timeStatsValid": false,
      "timeStatsExists": false
    },
    "isComplete": false,
    "requiresRetry": true,
    "privateAccessStatus": "active"
  }
}
```

**`privateAccessStatus` values:** `active` | `disabled` | `needs_reauth` — mirrors Settings and the private-access gate. Does not return 412; use owner fetch routes to detect `needs_reauth` blocking.

### GET /github/extended

Get extended GitHub data for AI analysis. This includes detailed repository information, commit history, README content, tech stack files, and time statistics.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "version": "1.1.0",
    "fetchedAt": 1702339200000,
    "username": "johndoe",
    "recentRepositories": [
      {
        "name": "awesome-project",
        "fullName": "johndoe/awesome-project",
        "description": "An awesome project",
        "language": "TypeScript",
        "stargazersCount": 150,
        "forksCount": 25,
        "topics": ["react", "typescript"],
        "hasReadme": true,
        "readmeContent": "..."
      }
    ],
    "popularRepositories": [...],
    "commits": [
      {
        "sha": "abc123",
        "message": "feat: add new feature",
        "author": { "name": "John", "email": "...", "date": "..." },
        "repository": "johndoe/project"
      }
    ],
    "readmes": [...],
    "techStackFiles": [
      {
        "repository": "johndoe/project",
        "name": "package.json",
        "fileType": "package.json",
        "content": "base64-encoded-content"
      }
    ],
    "timeStats": [
      {
        "repository": "johndoe/project",
        "punchCard": [[0, 0, 5], ...],
        "commitActivity": [...],
        "codeFrequency": [[1700000000, 100, 20], ...],
        "contributors": []
      }
    ]
  },
  "metadata": {
    "processingTime": 150,
    "dataSize": {
      "recentRepositories": 5,
      "popularRepositories": 5,
      "commits": 200,
      "readmes": 10,
      "techStackFiles": 12,
      "timeStats": 5
    }
  }
}
```

**Error Response (202 - Processing):**

```json
{
  "success": false,
  "error": "Data is being processed. Please try again in a few moments.",
  "metadata": {
    "processingTime": 50,
    "status": {
      "exists": true,
      "expired": false,
      "needsUpdate": false,
      "updateStatus": "updating"
    }
  }
}
```

### POST /github/extended

Force update extended GitHub data. Can trigger immediate refresh of extended data.

**Authentication:** Required

**Request Body:**

```json
{
  "forceUpdate": true
}
```

**Response:**

```json
{
  "success": true,
  "message": "Data refresh completed successfully (forced update)",
  "status": {
    "exists": true,
    "expired": false,
    "needsUpdate": false,
    "lastFetchedAt": 1702339200000,
    "expiresAt": 1704931200000,
    "updateStatus": "completed"
  },
  "metadata": {
    "processingTime": 15432,
    "userId": "user_123",
    "timestamp": "2024-12-12T00:00:00.000Z",
    "updateMethod": "forced_synchronous",
    "forceUpdate": true
  }
}
```

### GET /github/extended/status

Check extended data processing status (lightweight endpoint).

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "status": {
    "exists": true,
    "expired": false,
    "needsUpdate": false,
    "lastFetchedAt": 1702339200000,
    "expiresAt": 1704931200000,
    "updateStatus": "completed",
    "valid": true,
    "coreDataValid": true,
    "timeStatsValid": true,
    "timeStatsExists": true,
    "timeStatsSummary": {
      "state": "ready",
      "behaviorReady": true,
      "activityReady": true,
      "commitOutputReady": true,
      "selectedRepos": ["owner/repo"],
      "repos": [
        {
          "repository": "owner/repo",
          "fetchStatus": "ok",
          "source": "commits",
          "capabilities": {
            "behavior": "ready",
            "activity": "ready",
            "commit_output": "ready"
          }
        }
      ]
    }
  }
}
```

**Note:** `timeStatsSummary` mirrors `checkExtendedDataStatus()` and is also returned by `GET /api/github/data/validity`. Capability fields (`behaviorReady`, `activityReady`, `commitOutputReady`, and per-repo `capabilities.commit_output`) power the Settings tiered status UI; legacy clients can ignore them and continue using `state` / `fetchStatus`.

During a multi-step time stats fetch, `GET /api/github/data/validity` also returns:

- `timeStatsFetchStatus`: `fetching` | `ready_continue` | `completed` | `failed`
- `timeStatsFetchProgress`: `{ current, total, currentRepo?, currentPhase?, currentEndpoint?, phase? }` (`currentEndpoint` mirrors `currentPhase` for legacy clients)
- `timeStatsActionRequired`: `"continue"` when the client should POST `/extended/time-stats` again

**Possible `updateStatus` values:**

- `pending` - Data needs to be fetched
- `updating` - Data fetch in progress
- `completed` - Data successfully fetched and stored
- `failed` - Data fetch failed (check `errorMessage`)

### POST /github/extended/time-stats

Manually trigger time statistics fetch (optional). Uses a **multi-step Portrait-style flow**: each HTTP request runs **one phase** per repository inside a single `waitUntil` window (~28s). The frontend polls `GET /github/data/validity` and re-POSTs to continue until complete or step budget exhausted.

**Phases (v1.2):** `punch_card` (stats) → `participation` (stats, sync) → `activity_commits` (REST list commits, author + since).

**Notes:**

- Per-repo `commitActivity` is built from REST commits, **not** `GET .../stats/commit_activity` (removed from production due to persistent HTTP 202).
- **Commit output** (`commit_output` / `commitOutputReady`) requires stored `participation.owner` with at least one commit week (from `GET .../stats/participation`, with 202 polling). `commitActivity` alone does **not** satisfy fetch readiness or Settings chips; production does **not** fetch `code_frequency` or synthesize participation from search commits.
- Legacy jobs with `commit_activity` normalize to `activity_commits`; legacy `contributors` / `code_frequency` phases normalize to `participation`.
- Aggregate `ready` requires at least one repo with **behavior + activity + commit_output**.

**Authentication:** Required

**Request Body:**

```json
{
  "force": false
}
```

**Response (Success — returns immediately):**

```json
{
  "success": true,
  "message": "已开始获取时间统计",
  "data": {
    "actionTaken": "new",
    "timeStatsFetchStatus": "fetching",
    "progress": {
      "current": 0,
      "total": 45,
      "currentRepo": "owner/repo1",
      "currentPhase": "punch_card",
      "currentEndpoint": "punch_card",
      "phase": "initial"
    },
    "mode": "full",
    "aggregateState": "ready"
  }
}
```

When `timeStatsFetchStatus` is `completed`, `aggregateState` reflects `timeStatsSummary.state` (`ready` | `partial` | `none`). Messages distinguish full success vs partial completion.

**`actionTaken` values:** `new` | `continued` | `in_progress` | `skipped` | `already_done`

**Validity fields during fetch:**

- `timeStatsFetchStatus`: `fetching` | `ready_continue` | `completed` | `failed`
- `timeStatsFetchProgress`: `{ current, total, currentRepo?, currentPhase?, currentEndpoint?, phase? }` (`currentEndpoint` mirrors `currentPhase` for legacy clients)
- `timeStatsActionRequired`: `"continue"` when the client should POST again (same endpoint, no `force`)

**Error Response (400):**

```json
{
  "success": false,
  "error": "核心扩展数据是必需的，请先获取核心扩展数据",
  "code": "TIME_STATS_CORE_REQUIRED"
}
```

**Notes:**

- Does **not** block until all repos finish; each step runs in `waitUntil`
- Does **not** modify core `updateStatus` on time-stats failure
- Updates `timeStatsData`, `timeStatsCount`, `timeStatsFetchedAt`, and `timeStatsSyncState.fetchJob`

---

## Profiles and soul readings

| Method and path | Behavior |
| --- | --- |
| `GET /profile/:username?locale=zh` | Returns profile data, the cached Chinese reading, latest public portrait and runtime limits. All profile routes use `zh` regardless of the requested locale. |
| `POST /profile/:username/soul/stream` | Accepts `locale` and `turnstileToken`. The event stream sends `status`, `done` or `error` records. |
| `GET /profile/:username/portrait/status` | Returns eligibility, owner status and the remaining personal and daily allowances. |
| `POST /profile/:username/portrait/generate` | Creates a free portrait for the authenticated owner after a reading is available. The request accepts `locale` and `turnstileToken`. |

See [profile routes](../../src/api/routes/profile.ts) and [response types](../../src/shared/types/profile.ts) for the complete contract.

## AI Analysis

> **实现文档：** [AI Analysis System Implementation](../implementation/ai-analysis-system.md)

### Analysis Result Formats

Historical shared cards can contain stored analysis results, including `project_type` and `tech_stack_list`:

**`project_type` Format:**

```json
{
  "name": "project_type",
  "value": "[\"web_application\", \"mobile_application\"]",
  "source": "extendedData.techStackFiles, languageStats (运行时计算)",
  "usedLLM": false,
  "metadata": {
    "status": "success",
    "dataCompleteness": 1
  }
}
```

- **Format**: JSON array string containing 1-2 project types
- **Computation**: Runtime calculation (not cached)
- **Status**: `"success"` | `"insufficient_signals"` | `"fallback"`

**`tech_stack_list` Format:**

```json
{
  "name": "tech_stack_list",
  "value": "[\"React\", \"TypeScript\", \"Node.js\", \"Vite\"]",
  "source": "extendedData.techStackFiles (运行时计算 + KV缓存)",
  "usedLLM": true,
  "metadata": {
    "dataCompleteness": 1
  }
}
```

- **Format**: JSON array string containing 3-8 core technologies
- **Computation**: Runtime calculation + KV cache (7 days TTL)
- **Cache**: Stored in KV with version dependency checks

**Note:** Both `project_type` and `tech_stack_list` are computed at runtime from `techStackFiles` using a rule engine. They are not stored in the database.

## AI Portrait (PRD-06)

### GET /ai/portrait/view/:id

This public endpoint streams an image from R2 for display on a profile or shared card. It accepts a portrait ID and requires no session.

**Path Parameters:**

- `id` - Portrait ID

**Response:** Image binary (PNG/JPEG)

**Response Headers:**

```
Content-Type: image/png | image/jpeg
Cache-Control: public, max-age=3600
```

**Error Responses:**

- `404` - Portrait not found or image not found
- `400` - Invalid image URL format
- `503` - R2 bucket not configured

### POST /ai/portrait/admin

Admin operations for portrait image cleanup. Requires `REFRESH_CACHE_TOKEN` for authorization.

**Authentication:** Required (via `refreshToken` in request body)

**Request Body:**

```json
{
  "action": "cleanup",
  "refreshToken": "your-admin-token",
  "cursor": "optional-pagination-cursor",
  "maxScanPerRun": 500,
  "batchDeleteSize": 100
}
```

**Actions:**

- `cleanup` - Clean up orphaned R2 image files (requires auth)
- `stats` - Get cleanup statistics (no auth required)
- `health_check` - Health check (no auth required)

**Response (cleanup):**

```json
{
  "success": true,
  "message": "Cleanup completed",
  "result": {
    "scanned": 1000,
    "deleted": 50,
    "errors": 0,
    "nextCursor": "cursor_xyz"
  }
}
```

**Response (stats):**

```json
{
  "success": true,
  "stats": {
    "r2Available": true,
    "cleanupEnabled": true,
    "defaultConfig": {
      "maxScanPerRun": 500,
      "batchDeleteSize": 100
    }
  },
  "timestamp": 1702339200000
}
```

**Error Responses:**

- `401` - Unauthorized (for protected actions)
- `400` - Unknown action
- `500` - Server error

**Related Documentation:**

- [AI Portrait System Implementation](../implementation/ai-portrait-system.md)

---

## PV Tracking (PRD-01)

### POST /pv/track

Track page views for share links. Fire-and-forget endpoint.

**Authentication:** Not required (public endpoint)

**Request Body:**

```json
{
  "token": "share_link_token"
}
```

**Response:**

```json
{
  "success": true
}
```

**Notes:**

- Silent failure - errors don't affect client
- Deduplication handled server-side
- Updates both daily and total PV counters

---

## Leaderboard

### GET /leaderboard/preview

Get public leaderboard preview for home page (PRD-03).

**Authentication:** Not required (public endpoint)

**Query Parameters:**

- `limit` (optional) - Number of entries (default: 10, max: 50)

**Response:**

```json
{
  "data": {
    "items": [
      {
        "username": "johndoe",
        "avatarUrl": "https://...",
        "rank": 1,
        "grade": "S",
        "shareUrl": "https://gitportrait.com/shared/abc123"
      }
    ]
  }
}
```

### GET /leaderboard/me

Get current user's rank (PRD-03).

**Authentication:** Required

**Response:**

```json
{
  "data": {
    "rank": 42,
    "grade": "A",
    "updatedAt": "2024-12-12T00:00:00.000Z"
  }
}
```

**Error Response (404 - No data):**

```json
{
  "error": "No contribution data found. Generate a card first to appear on the leaderboard."
}
```

**Error Response (404 - Opted out):**

```json
{
  "error": "You have opted out of the leaderboard. Enable visibility in Settings to see your rank."
}
```

### GET /leaderboard

Get ranked list of users by contribution score.

**Query Parameters:**

- `page` (optional) - Page number (default: 1)
- `limit` (optional) - Items per page (default: 50, max: 100)

**Response:**

```json
{
  "users": [
    {
      "id": "user_123",
      "login": "johndoe",
      "name": "John Doe",
      "avatarUrl": "https://...",
      "contributionScore": 9500,
      "rank": 1,
      "totalStars": 1000,
      "commits": 5000,
      "pullRequests": 200
    }
  ],
  "currentUser": {
    "rank": 42,
    "score": 3500
  },
  "pagination": {
    "currentPage": 1,
    "totalPages": 10,
    "totalUsers": 500,
    "hasNext": true,
    "hasPrev": false
  }
}
```

---

## Settings

Both `GET /settings` and `PUT /settings` require an authenticated session and return the same response shape.

### GET /settings

The first request creates default preferences if needed. A response may look like this.

```json
{
  "success": true,
  "data": {
    "leaderboardVisible": true,
    "locale": "zh",
    "includePrivateRepos": true,
    "privateAccessStatus": "needs_reauth",
    "dataVersionLabel": null,
    "lastUpdated": null,
    "updateStatus": null,
    "canRefresh": true,
    "nextRefreshAt": null
  }
}
```

The server derives `privateAccessStatus` from the preference and GitHub authorization. It can be `active`, `disabled` or `needs_reauth`. A manual GitHub data refresh starts a 24-hour wait. During that time `nextRefreshAt` gives the next allowed time in epoch milliseconds.

### PUT /settings

Send any subset of `leaderboardVisible`, `locale` and `includePrivateRepos`. The server always returns `zh` and rejects other locale values with HTTP 400. Changing private repository access invalidates the owner's public and private v4 profile cache entries.

```json
{
  "locale": "zh",
  "includePrivateRepos": false
}
```

## Share Links

Share links can be accessed via `/api/share` or `/api/share-links` (alias for compatibility).

### POST /share or /share/create

Create a shareable link for a Git Card.

**Authentication:** Required

**Request Body:**

```json
{
  "templateType": "contribute",
  "backgroundId": "abc123",
  "expiresIn": 2592000000,
  "forceUpdate": false
}
```

**Response:**

```json
{
  "shareLink": "https://gitportrait.com/shared/abc123xy",
  "linkToken": "abc123xy",
  "expiresAt": 1735689600000,
  "exists": false,
  "templateType": "contribute"
}
```

> **Note:** If a share link for the same template type already exists, it will be returned with `exists: true`.

### GET /share/:token or /share-links/:token

Get shared card data by token. Used by SharedCard page to render shared cards.

**Authentication:** Not required (public endpoint)

**Response:**

```json
{
  "userData": {
    "commits": 1234,
    "contributedRepos": 56,
    "pullRequests": 78,
    ...
  },
  "multiDimensionScore": { ... },
  "user": {
    "username": "johndoe",
    "displayName": "John Doe",
    "avatarUrl": "https://..."
  },
  "templateType": "contribute",
  "backgroundId": "abc123",
  "expiresAt": 1735689600000,
  "linkToken": "abc123xy"
}
```

### GET /share/links

List current user's share links.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "links": [
    {
      "id": "link_123",
      "linkToken": "abc123xy",
      "shareLink": "https://gitportrait.com/shared/abc123xy",
      "templateType": "contribute",
      "backgroundId": "bg_123",
      "expiresAt": 1735689600000,
      "createdAt": 1702339200000,
      "isActive": true
    }
  ],
  "totalCount": 5,
  "activeCount": 3
}
```

### GET /share/user/:userId

Get share links for a specific user (own links only).

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "links": [ ... ]
}
```

### GET /share/stats

Get share link statistics for current user including PV data (PRD-01).

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "totalPv": 1234,
    "topLinks": [
      { "linkId": "link_1", "linkToken": "abc123", "pvTotal": 500 },
      { "linkId": "link_2", "linkToken": "def456", "pvTotal": 300 },
      { "linkId": "link_3", "linkToken": "ghi789", "pvTotal": 200 }
    ],
    "links": [
      {
        "linkId": "link_1",
        "linkToken": "abc123",
        "templateType": "contribute",
        "pvTotal": 500,
        "expiresAt": 1735689600000,
        "isActive": true
      }
    ]
  }
}
```

### DELETE /share/:token

Delete (revoke) a share link.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "message": "Share link deleted successfully",
  "token": "abc123xy"
}
```

---

## Background Images

### GET /background

Get a random or specific background image. Returns image binary data.

**Authentication:** Not required (public endpoint)

**Query Parameters:**

- `backgroundId` (optional) - Specific background ID to fetch

**Response:** Image binary (SVG/JPEG/PNG)

**Response Headers:**

```
Content-Type: image/svg+xml | image/jpeg | image/png
Cache-Control: public, max-age=300
Image-Id: <generated-image-id>
```

**Example:**

```bash
# Get random background
curl /api/background

# Get specific background
curl /api/background?backgroundId=abc123
```

### GET /background/proxy

Development proxy for R2 images. Used when direct R2 access is not available.

**Query Parameters:**

- `imageId` - Image identifier
- `r2Url` - URL to proxy

### GET /background/presets

Get list of preset background themes.

**Response:**

```json
{
  "presets": [
    { "id": "gradient-1", "name": "Ocean Blue" },
    { "id": "gradient-2", "name": "Sunset Orange" },
    { "id": "gradient-3", "name": "Forest Green" },
    { "id": "gradient-4", "name": "Royal Purple" }
  ]
}
```

### GET /background/list

List user's uploaded background images.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "backgrounds": []
}
```

---

## Error Codes

### Standard HTTP Status Codes

| Status | Constant | Description | Common Scenarios |
| ------ | -------- | ----------- | ---------------- |
| 200    | `OK` | Success | Request completed successfully |
| 201    | `CREATED` | Created | Resource created successfully |
| 202    | `ACCEPTED` | Accepted | Request accepted, processing |
| 400    | `BAD_REQUEST` | Bad Request | Invalid parameters, missing required fields, validation errors |
| 401    | `UNAUTHORIZED` | Unauthorized | Authentication required, invalid session token |
| 403    | `FORBIDDEN` | Forbidden | Insufficient permissions, resource access denied |
| 404    | `NOT_FOUND` | Not Found | Resource doesn't exist, invalid ID |
| 409    | `CONFLICT` | Conflict | Resource already exists, concurrent modification |
| 410    | `GONE` | Gone | Resource expired, permanently unavailable |
| 412    | `PRECONDITION_FAILED` | Precondition Failed | Private repo access enabled but GitHub re-authorization required |
| 429    | `TOO_MANY_REQUESTS` | Too Many Requests | Rate limit exceeded, quota exhausted |
| 500    | `INTERNAL_SERVER_ERROR` | Internal Server Error | Unexpected server error, processing failure |
| 502    | Bad Gateway | Bad Gateway | Upstream service error (e.g., image generation service failed) |
| 503    | `SERVICE_UNAVAILABLE` | Service Unavailable | Service temporarily unavailable, R2 bucket not configured |

### Business Error Codes

Some endpoints return structured error responses with error codes:

| Error Code | HTTP Status | Description | Scenarios | Handling |
| ---------- | ---------- | ----------- | --------- | -------- |
| `CORE_DATA_REQUIRED` | 400 | Core data is required | Extended data endpoint called before core data exists | Fetch core data first via `/api/github/extended` |
| `ALREADY_EXISTS` | 409 | Resource already exists | Creating duplicate resource | Use existing resource or update instead |
| `GITHUB_API_ERROR` | 500/502 | GitHub API error | GitHub API request failed | Retry after delay, check GitHub status |
| `GITHUB_RATE_LIMIT` | 429 | GitHub API rate limit | GitHub API rate limit exceeded | Wait for rate limit reset |
| `GITHUB_NOT_FOUND` | 404 | GitHub resource not found | User or repository not found on GitHub | Verify GitHub username/repository |
| `GITHUB_UNAUTHORIZED` | 401 | GitHub authentication failed | Invalid or expired GitHub token | Re-authenticate with GitHub |
| `needs_reauth` | 412 | GitHub re-authorization required | `includePrivateRepos` enabled but OAuth token lacks `repo` scope | Re-sign in with GitHub (Settings re-auth link) |
| `AUTH_REQUIRED` | 401 | Authentication required | Endpoint requires authentication | Sign in via GitHub OAuth |
| `AUTH_INVALID` | 401 | Invalid authentication | Session token invalid or expired | Re-authenticate |
| `AUTH_EXPIRED` | 401 | Authentication expired | Session expired | Re-authenticate |
| `AUTH_INSUFFICIENT_PERMISSIONS` | 403 | Insufficient permissions | User lacks required permissions | Check ownership and access permissions |
| `VALIDATION_ERROR` | 400 | Validation failed | Request data validation failed | Check request format and required fields |
| `INVALID_INPUT` | 400 | Invalid input | Invalid parameter value | Verify parameter format and constraints |
| `MISSING_REQUIRED_FIELD` | 400 | Missing required field | Required field not provided | Include all required fields |
| `DB_CONNECTION_ERROR` | 500 | Database connection error | D1 database connection failed | Retry request, check database status |
| `DB_QUERY_ERROR` | 500 | Database query error | Database query execution failed | Check query parameters, retry |
| `DB_TRANSACTION_ERROR` | 500 | Database transaction error | Transaction rollback or failure | Retry operation |
| `EXTERNAL_SERVICE_ERROR` | 502/503 | External service error | Upstream service error | Retry after delay, check service status |
| `SERVICE_UNAVAILABLE` | 503 | Service unavailable | Required service (R2, KV) not configured | Check environment configuration |
| `TIMEOUT_ERROR` | 504 | Request timeout | Request exceeded timeout limit | Retry with longer timeout or reduce payload |

### Error Response Format

**Standard Error Response:**

```json
{
  "error": "Error message description"
}
```

**Structured Error Response (with success wrapper):**

```json
{
  "success": false,
  "error": "Error message description",
  "code": "ERROR_CODE"
}
```

**Example Error Responses:**

```json
// 400 - Bad Request
{
  "error": "portraitId is required when source is 'portraitId'"
}

// 401 - Unauthorized
{
  "error": "Unauthorized"
}

// 404 - Not Found
{
  "error": "Portrait not found"
}

// 410 - Gone
{
  "error": "Share link has expired"
}

// 429 - Too Many Requests
{
  "success": false,
  "error": "You can refresh your GitHub data once per day."
}

// 400 - Core Data Required
{
  "success": false,
  "error": "核心扩展数据是必需的，请先获取核心扩展数据",
  "code": "CORE_DATA_REQUIRED"
}

// 412 - Private access needs re-authorization
{
  "success": false,
  "code": "needs_reauth",
  "privateAccessStatus": "needs_reauth",
  "message": "GitHub re-authorization required for private repository access"
}
```

### Error handling

- Prompt unauthenticated owners to sign in when a protected endpoint returns HTTP 401.
- Show the server's eligibility message when portrait generation is unavailable. Query the portrait status endpoint again before retrying.
- On HTTP 429, respect the wait period and keep the current profile visible.

## Rate Limiting

API requests are rate limited per IP address:

- **Anonymous**: 60 requests/minute
- **Authenticated**: 300 requests/minute

Rate limit headers are included in responses:

- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`
