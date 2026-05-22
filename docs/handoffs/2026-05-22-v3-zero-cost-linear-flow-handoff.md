# Handoff: GitPortrait v3 — Zero-Cost Free Tier + Linear Main Flow

| Field | Value |
| ----- | ----- |
| Date | 2026-05-22 |
| Branch | `v3-composer25` |
| Status | Planning complete — **not yet implemented** |
| Related PRD | [gitportrait-growth-prd.md](../prd/gitportrait-growth-prd.md) |

---

## What this session accomplished

1. **Product analysis** — Mapped GitPortrait v2 as a GitHub-data → shareable developer card platform with AI analysis/portrait as Pro differentiators. Growth north star: Share Page PV (see `docs/prd/gitportrait-growth-prd.md`).

2. **Strategic review** — Concluded value is real but narrow; worth building as side project / vertical tool; SaaS success depends on retention and stronger Pro drivers.

3. **Two major change directions agreed in principle** (not yet implemented):
   - **Zero-cost free tier:** Free users must trigger **zero LLM** calls (AI Analysis + AI Portrait).
   - **Linear main flow:** Post-login data sync gate; simplified navigation; My Space as hub.

4. **Merged implementation plan** — User supplied a detailed plan; assistant compared and synthesized a **merged终态**. Saved here before implementation started.

---

## Merged plan (authoritative for next session)

### Product narrative (post-change)

- **Free:** Sign in → wait for **basic** GitHub data → My Space → Create Card → share/download.
- **Pro:** Above + AI Analysis + AI Portrait (Insights route), with golden lock upsell in My Space.

### Critical technical decision (do NOT skip)

**Data sync gate must use `basicData.valid`, NOT `isComplete`.**

Current API (`GET /api/github/data/validity` in `src/api/routes/github.ts`):

```ts
isComplete = basicData.valid && extendedData.valid
```

Extended data is slow and mainly for AI. Blocking on `isComplete` would force free users to wait for extended sync before using Git Card — **reject this in implementation**.

**Use two gates:**

| Gate | Condition | Routes |
|------|-----------|--------|
| `DataSyncGate` | `basicData.valid === true` | All protected routes |
| `ExtendedDataGate` | `extendedData.valid === true` | `/git-insights` only (Pro) |

UI can still show Step 1 (Basic) + Step 2 (Extended) in `DataSyncLoading`, but **release app after Step 1**.

Existing endpoints to reuse:
- `GET /api/github/data/validity` — `useDataValidity()` in `src/client/hooks/use-data-validity.ts`
- `POST /api/github/data/retry` — already used in `src/client/pages/Settings.tsx` (poll pattern exists)

### Backend — zero LLM for free

| File | Change |
|------|--------|
| `src/services/portrait/analysis-quota-service.ts` | `!isPro → canAnalyze: false`, lifetime 0, error message |
| `src/services/portrait/quota-service.ts` | `!isPro → canGenerate: false`, lifetime 0 |
| `src/api/routes/analysis.ts` | **Add** `!isPro → 403` on `POST /trigger` (before quota) |
| `src/api/routes/portrait.ts` | **Add** `!isPro → 403` on `POST /generate-image` |
| `src/services/portrait/image-service.ts` | **Add** `isPro` check on resume paths (`ready_prompt`, `ready_image`) |

**HTTP semantics:** Pro-only rejection = **403**; quota exhausted = **429**.

### Frontend — new components

| File | Purpose |
|------|---------|
| **NEW** `src/client/components/auth/DataSyncLoading.tsx` | Full-screen sync UX: i18n, step progress, logout, retry via `/api/github/data/retry` |
| **NEW** `src/client/components/auth/DataSyncGate.tsx` | Poll validity every ~2.5s; block until `basicData.valid` |
| **NEW** `src/client/components/auth/ExtendedDataGate.tsx` | Optional; block Insights until extended ready |

Wrap protected routes in `src/client/router.tsx`: `/my-space`, `/git-card`, `/git-insights`, `/score`, `/setting`.

### Frontend — flow & nav

