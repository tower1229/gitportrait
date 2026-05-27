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

Extended GitHub data is split into two parts to avoid Cloudflare Worker timeout:

### Core Extended Data Flow (Auto-fetched)

Core data (steps 1-4) is automatically fetched when user refreshes basic data:

```
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│   User       │────▶│  Refresh     │────▶│ POST /api/github/    │
│  Refreshes   │     │  Basic Data  │     │      data             │
│  Basic Data  │     │              │     └──────────────────────┘
└──────────────┘     └──────────────┘              │
                                                   ▼
┌──────────────────────────────────────────────────────────────────┐
│              Core Extended Data (Background Job)                 │
│  ┌────────────────┐     ┌────────────────┐     ┌──────────────┐  │
│  │ Fetch Repos    │────▶│ Fetch Commits │────▶│ Store in D1  │  │
│  │ (Recent/Pop)   │     │ READMEs       │     │ Cache in KV  │  │
│  │                │     │ Tech Stack    │     │              │  │
│  └────────────────┘     └────────────────┘     └──────────────┘  │
│  ⚠️ Time Stats NOT fetched (to avoid timeout)                    │
└──────────────────────────────────────────────────────────────────┘
```

### Time Statistics Data Flow (Optional, Manual)

Time statistics (step 5) are fetched separately when user manually triggers:

```
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│   User        │────▶│  Settings    │────▶│ POST /api/github/    │
│  Clicks       │     │  Page        │     │ extended/time-stats  │
│  "Fetch Time  │     │              │     └──────────────────────┘
│   Stats"      │     │              │              │
└──────────────┘     └──────────────┘              ▼
┌──────────────────────────────────────────────────────────────────┐
│         Time Statistics Fetch (Background Job)                    │
│  ┌────────────────┐     ┌────────────────┐     ┌──────────────┐  │
│  │ Read Core Data │────▶│ Fetch Time     │────▶│ Update D1    │  │
│  │ from DB        │     │ Stats from     │     │ (timeStats   │  │
│  │ (recentRepos)  │     │ GitHub API     │     │  only)       │  │
│  └────────────────┘     └────────────────┘     └──────────────┘  │
└──────────────────────────────────────────────────────────────────┘
                                                   │
                            ┌──────────────────────┘
                            ▼
┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐
│   Polling    │◀────│ useDataValidity│◀────│ GET /api/github/    │
│   Status     │     │              │     │ data/validity       │
└──────────────┘     └──────────────┘     └──────────────────────┘
```

**Key Design Points:**
- Core data (steps 1-4) is auto-fetched, takes ~10-15 seconds
- Time statistics (step 5) is optional, manually triggered, takes ~15-30 seconds
- Core data update preserves existing `timeStatsData` if present
- Time statistics update only modifies `timeStatsData` and `timeStatsCount` fields

## Private Repository Access Flow

Private repo inclusion is gated by a three-state machine derived from `user_settings.include_private_repos` and the GitHub account OAuth scope:

```
                    includePrivateRepos = false
                              │
                              ▼
                        ┌───────────┐
                        │ disabled  │ ──► Public-only fetch path
                        └───────────┘     GET /user/repos?visibility=public
                              │           (or /users/:login/repos fallback)

                    includePrivateRepos = true
                              │
              ┌───────────────┴───────────────┐
              │                               │
     missing repo scope                repo scope granted
              │                               │
              ▼                               ▼
       ┌─────────────┐                 ┌───────────┐
       │ needs_reauth│                 │  active   │
       └─────────────┘                 └───────────┘
              │                               │
              ▼                               ▼
   Owner routes → 412                  Full owner fetch
   Settings re-auth link               GET /user/repos?visibility=all
   Skip post-login init                 affiliation=owner,collaborator,
                                        organization_member
```

### Fetch Branch

| Status | Repo list API | Token source | Owner route behavior |
| ------ | ------------- | ------------ | -------------------- |
| `disabled` | `/user/repos` (public) or `/users/:login/repos` | User OAuth (preferred) or PAT fallback | Normal fetch |
| `active` | `/user/repos` with `visibility=all` + affiliation filter | User OAuth only | Normal fetch with private repos |
| `needs_reauth` | N/A (blocked) | — | **412** on owner mutate/fetch routes; validity/settings still report status |

Re-authorization updates the GitHub `account` row; `account.update.after` triggers `initializeUserGitHubData()` when status becomes `active`.

## Share Link Flow

### Auto-Generation on Page Load

当用户访问 Git Card 页面时，系统会自动生成分享链接：

