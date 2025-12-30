# API Reference

GitPortrait v2 API documentation. All endpoints are prefixed with `/api`.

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
        "contributors": [...]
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
    "timeStatsExists": true
  }
}
```

**Possible `updateStatus` values:**

- `pending` - Data needs to be fetched
- `updating` - Data fetch in progress
- `completed` - Data successfully fetched and stored
- `failed` - Data fetch failed (check `errorMessage`)

### POST /github/extended/time-stats

Manually trigger time statistics data fetch (optional enhancement). This endpoint fetches time statistics separately to avoid timeout issues with core data fetch.

**Authentication:** Required

**Request Body:**

```json
{
  "force": false  // Optional: Force update even if data exists
}
```

**Response (Success):**

Returns detailed update result with one of three modes:

**Mode: Skipped** (data is up-to-date):

```json
{
  "success": true,
  "message": "数据较新，已跳过更新",
  "data": {
    "mode": "skipped",
    "skipped": true,
    "skippedReason": "Data is up-to-date",
    "newReposCount": 0,
    "totalReposCount": 5
  }
}
```

**Mode: Incremental** (only new repositories updated):

```json
{
  "success": true,
  "message": "增量更新完成，新增 2 个仓库",
  "data": {
    "mode": "incremental",
    "skipped": false,
    "newReposCount": 2,
    "totalReposCount": 7
  }
}
```

**Mode: Full** (complete update):

```json
{
  "success": true,
  "message": "全量更新完成",
  "data": {
    "mode": "full",
    "skipped": false,
    "newReposCount": 0,
    "totalReposCount": 5
  }
}
```

**Error Response (400 - Core Data Required):**

```json
{
  "success": false,
  "error": "核心扩展数据是必需的，请先获取核心扩展数据",
  "code": "CORE_DATA_REQUIRED"
}
```

**Notes:**

- The endpoint automatically determines update mode based on repository changes
- **Skipped**: No new repositories since last update
- **Incremental**: Only fetches time stats for new repositories
- **Full**: Complete refresh of all repositories
- Updates `timeStatsData` and `timeStatsCount` fields only, does not update `fetchedAt` or `expiresAt`
- The endpoint waits for completion (not background task), so response may take 15-30 seconds for full updates

---

## AI Analysis

### Analysis Result Formats

The AI analysis system generates structured analysis results, including `project_type` and `tech_stack_list`:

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

### POST /ai/stream

Generate AI-powered profile description with streaming response.

**Authentication:** Required

**Request Body:**

```json
{
  "sessionId": "optional-session-id",
  "githubData": { ... },
  "githubExtendedData": { ... },
  "style": "professional",
  "options": {
    "optimizationEnabled": true,
    "enableStreaming": true
  }
}
```

**Response:** Server-Sent Events (SSE) stream

**Event Types:**

| Event Type       | Description                    |
| ---------------- | ------------------------------ |
| `stage_start`    | A processing stage has started |
| `stage_progress` | Progress update within a stage |
| `stage_complete` | A stage has completed          |
| `content_chunk`  | Partial content generated      |
| `complete`       | Generation complete            |
| `error`          | Error occurred                 |

**Event Data Structure:**

```typescript
interface SSEEvent {
  type:
    | "stage_start"
    | "stage_progress"
    | "stage_complete"
    | "content_chunk"
    | "complete"
    | "error";
  stage: string; // "initialize" | "analyzer" | "writer" | "finalize" | "done" | "error"
  data: {
    content?: string;
    progress?: number;
    metadata?: Record<string, unknown>;
    error?: string;
  };
  timestamp: number;
  sessionId: string;
}
```

**Example Stream:**

```
data: {"type":"stage_start","stage":"analyzer","data":{"progress":10},"timestamp":1702339200000,"sessionId":"abc123"}

data: {"type":"stage_complete","stage":"analyzer","data":{"progress":40,"metadata":{}},"timestamp":1702339201000,"sessionId":"abc123"}

data: {"type":"content_chunk","stage":"writer","data":{"content":"This developer ","progress":60},"timestamp":1702339202000,"sessionId":"abc123"}

