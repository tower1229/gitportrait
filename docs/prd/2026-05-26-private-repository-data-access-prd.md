# PRD: 私有仓库数据接入（多租户 OAuth + 隐私边界）

| 属性     | 值                                      |
| -------- | --------------------------------------- |
| 版本     | 1.0                                     |
| 状态     | 已审查（Grill 对齐完成，待实现）        |
| 创建日期 | 2026-05-26                              |
| 作者     | Product / Engineering（会话 Grill 产出） |
| 需求类型 | 全栈                                    |
| 复杂度   | 高                                      |
| 关联 Issue | [#21](https://github.com/tower1229/gitportrait-v2/issues/21) |

---

## Problem Statement

GitPortrait 当前面向多租户用户，但 GitHub 数据采集链路仍按「单开发者 + 共享 PAT 池 + 仅公开 API」设计：

1. OAuth 仅请求 `read:user` 与 `user:email`，无法访问私有仓库。
2. 所有 GitHub REST/GraphQL 调用使用环境变量 `GITHUB_TOKENS`（共享 PAT），而非登录用户自己的 OAuth token（`account.access_token` 虽由 Better Auth 写入 D1，业务层从未读取）。
3. 仓库列表使用 `GET /users/{username}/repos`，官方语义为**仅公开仓库**；extended / basic / time stats / commit search / README / contents 等下游能力因此系统性缺失私有仓库数据。
4. 产品需要：每位登录用户可拉取**自己有权限的**私有仓库（含 owner / collaborator / organization_member），覆盖**整条 GitHub 数据管线**（不仅是 time stats），同时满足隐私与多租户安全要求。

---

## Solution

Phase 1 采用 **OAuth App + `repo` scope + 每用户 token** 改造整条 GitHub 数据管线：

- **采集**：authenticated fetch 一律使用该用户的 OAuth token；`includePrivateRepos=true` 时走 `GET /user/repos?visibility=all&affiliation=owner,collaborator,organization_member`（分页）；关闭时走 public-only 路径。
- **存储**：D1 存全量数据（含 private 仓库明细）；OAuth token **AES-GCM 加密** at rest。
- **个人 Dashboard**：展示全量数据（含 private）。
- **Leaderboard**：与 Dashboard 同源，**全量统计**计入 private 贡献（不暴露 repo 名）。
- **Share 对外输出**：**不暴露仓库名称或代码/内容细节**；聚合统计数字可包含 private 仓库贡献（不算隐私泄露）。
- **AI 分析**：管线**允许读取** private commit message / README 等（仅内部）；**不在本 PRD 范围修改 prompt**（由维护者自行约束输出不含仓库细节）；本任务不做 AI 输出后过滤。
- **缺 scope / 需 re-auth**：`needs_reauth` 时 **412** 冻结 owner 侧 Dashboard 与数据 refresh；已有 Share 链接访客仍可读最后一次快照。
- **Phase 2（Out of Scope）**：迁移至 GitHub App + fine-grained permissions（认证层替换，数据层可复用）。

---

## User Stories

1. As a **新注册用户**, I want GitHub OAuth to include `repo` scope by default, so that private repositories I can access are included in my portrait data from first login.
2. As an **存量用户**, I want private repo access to be **opt-in via Settings** (default off on migration), so that I am not forced to re-authorize GitHub before continuing to use the product.
3. As a **logged-in user**, I want a Settings toggle **「包含私有仓库数据」** defaulting to **on for new users** and **off for migrated users**, so that I control whether private repos are fetched.
4. As a user **enabling private repo access**, I want clear copy that **re-authorizing GitHub is required**, so that I understand why I must grant additional permissions.
5. As a user with `includePrivateRepos=true` but **without `repo` scope** on my token, I want the system to return **`needs_reauth`** and block data refresh, so that I am not misled by incomplete data.
6. As a user in **`needs_reauth` state**, I want **Dashboard and `/api/github/data` / `/api/github/extended` to return HTTP 412** with a structured error code, so that the UI can guide me to re-link GitHub.
7. As a user in **`needs_reauth` state**, I want a **one-click re-auth entry** in Settings, so that I can restore access quickly.
8. As a user in **`needs_reauth` state**, I want **creating or updating Share links to be blocked**, so that I do not publish stale or inconsistent cards while unauthorized.
9. As a **visitor with an existing Share link**, I want the link to **keep serving the last cached snapshot** while the owner is in `needs_reauth`, so that my shared URL does not break due to the owner's auth state.
10. As a user with **`includePrivateRepos=false`**, I want subsequent fetches to use **public-only** GitHub API paths, so that no new private data is collected.
11. As a user who **disables private repo access**, I want **existing private data in D1 to remain until the next data refresh**, after which it is **overwritten by a public-only snapshot**, so that I understand transient inconsistency and can refresh to purge private details.
12. As a user who disabled private repos, I want UI text **「关闭后请刷新数据以更新 Dashboard」**, so that I know how to align stored data with my preference.
13. As a **Dashboard user**, I want **basic GitHub data** (commits, PRs, issues, reviews, scores, stars, language aggregates) to reflect **private repo activity** when private access is enabled, so that my portrait matches my real work.
14. As a **Dashboard user**, I want **extended GitHub data** (recent/popular repos, commits detail, README, tech stack files, time stats) to include **private repositories I can read**, so that AI analysis and insights are complete.
15. As a user who is **collaborator or org member** on private repos, I want those repositories **included** when private access is enabled, so that org/private collaboration counts.
16. As a **Leaderboard participant** with `leaderboardVisible=true`, I want my **ranking scores to include private contributions** (same as Dashboard), so that leaderboard reflects my full activity without exposing repo names.
17. As a **Share link owner**, I want shared cards to **never expose private repository names, README body, commit messages, tech stack file contents, or extendedData payloads**, so that visitors cannot infer proprietary project identities from the card.
18. As a **Share link owner**, I want **aggregate numbers on Share cards** (e.g. total commits, contribution score) to **include private repo activity**, so that my public card reflects my true output without leaking repo identities.
19. As a user running **AI analysis**, I want the pipeline to use **full extended data including private repos** when enabled, so that analysis quality matches Dashboard data.
20. As a **product owner**, I want **AI prompt changes out of this PRD's implementation scope**, so that prompt tuning remains a separate editorial task.
21. As a **platform operator**, I want OAuth tokens **encrypted at rest** in D1 and **never logged in plaintext**, so that a DB leak does not immediately expose GitHub credentials.
22. As a **platform operator**, I want GitHub API calls for user data to use **per-user rate limiting (5000/h core API)** tracked in KV, so that one heavy user does not exhaust a shared PAT pool or trigger global outages.
23. As a **platform operator**, I want **Search API limits (30 req/min authenticated)** handled with queuing/backoff consistent with existing time-stats multi-step jobs, so that large commit searches remain reliable.
24. As a **developer**, I want a **`privateAccessStatus` enum** exposed via validity/status APIs (`active` | `disabled` | `needs_reauth`), so that Settings and Git Insights can render consistent state machines.
25. As a **developer**, I want **`sanitizeShareResponse()`** as a single outbound gate for Share payloads, so that future fields do not accidentally leak repo names or code.
26. As a **developer**, I want **`UserGitHubTokenService`** as the only module that reads/decrypts/refreshes user OAuth tokens, so that token handling stays auditable.
27. As a **developer**, I want **`PrivateAccessGate`** to centralize 412 decisions before GitHub fetch routes serve owner data, so that freeze rules stay consistent across basic, extended, share-create, and refresh endpoints.
28. As a **free-tier user**, I want private repo fetch to respect **existing refresh quotas** where applicable, so that the feature does not bypass billing rules.
29. As a **Pro user**, I want manual refresh to **re-fetch private repos** when enabled, so that my portrait stays up to date including private work.
30. As a user on **login**, I want background **`initializeUserGitHubData`** to respect `includePrivateRepos` and token scope, so that silent init does not silently skip private data without status signaling.
31. As a **security reviewer**, I want **`GITHUB_TOKENS` PAT pool removed from the user-data hot path**, so that multi-tenant isolation is enforced by user tokens only (PAT may remain for non-user operational scripts if any).
32. As a **visitor**, I want **`GET /api/share/:token`** responses to pass through **`sanitizeShareResponse`**, so that even cached snapshots strip repo names and code-bearing fields.
33. As a user, I want **re-auth after granting `repo` scope** to trigger **full GitHub data refresh** (basic + extended per existing orchestration), so that private repos appear without manual multi-step recovery.
34. As a user with **many private repos**, I want **`/user/repos` pagination** (per_page=100, page loop), so that repos beyond the first page are not silently dropped.
35. As a **maintainer**, I want **documentation updates** for auth scopes, data flow, API 412 contract, and Settings UX, so that future agents implement consistently with this PRD.

---

## Implementation Decisions

### 1. Authentication & rollout

| Decision | Choice |
| -------- | ------ |
| Phase 1 auth | OAuth App; add **`repo`** to Better Auth GitHub provider scopes for **new authorizations** |
| New users | `user_settings.include_private_repos` default **`true`** |
| Migrated existing users | column default **`false`**; opt-in via Settings |
| Opt-in UX (Grill #6 **C**) | Enabling toggle shows copy: **访问私有仓库数据需重新授权 GitHub**; then scope check → re-auth if missing |
| Phase 2 | GitHub App + fine-grained permissions (**out of scope**; estimate +10–15 dev-days on auth layer alone) |

### 2. `includePrivateRepos` behavior (Grill #2 **B**)

- When **`false`**: all user-data fetches use **public-only** GitHub endpoints/filters.
- **Existing private rows in D1/KV are not deleted immediately**; they persist until the **next successful refresh**, which writes a public-only snapshot (overwrite).
- UI must prompt user to **refresh after disabling**.

### 3. Token source (Grill #7 **A**)

- **All authenticated user GitHub fetches** use **that user's OAuth token** via `UserGitHubTokenService`.
- **`GITHUB_TOKENS` PAT pool is not used** on the user-data hot path (basic, extended, time stats, login init).
- `includePrivateRepos` controls **which endpoints/filters**, not **which credential**.

### 4. Private repo API surface

When `includePrivateRepos=true` and token has `repo` scope:

- Replace `GET /users/{username}/repos` with authenticated **`GET /user/repos`**:
  - `visibility=all`
  - `affiliation=owner,collaborator,organization_member`
  - `sort=pushed`, paginate until empty page
- Downstream calls unchanged in shape but now operate on private repos the user can read:
  - Search commits / issues (authenticated; private commits included per GitHub search rules)
  - `GET /repos/{owner}/{repo}/readme`
  - `GET /repos/{owner}/{repo}/contents`
  - Stats: `punch_card`, `commit_activity`, `code_frequency` (legacy: `contributors`)
  - GraphQL `repositoriesContributedTo` (user token)
- Store **`private: boolean`** (or equivalent) on repository detail records in extended data for future filtering; dashboard reads all.

### 5. `needs_reauth` freeze (Grill #3 **C**, #4 **C**, #10 **B**)

**Condition:** `includePrivateRepos === true` AND GitHub OAuth token **lacks `repo` scope** (check `account.scope` and/or probe via GitHub API headers).

| Surface | Behavior |
| ------- | -------- |
| `GET /api/github/data` | **412** + body `{ success: false, code: "needs_reauth", privateAccessStatus: "needs_reauth", message: "..." }` |
| `GET /api/github/extended` | Same **412** contract |
| `POST /api/github/data` (refresh) | Fail with same structured error (no partial fetch) |
| Extended update / time-stats start | Blocked with **412** |
| Dashboard GitHub sections | Treat as unavailable; show re-auth CTA |
| Share **create / update** | Blocked (**412** or **409** with same `code`) |
| Share **GET `/api/share/:token`** (Grill #5 **A**) | **Unchanged** for visitors: serve last KV/DB snapshot (still run `sanitizeShareResponse`) |

**When `includePrivateRepos=false`:** status `disabled`; public-only fetch proceeds if token valid for public endpoints (no `repo` required).

**When scope OK:** status `active`.

State machine:

```
                    ┌─────────────┐
         migrate    │  disabled   │◀── toggle off
        ──────────▶ │ (public)    │
                    └──────┬──────┘
                           │ toggle on + has repo scope
                           ▼
                    ┌─────────────┐
                    │   active    │
                    │ (public+priv)│
                    └──────┬──────┘
                           │ toggle on + missing repo scope
                           ▼
                    ┌─────────────┐
                    │ needs_reauth│── re-auth ──▶ active
                    │ (412 freeze)│
                    └─────────────┘
```

### 6. Share outbound sanitization (Grill #9 simplified)

**Rule:** Do **not** expose **repository names** or **code/content details** on Share responses.

**Must strip or omit from Share payloads:**

- Entire **`extendedData`** graph (already absent from `CompleteUserResponse`; keep it that way)
- Any list entries containing **`full_name` / `repository` / repo slug**
- **`readmes`**, **`techStackFiles`**, **`commits` message bodies** if ever added to share types
- **`languageStats.*.repos[]`** name-bearing entries (strip repo names; language-level aggregates may remain)

**Allowed on Share:**

- All **numeric aggregates** even if they include private activity: commits count, PRs, issues, reviews, stars, forks, contribution score, multi-dimension scores, activity scores, language counts, etc.

**Implementation:** single function **`sanitizeShareResponse(data: SharedCardResponse): SharedCardResponse`** applied in `getUserDataByShareToken` before cache set and response (including cache hits).

### 7. AI pipeline (Grill #1 **C**)

- **Input:** full `GitHubExtendedData` from DB when user is `active` (includes private repos, commit messages, README content).
- **Output filtering:** **not in scope**; owner will adjust prompts separately.
- **During `needs_reauth`:** AI trigger endpoints follow same **412** gate as extended data (owner cannot run new analysis without valid private access when toggle is on).

### 8. Leaderboard (Grill #8 **A**)

- Leaderboard queries use **same aggregated scores as Dashboard** (includes private contributions when enabled).
- No separate public-only score column in Phase 1.

### 9. Token storage security

- Add env **`TOKEN_ENCRYPTION_KEY`** (32-byte secret; document in environment-variables guide; may derive from existing secret only if rotation story is documented—prefer dedicated key).
- **Encrypt** `account.access_token` (and optionally `refresh_token`) **before persist**; decrypt only inside `UserGitHubTokenService` at request time.
- **Migration:** one-time re-encryption pass on read/write or dedicated migration script for existing rows.
- Never log token values; redact Authorization headers in debug logs.

### 10. Per-user rate limiting

- KV key pattern: `github_rl:{userId}:{window}` for **core REST** (target GitHub's **5000/h** authenticated user limit with safety margin, e.g. 4800/h).
- Separate counter for **search** endpoints: **30/min** with backoff.
- On limit exceeded: return retryable job status (reuse patterns from **`TimeStatsFetchOrchestrator`** / validity polling); do not fail silently.
- **`UserGitHubRateLimiter`** module: `checkAndConsume(userId, endpointClass): Result<ok | retryAfterMs>`.

### 11. Deep modules (build / modify)

| Module | Responsibility | Interface (conceptual) |
| ------ | -------------- | ------------------------ |
| **`UserGitHubTokenService`** | Load account row, decrypt token, refresh if expired, parse scopes | `getTokenContext(userId): { token, scopes, expiresAt } \| null`; `hasRepoScope(scopes): boolean` |
| **`TokenEncryptionService`** | AES-GCM encrypt/decrypt | `encrypt(plaintext): string`; `decrypt(ciphertext): string` |
| **`PrivateAccessGate`** | Compute status + HTTP 412 responses | `evaluate(userId, settings, account): PrivateAccessStatus`; `assertOwnerDataAccess(...): void throws 412` |
| **`UserGitHubRateLimiter`** | KV sliding windows | `consume(userId, 'core' \| 'search'): RateLimitResult` |
| **`GitHubFetchContextFactory`** | Build `GitHubService` / `ExtendedFetchService` with user token | `forUser(userId, env): { github, extended, tokenContext }` |
| **`ShareDataSanitizer`** | Strip repo names / code from share payloads | `sanitizeShareResponse(data): SharedCardResponse` |
| **`GitHubService` / `ExtendedFetchService`** | Accept injected token provider instead of only PAT string | Modify constructors / `fetchWithAuth` to use per-request user token |
| **Settings API + UI** | `includePrivateRepos` CRUD + re-auth link | Extend `GET/PUT /api/settings`; Settings page toggle + banners |
| **Auth config** | Add `repo` scope | Better Auth github provider |
| **DB migration** | `user_settings.include_private_repos` boolean default false for existing | Drizzle migration |

Shallow / orchestration layers (modify, not deep modules):

- `user-data-service`, `extended-service`, `github` API routes, `share` routes, auth login hook `initializeUserGitHubData`, validity route fields for `privateAccessStatus`.

### 12. API contract additions

**`PrivateAccessStatus`:** `"active" | "disabled" | "needs_reauth"`

**412 response shape (owner endpoints):**

```typescript
{
  success: false;
  code: "needs_reauth";
  privateAccessStatus: "needs_reauth";
  message: string; // i18n key on client
}
```

**Settings GET/PUT** add:

```typescript
includePrivateRepos: boolean; // default true new users, false migrated
privateAccessStatus: PrivateAccessStatus; // read-only computed
```

**Validity / data status** endpoints should expose `privateAccessStatus` alongside existing `timeStatsFetchStatus` fields.

### 13. Suggested implementation order

1. DB migration + Settings API + `PrivateAccessGate` + 412 responses (no fetch change yet)
2. `TokenEncryptionService` + `UserGitHubTokenService` + Better Auth `repo` scope
3. `GitHubFetchContextFactory` + `/user/repos` pagination + remove PAT from user path
4. `ShareDataSanitizer` + share route integration
5. `UserGitHubRateLimiter` + job backoff
6. Settings UI (toggle, re-auth, banners) + i18n
7. Docs: github-integration, api-reference, auth-system

### 14. Workload estimate (OAuth vs GitHub App)

| Track | Dev-days (indicative) |
| ----- | --------------------- |
| Shared data pipeline + privacy + rate limit + settings | **8–12** |
| OAuth `repo` + re-auth UX | included above |
| **Phase 1 total** | **~8–12** |
| GitHub App fine-grained (Phase 2 auth replacement only) | **+10–15** |
| **Phase 2 total if chosen later** | **~18–27** |

---

## Testing Decisions

### What makes a good test here

- Assert **HTTP status codes and JSON contracts** (`412`, `code: "needs_reauth"`, `privateAccessStatus`)—not internal token bytes.
- Mock **GitHub API** at `fetch` boundary with fixture responses for public vs authenticated `/user/repos`.
- Verify **`sanitizeShareResponse`** removes repo names/code fields while preserving numeric aggregates (table-driven cases).
- Do **not** unit-test AES implementation beyond round-trip encrypt/decrypt; do test **`UserGitHubTokenService`** scope detection logic with fixture `account.scope` strings.

### Modules to test (recommended)

| Module | Test type | Prior art |
| ------ | --------- | --------- |
| **`PrivateAccessGate`** | Unit | `github-data-validity-route.test.ts` status patterns |
| **`ShareDataSanitizer`** | Unit | `share-validation.test.ts` |
| **`UserGitHubTokenService`** | Unit (mock DB) | auth-related service tests |
| **`UserGitHubRateLimiter`** | Unit (mock KV) | time-stats orchestrator retry tests |
| **GitHub routes 412** | Integration | `github-time-stats-route.test.ts`, `github-data-validity-route.test.ts` |
| **Settings includePrivateRepos** | Integration | existing `settings` route tests if present |

### Modules explicitly lower priority for automated tests

- **`TokenEncryptionService`**: round-trip only
- **Full E2E GitHub OAuth**: manual / staging with real GitHub test account

---

## Out of Scope

- **GitHub App + fine-grained permissions** implementation (Phase 2)
- **AI prompt changes** to prevent repo names in generated text (owner responsibility per Grill #1 **C**)
- **AI output post-filtering / sanitization**
- **Revoking OAuth `repo` scope on GitHub** when user toggles off (toggle only affects fetch paths; no forced scope downgrade)
- **Immediate purge of private DB rows on toggle off** (overwrite-on-refresh only)
- **Separate public-only leaderboard scoring**
- **Field-level Share policy table** beyond name/code redaction rule
- **Encrypting non-GitHub secrets** beyond OAuth tokens in `account` table
- **Changing Share visitor behavior during owner `needs_reauth`** (snapshots keep working)

---

## Further Notes

### Current codebase gaps (as of 2026-05-26)

- `src/auth/index.ts` scopes: `read:user`, `user:email` only (**no `repo` yet**).
- `account.accessToken` stored but **never read** by services.
- Repo list: `GET /users/{username}/repos` in basic + extended services.
- All fetches use **`GITHUB_TOKENS`** via `GitHubTokenManager`.
- `GET /api/share/:token` returns `getUserCompleteData` **without sanitization layer**.
- `user_settings` has no `includePrivateRepos` column.
- `docs/implementation/github-integration.md` mentions `repo` scope in an example—**docs ahead of code**; align during implementation.

### Privacy summary table (canonical)

| Surface | Private repo names / code | Private-inclusive numbers |
| ------- | ------------------------- | ------------------------- |
| Dashboard | Show | Show |
| Leaderboard | Hide | Include |
| Share | **Hide** | **Include** |
| AI input | Allow (internal) | Allow |
| AI shared output (ai-portrait) | Prompt owner manages | N/A in this PRD |

### References

- GitHub REST: [List repositories for the authenticated user](https://docs.github.com/en/rest/repos/repos#list-repositories-for-the-authenticated-user)
- GitHub OAuth scopes: [`repo`](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps#available-scopes)
- GitHub Search: [Access errors](https://docs.github.com/en/rest/search/search#access-errors-or-missing-search-results)
- Internal: `docs/implementation/github-integration.md`, `docs/architecture/data-flow.md`, Grill session 2026-05-26

### Agent implementation checklist (short)

- [x] Migration `include_private_repos`
- [x] `repo` OAuth scope + token encryption
- [x] `UserGitHubTokenService` + remove PAT from user fetch path
- [x] `/user/repos` pagination + affiliation filter
- [x] `PrivateAccessGate` + **412** on owner routes
- [x] `sanitizeShareResponse` on all share GET paths
- [x] `UserGitHubRateLimiter` in fetch layer
- [x] Settings UI + i18n + re-auth link
- [x] Validity API exposes `privateAccessStatus`
- [x] Tests per Testing Decisions
- [x] Update docs + PRD README index

---

## Document history

| Version | Date       | Notes                                      |
| ------- | ---------- | ------------------------------------------ |
| 1.0     | 2026-05-26 | Initial PRD from Grill-aligned specification |