```
┌──────────────────────────────────────────────────────────────────┐
│                   Auto Share Link Generation                     │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ GitCard    │────▶│  BingImg     │────▶│ GET /api/background│  │
│  │ Page Load  │     │  Component   │     │                    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Background │◀────│ Response     │◀────│ Image-Id Header    │  │
│  │ Store      │     │ Headers      │     │ (e.g. "abc123")    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│        │                                                          │
│        │ backgroundId 更新触发 useEffect                          │
│        ▼                                                          │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Generate   │────▶│ POST /api/   │────▶│ Create/Return      │  │
│  │ ShareLink  │     │ share/create │     │ Share Link         │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ ShareLinks │◀────│ Response     │◀────│ { shareLink,       │  │
│  │ Store      │     │              │     │   templateType }   │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│        │                                                          │
│        │ shareLink 存在后按钮可用                                 │
│        ▼                                                          │
│  ┌────────────┐                                                   │
│  │ Copy Link  │  ← 按钮启用                                       │
│  │ Open Link  │                                                   │
│  └────────────┘                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### Manual Share (Click Share Button)

```
┌──────────────────────────────────────────────────────────────────┐
│                   Manual Share Link Generation                   │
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
```

### Share Link Viewing (Public)

```
┌──────────────────────────────────────────────────────────────────┐
│                   Share Link Viewing                             │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Visit      │────▶│ GET /api/    │────▶│ Lookup Token in D1 │  │
│  │ Share Link │     │ share/{token}│     │ Fetch User Data    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ View Card  │◀────│ Render Card  │◀────│ Return Public Data │  │
│  │ (no auth)  │     │ Template     │     │                    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
└──────────────────────────────────────────────────────────────────┘
```

### Change Background Flow (Preview Only)

```
┌──────────────────────────────────────────────────────────────────┐
│                   Change Background (预览)                        │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Click      │────▶│ refreshBack  │────▶│ backgroundId =     │  │
│  │ "Change"   │     │ ground()     │     │ "refresh-{ts}"     │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ BingImg    │────▶│ shouldFetch  │────▶│ GET /api/background│  │
│  │ detects    │     │ = true       │     │ (no param=random)  │  │
│  │ "refresh-" │     └──────────────┘     └────────────────────┘  │
│  └────────────┘                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Store      │◀────│ setBackground│◀────│ New Image-Id       │  │
│  │ Updated    │     │ Id(newId)    │     │                    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│        │                                                          │
│        │ ⚠️ shareLinkAttemptedRef 阻止分享链接重新生成            │
│        ▼                                                          │
│  ┌────────────┐                                                   │
│  │ 仅预览显示 │  ← 分享链接中的 backgroundId 未改变               │
│  └────────────┘                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### Apply Background Flow (Persist to Share Link)

```
┌──────────────────────────────────────────────────────────────────┐
│                   Apply Background (持久化)                       │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ Click      │────▶│ generateShare│────▶│ POST /api/share/   │  │
│  │ "Apply"    │     │ Link(type,   │     │ create             │  │
│  └────────────┘     │ bgId, true)  │     │ forceUpdate=true   │  │
│                     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                                                   ▼               │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ D1 DB      │◀────│ UPDATE       │◀────│ backgroundId =     │  │
│  │ share_links│     │ backgroundId │     │ currentStoreValue  │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│        │                                                          │
│        │ 分享链接现在指向新背景                                   │
│        ▼                                                          │
│  ┌────────────┐                                                   │
│  │ 访客看到   │  ← 新背景已保存                                   │
│  │ 新背景     │                                                   │
│  └────────────┘                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### Background Preload Flow (Non-blocking)

```
┌──────────────────────────────────────────────────────────────────┐
│              Background Preload (waitUntil 后台任务)              │
│                                                                   │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ GET /api/  │────▶│ 从队列随机  │────▶│ 返回 302 重定向    │  │
│  │ background │     │ 选择图片    │     │ (毫秒级响应)       │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│        │                                                          │
│        │ waitUntil (响应后继续执行)                               │
│        ▼                                                          │
│  ┌────────────┐     ┌──────────────┐     ┌────────────────────┐  │
│  │ preloadIf  │────▶│ 队列状态    │────▶│ 队列已满 ?         │  │
│  │ Needed()   │     │ 检查        │     │                    │  │
│  └────────────┘     └──────────────┘     └────────────────────┘  │
│                                                   │               │
│                              ┌────────────────────┴───────────┐  │
│                              ▼                                ▼  │
│                     ┌──────────────┐                   ┌────────┐│
│                     │ 填充率<80%? │                   │ 跳过   ││
│                     └──────┬───────┘                   │ (等待  ││
│                            │                           │ 过期)  ││
│               ┌────────────┴────────────┐              └────────┘│
│               ▼                         ▼                        │
│        ┌──────────────┐          ┌────────┐                      │
│        │ 后台获取新  │          │ 跳过   │                      │
│        │ 图片并入队  │          └────────┘                      │
│        └──────────────┘                                          │
└──────────────────────────────────────────────────────────────────┘
```

**设计优势**:

- 用户请求不等待图片获取，响应时间稳定在毫秒级
- 每次请求自动触发队列检查，在队列未满时补充新图片
- 队列满时不移除旧图片，充分利用 12 小时缓存期
- 图片过期后自然腾出空间，减少对外部 API 的调用

### Key Implementation Details

1. **backgroundId 来源**: 从 `/api/background` 响应头 `Image-Id` 获取
2. **自动生成条件** (仅首次):
   - 用户已认证 (`isAuthenticated`)
   - backgroundId 已获取且非 `refresh-` 前缀
   - 当前模板类型未尝试过生成
   - 现有链接不存在或模板类型不匹配
3. **防重复机制**: `shareLinkAttemptedRef` 确保每个模板只生成一次
4. **后台预加载**: 使用 `waitUntil` 在响应后填充队列，不阻塞用户
5. **预览 vs 持久化**:
   - Change Background: 更新 Store (预览)，不更新分享链接
   - Apply Background: 调用 API 更新分享链接的 backgroundId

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

- [Frontend Architecture](./frontend.md) - React SPA architecture
- [Backend Architecture](./backend.md) - Backend API architecture
- [Database Schema](./database-schema.md) - Database structure and relationships
- [State Management](../implementation/state-management.md) - State management patterns
- [GitHub Integration](../implementation/github-integration.md) - GitHub API integration
- [Extended Data Time Stats Split](../implementation/extended-data-time-stats-split.md) - Extended data implementation
