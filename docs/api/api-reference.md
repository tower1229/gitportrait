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

### POST /github/extended

Trigger extended GitHub data fetch (commits, repos, tech stack analysis).

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "status": "processing",
    "message": "Extended data fetch initiated"
  }
}
```

### GET /github/extended/status

Check extended data processing status.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "status": "completed",
    "lastUpdated": "2024-12-12T00:00:00.000Z"
  }
}
```

---

## AI Analysis

### POST /ai/stream

Generate AI-powered profile description with streaming response.

**Authentication:** Required

**Request Body:**

```json
{
  "userId": "user_123"
}
```

**Response:** Server-Sent Events (SSE) stream

```
event: stage_start
data: {"stage": "analyzer", "timestamp": 1702339200000}

event: content_chunk
data: {"content": "Based on your GitHub profile...", "stage": "writer"}

event: complete
data: {"sessionId": "session_123", "processingTime": 5000}
```

---

## Leaderboard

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

## Share Links

### POST /share/create

Create a shareable link for a Git Card.

**Authentication:** Required

**Request Body:**

```json
{
  "template": "default",
  "expiresIn": 604800
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "token": "abc123xyz",
    "url": "https://gitportrait.com/share/abc123xyz",
    "expiresAt": "2024-12-19T00:00:00.000Z"
  }
}
```

### GET /share/:token

Get shared card data by token.

**Response:**

```json
{
  "success": true,
  "data": {
    "userData": { ... },
    "template": "default",
    "createdAt": "2024-12-12T00:00:00.000Z"
  }
}
```

### GET /share/stats

Get share link statistics for current user.

**Authentication:** Required

**Response:**

```json
{
  "success": true,
  "data": {
    "totalLinks": 5,
    "totalViews": 150,
    "links": [
      {
        "token": "abc123",
        "views": 50,
        "createdAt": "2024-12-10T00:00:00.000Z"
      }
    ]
  }
}
```

---

## Subscription

### GET /subscription

Get current user's subscription status.

**Authentication:** Required

**Response (subscribed):**

```json
{
  "id": "sub_123",
  "userId": "user_123",
  "planId": "pro",
  "status": "active",
  "priceId": "price_123",
  "currentPeriodStart": 1702339200,
  "currentPeriodEnd": 1704931200,
  "cancelAtPeriodEnd": false,
  "plan": {
    "id": "pro",
    "name": "Pro",
    "description": "Professional features",
    "price": 9.99,
    "currency": "USD",
    "interval": "month",
    "features": ["AI descriptions", "Unlimited shares"]
  }
}
```

**Response (no subscription):**

```json
null
```

---

## Stripe Payments

### POST /stripe/create-checkout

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

## Background Tasks

### GET /background/images

Get available background images.

**Response:**

```json
{
  "success": true,
  "data": {
    "images": [
      {
        "id": "bg_1",
        "url": "https://...",
        "thumbnail": "https://...",
        "category": "nature"
      }
    ]
  }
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