data: {"type":"complete","stage":"done","data":{"content":"Full description...","progress":100},"timestamp":1702339205000,"sessionId":"abc123"}

data: [DONE]
```

### GET /ai/description

Get current AI description for user.

**Authentication:** Required

**Response:**

```json
{
  "description": "Generated description...",
  "generatedAt": 1702339200000,
  "style": "professional"
}
```

### POST /ai/description/custom

Save a custom (user-edited) description.

**Authentication:** Required

**Request Body:**

```json
{
  "description": "My custom description..."
}
```

**Response:**

```json
{
  "success": true,
  "description": "My custom description..."
}
```

---

## AI Brief (PRD-05)

The AI Brief system generates structured profile insights including tagline and image prompt.

### POST /ai/brief/trigger

Trigger AI brief generation.

**Authentication:** Required

**Request Body:**

```json
{
  "locale": "en",
  "reason": "data_refresh"
}
```

**Response:**

```json
{
  "success": true,
  "status": "generating",
  "briefId": "brief_abc123"
}
```

### GET /ai/brief/status

Get current AI brief status and data.

**Authentication:** Required

**Response (generating):**

```json
{
  "status": "generating",
  "canRegenerate": false,
  "nextRegenerateAt": 1702425600000
}
```

**Response (ready):**

```json
{
  "status": "ready_prompt",
  "brief": {
    "tagline": "Code architect building the future",
    "taglineZh": "代码建筑师，筑梦未来",
    "why": "Based on your 1.2k commits and focus on TypeScript...",
    "whyZh": "基于您的1.2k提交和TypeScript专注...",
    "imagePrompt": "A cinematic movie poster featuring a developer...",
    "promptVersion": "movie_poster_v1",
    "locale": "en"
  },
  "canRegenerate": true
}
```

**Possible status values:**

- `generating` - Brief generation in progress
- `ready_prompt` - Brief ready (tagline + imagePrompt available)
- `done` - Brief and AI portrait complete
- `failed` - Generation failed

### GET /ai/brief/stream

Stream AI brief generation with real-time progress (Pro users only).

**Authentication:** Required (Pro subscription)

**Query Parameters:**

- `userData` - URL-encoded JSON of user GitHub data
- `scores` - URL-encoded JSON of multi-dimension scores

**Response:** Server-Sent Events (SSE) stream

**Event Structure:**

```json
{
  "type": "progress",
  "sessionId": "session_123",
  "timestamp": 1702339200000,
  "data": {
    "stage": "analyzer",
    "progress": 33,
    "message": "Analyzing profile..."
  }
}
```

**Error Response (403 - Not Pro):**

```json
{
  "error": "Pro subscription required for streaming regeneration"
}
```

**Error Response (429 - Daily limit):**

```json
{
  "error": "Daily regeneration limit reached. Next available: 2024-12-13T00:00:00Z"
}
```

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

### GET /settings

Get current user's settings including privacy preferences, display defaults, and locale.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "leaderboardVisible": true,
    "defaultTemplateType": "contribute",
    "defaultBackgroundId": null,
    "includeAiTaglineByDefault": true,
    "locale": "en",
    "plan": "free",
    "lastUpdated": 1702339200000,
    "updateStatus": "completed"
  }
}
```

### PUT /settings

Update user settings (partial update supported).

**Authentication:** Required

**Request Body:**

```json
{
  "leaderboardVisible": false,
  "defaultTemplateType": "multidimension",
  "defaultBackgroundId": "bg_123",
  "includeAiTaglineByDefault": true,
  "locale": "zh"
}
```

All fields are optional. Only provided fields will be updated.

**Response:**

```json
{
  "success": true,
  "data": {
    "leaderboardVisible": false,
    "defaultTemplateType": "multidimension",
    "defaultBackgroundId": "bg_123",
    "includeAiTaglineByDefault": true,
    "locale": "zh",
    "plan": "free",
    "lastUpdated": 1702339200000,
    "updateStatus": "completed"
  }
}
```

**Validation:**

