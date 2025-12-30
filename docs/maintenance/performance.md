# Performance Optimization

This guide covers performance optimization strategies for GitPortrait.

## Architecture Advantages

GitPortrait's edge-first architecture provides inherent performance benefits:

| Aspect         | Benefit                    |
| -------------- | -------------------------- |
| Edge Computing | < 50ms latency globally    |
| D1 Database    | Co-located with Workers    |
| KV Cache       | Sub-millisecond reads      |
| Vite Build     | Optimized bundle splitting |

## Frontend Optimizations

### Code Splitting

React Router lazy loading for route-level code splitting. For complete routing documentation, see [Frontend Architecture](../architecture/frontend.md).

**Example:**

```typescript
// src/client/router.tsx
import { lazy } from "react";
import { createBrowserRouter } from "react-router-dom";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const GitCard = lazy(() => import("./pages/GitCard"));

export const router = createBrowserRouter([
  { path: "/dashboard", element: <Dashboard /> },
  { path: "/git-card", element: <GitCard /> },
]);
```

### SWR Optimization

#### Deduplication

```typescript
// src/client/lib/swr-config.ts
export const globalSWROptions = {
  dedupingInterval: 30000, // 30 seconds
  // Prevents duplicate requests within this window
};
```

#### Selective Revalidation

```typescript
export const swrConfigs = {
  github: {
    revalidateOnFocus: false, // Don't refetch on tab focus
    revalidateOnMount: true, // Fetch on component mount
    refreshInterval: 600000, // 10 minutes
  },
};
```

### Zustand Selective Subscriptions

Only subscribe to needed state slices:

```typescript
// Good: Only re-renders when backgroundId changes
const backgroundId = useBackgroundStore((s) => s.backgroundId);

// Avoid: Re-renders on any store change
const store = useBackgroundStore();
```

### Image Optimization

#### Lazy Loading

```typescript
<img src={imageUrl} loading="lazy" alt="Description" />
```

#### Responsive Images

```typescript
<img
  src={imageUrl}
  srcSet={`${imageUrl}?w=400 400w, ${imageUrl}?w=800 800w`}
  sizes="(max-width: 600px) 400px, 800px"
  alt="Description"
/>
```

### Bundle Size

#### Analyze Bundle

```bash
# Build with stats
yarn build:client -- --stats

# View bundle analyzer (if configured)
npx vite-bundle-visualizer
```

#### Common Optimizations

1. **Tree shaking**: Import specific functions

```typescript
// Good
import { motion } from "framer-motion";

// Better (if only using motion)
import { motion } from "framer-motion/dom";
```

2. **Dynamic imports for heavy libraries**

```typescript
const Chart = lazy(() => import("./charts/SankeyChart"));
```

## Backend Optimizations

### Caching Strategy

#### KV Cache Pattern

```typescript
async function getCachedData(
  kv: KVNamespace,
  key: string,
  fetcher: () => Promise<any>
) {
  // Try cache first
  const cached = await kv.get(key, "json");
  if (cached) return cached;

  // Fetch and cache
  const data = await fetcher();
  await kv.put(key, JSON.stringify(data), {
    expirationTtl: 3600, // 1 hour
  });

  return data;
}
```

#### Cache Key Design

```typescript
// User-specific cache
`github:user:${userId}`// Template-specific cache
`share:${templateType}:${userId}`// Time-based cache
`leaderboard:${Math.floor(Date.now() / 3600000)}`;
```

### Database Optimization

#### Efficient Queries

```typescript
// Good: Select only needed columns
const user = await db.query.user.findFirst({
  where: eq(user.id, userId),
  columns: { id: true, name: true, image: true },
});

// Avoid: Selecting all columns
const user = await db.query.user.findFirst({
  where: eq(user.id, userId),
});
```

#### Batch Operations

```typescript
// Good: Batch insert
await db.insert(contributions).values(allContributions);

// Avoid: Individual inserts in loop
for (const c of contributions) {
  await db.insert(contributions).values(c);
}
```

### GitHub API Optimization

#### Conditional Requests

```typescript
const response = await fetch(url, {
  headers: {
    Authorization: `Bearer ${token}`,
    "If-None-Match": cachedEtag, // Returns 304 if unchanged
  },
});

if (response.status === 304) {
  return cachedData;
}
```

#### Rate Limit Management

```typescript
const remaining = response.headers.get("X-RateLimit-Remaining");
const reset = response.headers.get("X-RateLimit-Reset");

if (parseInt(remaining) < 100) {
  // Switch to cached data or queue requests
}
```

## Monitoring

### Cloudflare Analytics

1. **CPU Time**: Monitor Worker execution time
2. **Request Duration**: Track API latency
3. **Error Rate**: Monitor 4xx/5xx responses

### Custom Metrics

```typescript
// Log performance metrics
const start = performance.now();
const data = await fetchData();
const duration = performance.now() - start;

console.log(`[PERF] fetchData: ${duration.toFixed(2)}ms`);
```

## Benchmarks

### Target Metrics

| Metric                 | Target  | Current |
| ---------------------- | ------- | ------- |
| First Contentful Paint | < 1.5s  | -       |
| Time to Interactive    | < 3s    | -       |
| API Response (P95)     | < 200ms | -       |
| Lighthouse Score       | > 90    | -       |

### Testing Performance

```bash
# Lighthouse CLI
npx lighthouse https://gitportrait.dev --output html

# Load testing with hey
hey -n 1000 -c 10 https://gitportrait.dev/api/health
```

## Optimization Checklist

### Frontend

- [ ] Code splitting enabled for routes
- [ ] Images lazy loaded
- [ ] SWR deduplication configured
- [ ] Zustand selectors used
- [ ] Bundle analyzed for large dependencies

### Backend

- [ ] KV caching implemented
- [ ] Database queries optimized
- [ ] GitHub API uses conditional requests
- [ ] Error responses are fast-fail

### Infrastructure

- [ ] D1 indexes added for common queries
- [ ] KV TTLs configured appropriately
- [ ] R2 used for static assets

## Related Documentation

- [Backend Architecture](../architecture/backend.md)
- [Frontend Architecture](../architecture/frontend.md)
- [Troubleshooting](./troubleshooting.md)