| File | Change |
|------|--------|
| `src/client/pages/Home.tsx` | Logged-in → `Navigate` to `/my-space` |
| `src/client/hooks/use-auth.ts` | `callbackURL: "/my-space"` on GitHub sign-in |
| `src/client/components/layout/Navbar.tsx` | Logged-in desktop: **only** My Space. Logged-out: Home + Leaderboard + Sign in (**hide** Score/Git Card/Insights) |
| `src/client/components/auth/github-button.tsx` | Dropdown: Create Card, Leaderboard, Subscription, Settings, Sign out |
| `src/client/pages/MySpace.tsx` | Top **Create Your Card** CTA; pass `isPro` to AI managers; golden lock for non-Pro |
| `src/client/components/my-space/AnalysisManager.tsx` | Pro glass lock overlay → `/subscription` |
| `src/client/components/my-space/PortraitManager.tsx` | Same |
| `src/client/pages/GitInsights.tsx` | Free users: redirect to `/subscription` or `/my-space` |
| `src/client/pages/GitCard.tsx` | Gate `ai-portrait` template for free |
| `src/client/locales/en.json`, `zh.json` | Update free tier copy (remove "3 lifetime credits") |

### Routes to keep but demote

- `/score` — keep; link from Git Card / My Space; **remove from nav**
- `/git-insights` — keep; Pro-only
- `/git-card` — keep; enter via My Space CTA + dropdown

### Cleanup (lower priority)

- Remove duplicate `<Navbar />` inside `Score.tsx` and `GitInsights.tsx` (MainLayout already renders nav)
- Fix About CTA: `/#template` → `/#themes` in `src/client/pages/About/index.tsx`
- Dead client hooks: `use-ai-portrait.ts` (calls missing `/api/ai/portrait/trigger`), `use-ai-stream.ts`, `use-ai-stats.ts`
- Unused `useGithubData` SWR hook — consider unifying fetches

### LLM touchpoints (for regression)

All LLM flows through `src/services/llm-clients/`. Active triggers:
- `POST /api/ai/analysis/trigger` → 4-stage pipeline (`src/services/ai-analysis/`)
- `POST /api/ai/portrait/generate-image` → prompt LLM + image API (`src/services/portrait/image-service.ts`)

**Not LLM:** Dynamic cover (Browser Rendering), viewing cached AI from DB, share links serving stored AI content.

---

## Open decisions (user has NOT confirmed)

1. **Grandfathering / read-only AI history for free users**
   - Option A: Golden lock, cannot view past analysis/portrait (stronger conversion)
   - Option B: Read-only view, no new generation (recommended to reduce churn)
   - **Default if unspecified:** implement B unless user says otherwise

2. **Dynamic Cover for free users**
   - Recommended: keep free (no LLM cost); lives in My Space share area

---

## Implementation phases (suggested order)

| Phase | Scope |
|-------|--------|
| **P1** | Backend quota + 403; OAuth `callbackURL`; Home redirect; Navbar |
| **P2** | `DataSyncGate` + `DataSyncLoading` (**basic-only release**); My Space Create Card CTA + golden locks |
| **P3** | Insights Pro redirect; `ExtendedDataGate`; Git Card ai-portrait gate; i18n |
| **P4** | Cleanup (double navbar, About anchor, dead hooks) |

---

## Verification checklist

1. Free user: `GET /api/settings/quota` → `canAnalyze` / `canGenerate` false
2. Free user: `POST /api/ai/analysis/trigger` → **403**, no OpenRouter calls
3. New login: basic valid, extended pending → **can access** My Space + Git Card
4. Pro user: extended pending → blocked only on `/git-insights`
5. OAuth lands on `/my-space` directly
6. Logged-in navbar: only My Space (desktop)
7. My Space AI sections: glass lock for free; upgrade → `/subscription`
8. `yarn test` after changes

---

## Key files reference

| Area | Path |
|------|------|
| Router | `src/client/router.tsx` |
| Auth + background data init | `src/auth/index.ts` |
| Validity API | `src/api/routes/github.ts` (lines ~245–437) |
| Analysis quota | `src/services/portrait/analysis-quota-service.ts` |
| Portrait quota | `src/services/portrait/quota-service.ts` |
| Growth PRD | `docs/prd/gitportrait-growth-prd.md` |
| AI/portrait split PRD | `docs/prd/ai-analysis-portrait-split-prd.md` |

---

## Suggested skills for next session

| Skill | When |
|-------|------|
| **`task`** | Produce formal task doc from merged plan before large implementation |
| **`plan`** + **`testcase-designer`** | If user wants structured plan + test cases |
| **`frontend-design`** / **`normalize`** | DataSyncLoading + Pro glass lock visual polish |
| **`harden`** | Edge cases: sync failure, retry, timeout on gate |
| **`deliver`** | If user asks for end-to-end self-test after implementation |
| **`code-simplifier`** | After P4 cleanup pass |

---

## Next steps

Confirm open decisions (grandfathering, Dynamic Cover), then start **P1** on branch `v3-composer25`.
