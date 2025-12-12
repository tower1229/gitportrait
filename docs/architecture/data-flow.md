# Data Flow Architecture

This document describes how data flows through the GitPortrait system.

## Authentication Flow

```
┌──────────┐     ┌─────────────┐     ┌────────────┐     ┌──────────┐
│  Browser │────▶│ Better Auth │────▶│   GitHub   │────▶│  OAuth   │
│          │     │   /api/auth │     │   OAuth    │     │ Callback │
└──────────┘     └─────────────┘     └────────────┘     └──────────┘
                                                              │
     ┌────────────────────────────────────────────────────────┘
     ▼
┌──────────┐     ┌─────────────┐     ┌────────────┐
│  D1 DB   │◀────│ Better Auth │◀────│  Session   │
│  (user,  │     │   Adapter   │     │  Created   │
│ session) │     └─────────────┘     └────────────┘
└──────────┘
```

### Steps:

1. User clicks "Sign in with GitHub"
2. Better Auth redirects to GitHub OAuth
3. User authorizes GitPortrait
4. GitHub redirects back with authorization code
5. Better Auth exchanges code for access token
6. User record created/updated in D1
7. Session created, cookie set in browser

## GitHub Data Flow

```
┌──────────────────────────────────────────────────────────────────┐
│                      Client (React SPA)                          │
│  ┌────────────┐     ┌──────────┐     ┌────────────────────────┐  │
│  │ useGithub  │────▶│   SWR    │────▶│ Display GitCard/Charts │  │
│  │   Data()   │     │  Cache   │     │                        │  │
│  └────────────┘     └──────────┘     └────────────────────────┘  │
└───────────────────────────┬──────────────────────────────────────┘
                            │ GET /api/github/data
                            ▼
┌──────────────────────────────────────────────────────────────────┐
│                    Cloudflare Worker                             │
│  ┌────────────┐     ┌──────────┐     ┌────────────────────────┐  │
│  │  Hono API  │────▶│    KV    │────▶│  Return Cached Data    │  │
│  │            │     │  Cache   │     │  (if < 1 hour old)     │  │
│  └────────────┘     └──────────┘     └────────────────────────┘  │
│         │                                       ▲                 │
│         │ Cache Miss                            │                 │
│         ▼                                       │                 │
│  ┌────────────┐     ┌──────────┐     ┌─────────┴──────────────┐  │
│  │  GitHub    │────▶│ Process  │────▶│  Store in KV + D1      │  │
│  │   API      │     │   Data   │     │                        │  │
│  └────────────┘     └──────────┘     └────────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

### Caching Strategy:

| Layer         | TTL       | Purpose                 |
| ------------- | --------- | ----------------------- |
| SWR (client)  | 10 min    | Avoid redundant fetches |
| KV (edge)     | 1 hour    | Reduce GitHub API calls |
| D1 (database) | Permanent | Historical data storage |

## Extended Data Flow

Extended GitHub data (detailed stats, language analysis) is fetched asynchronously:

```
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│   User       │────▶│  Trigger     │────▶│ POST /api/github/    │
│  Logs In     │     │  Extended    │     │      extended        │
└──────────────┘     │  Fetch Hook  │     └──────────────────────┘
                     └──────────────┘              │
                                                   ▼
┌──────────────────────────────────────────────────────────────────┐
│                      Background Job                              │
│  ┌────────────────┐     ┌────────────────┐     ┌──────────────┐  │
│  │ Fetch Repos    │────▶│ Analyze Data   │────▶│ Store in D1  │  │
│  │ Contributions  │     │ Calculate Score│     │ Cache in KV  │  │
│  │ Languages      │     │                │     │              │  │
│  └────────────────┘     └────────────────┘     └──────────────┘  │
└──────────────────────────────────────────────────────────────────┘
                                                   │
                            ┌──────────────────────┘
                            ▼
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│   SWR Auto   │◀────│ useExtended  │◀────│ GET /api/github/     │
│   Refresh    │     │    Data()    │     │  extended/status     │
└──────────────┘     └──────────────┘     └──────────────────────┘
```

## Share Link Flow

```
┌──────────────────────────────────────────────────────────────────┐
│                   Share Link Generation                          │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Click Share│────▶│ POST /api/   │────▶│ Generate Token     │  │
│  │            │     │ share/create │     │ Store in D1        │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Copy Link  │◀────│ Return URL   │◀────│ /shared/{token}    │  │
│  │            │     │              │     │                    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│                   Share Link Viewing                             │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Visit      │────▶│ GET /shared/ │────▶│ Lookup Token in D1 │  │
│  │ Share Link │     │    {token}   │     │ Fetch User Data    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ View Card  │◀────│ Render Card  │◀────│ Return Public Data │  │
│  │ (no auth)  │     │ Template     │     │                    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

## Subscription Flow

```
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│  User Clicks │────▶│ POST /api/   │────▶│ Create Stripe       │
│  Subscribe   │     │ stripe/      │     │ Checkout Session    │
└──────────────┘     │ checkout     │     └──────────────────────┘
                     └──────────────┘              │
                                                   ▼
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│  Redirect    │◀────│ Stripe       │◀────│ Return Session URL   │
│  to Stripe   │     │ Checkout     │     │                      │
└──────────────┘     └──────────────┘     └──────────────────────┘
       │
       │ Payment Complete
       ▼
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│  Stripe      │────▶│ POST /api/   │────▶│ Update Subscription  │
│  Webhook     │     │ stripe/      │     │ in D1                │
└──────────────┘     │ webhook      │     └──────────────────────┘
                     └──────────────┘
```

## State Synchronization

### Client State (Zustand)

```typescript
// Persisted to localStorage
useBackgroundStore; // Background preferences
useShareLinksStore; // Current share link state
```

### Server State (SWR)

```typescript
// Cached and revalidated automatically
useGithubData(); // GitHub profile data
useExtendedData(); // Extended analytics
useSubscription(); // Subscription status
```

### Data Consistency

1. **Optimistic Updates**: UI updates immediately, reverts on error
2. **Background Sync**: SWR revalidates on focus/reconnect
3. **Cache Invalidation**: Manual `mutate()` after mutations

## Related Documentation

- [Frontend Architecture](./frontend.md)
- [Backend Architecture](./backend.md)
- [State Management](../implementation/state-management.md)