- `locale` must be "en" or "zh"
- `defaultTemplateType` must be a valid template type: "linktree", "contribute", "flomo", "multidimension", "activity", "dimension", "statistics"

**Error Response (400):**

```json
{
  "error": "Invalid locale. Must be one of: en, zh"
}
```

---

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

## Subscription

### GET /subscription or /subscription/status

Get current user's subscription status.

**Authentication:** Required

**Response (subscribed):**

```json
{
  "success": true,
  "subscription": {
    "id": "sub_123",
    "planId": "pro",
    "status": "active",
    "currentPeriodStart": 1702339200000,
    "currentPeriodEnd": 1704931200000,
    "isActive": true
  },
  "plan": "pro",
  "status": "active"
}
```

**Response (no subscription):**

```json
{
  "success": true,
  "subscription": null,
  "plan": "free",
  "status": "none"
}
```

### GET /subscription/plans

Get available subscription plans.

**Response:**

```json
{
  "success": true,
  "plans": [
    {
      "id": "free",
      "name": "Free",
      "description": "Basic access to GitPortrait",
      "price": 0,
      "interval": "month",
      "features": [
        "Basic GitHub card",
        "Public profile sharing",
        "Standard templates"
      ],
      "isActive": true
    },
    {
      "id": "pro",
      "name": "Pro",
      "description": "Enhanced features for serious developers",
      "price": 9.99,
      "interval": "month",
      "features": [
        "All Free features",
        "AI-powered descriptions",
        "Custom backgrounds"
      ],
      "isActive": true
    }
  ]
}
```

### POST /subscription/checkout

Create checkout session and get redirect URL.

**Authentication:** Required

**Request Body:**

```json
{
  "planId": "pro",
  "isYearly": false
}
```

**Response:**

```json
{
  "success": true,
  "checkoutUrl": "https://checkout.stripe.com/..."
}
```

### POST /subscription/cancel

Cancel current subscription.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "message": "Subscription canceled successfully"
}
```

---

## Stripe Payments

### POST /stripe/create-checkout or /stripe/checkout

Create a Stripe checkout session and get redirect URL.

**Authentication:** Required

**Request Body:**

```json
{
  "priceId": "price_123",
  "successUrl": "https://example.com/dashboard",
  "cancelUrl": "https://example.com/subscription",
  "interval": "month"
}
```

**Response:**

```json
{
  "url": "https://checkout.stripe.com/c/pay/...",
  "sessionId": "cs_test_..."
}
```

**Client Usage:**

```typescript
import { createCheckoutSession } from "@/lib/stripe-client";

// Redirects to Stripe Checkout
await createCheckoutSession({
  priceId: "price_123",
  successUrl: "/dashboard",
  cancelUrl: "/subscription",
});
```

### POST /stripe/create-portal-session

Create a Stripe billing portal session for subscription management.

**Authentication:** Required

**Request Body:**

```json
{
  "returnUrl": "https://example.com/dashboard"
}
```

**Response:**

```json
{
  "url": "https://billing.stripe.com/p/session/..."
}
```

**Client Usage:**

```typescript
import { redirectToBillingPortal } from "@/lib/stripe-client";

// Redirects to Stripe Billing Portal
await redirectToBillingPortal("/dashboard");
```

### POST /stripe/webhook

Stripe webhook endpoint for payment events.

**Headers:**

- `stripe-signature` - Stripe signature for verification

**Handled Events:**

- `checkout.session.completed` - New subscription created
- `customer.subscription.updated` - Subscription status changed
- `customer.subscription.deleted` - Subscription cancelled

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

| Status | Description                            |
| ------ | -------------------------------------- |
| 200    | Success                                |
| 400    | Bad Request - Invalid parameters       |
| 401    | Unauthorized - Authentication required |
| 403    | Forbidden - Insufficient permissions   |
| 404    | Not Found - Resource doesn't exist     |
| 429    | Too Many Requests - Rate limited       |
| 500    | Internal Server Error                  |

## Rate Limiting

API requests are rate limited per IP address:

- **Anonymous**: 60 requests/minute
- **Authenticated**: 300 requests/minute

Rate limit headers are included in responses:

- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`
