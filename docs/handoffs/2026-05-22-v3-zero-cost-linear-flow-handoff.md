# Handoff: GitPortrait v3 — Zero-Cost Free Tier + Linear Main Flow

| Field | Value |
| ----- | ----- |
| Date | 2026-05-22 (updated 2026-05-26) |
| Branch | `v3-composer25` |
| Status | **Implemented** — follow-up polish in progress |
| Related PRD | [gitportrait-growth-prd.md](../prd/gitportrait-growth-prd.md) |

---

## Product narrative (shipped)

- **Free:** Sign in → wait for **basic** GitHub data → **Git Card** → share/download. AI history **read-only** (no new generation, no delete).
- **Pro:** Above + AI Analysis + AI Portrait (Insights) + Dynamic Cover, with upgrade prompts in My Space.

### Confirmed decisions

| Topic | Decision |
|-------|----------|
| Free AI history | **B** — read-only view, no new generation |
| Dynamic Cover | **Pro only** |
| Login landing | **`/git-card`** (card-first, not My Space hub) |
| Logged-in nav | **Git Card + My Space** |

---

## Critical technical decision

**Data sync gate uses `basicData.valid`, NOT `isComplete`.**

| Gate | Condition | Routes |
|------|-----------|--------|
| `DataSyncGate` | `basicData.valid === true` | All protected routes |
| `ExtendedDataGate` | `extendedData.valid === true` | `/git-insights` only (Pro) |

---

## Implementation status

| Phase | Scope | Status |
|-------|--------|--------|
| P1 | Backend quota + 403; OAuth/Home → git-card; Navbar | ✅ |
| P2 | DataSyncGate + DataSyncLoading; My Space CTA + Pro locks | ✅ |
| P3 | Insights Pro redirect; ExtendedDataGate; ai-portrait gate; i18n | ✅ (Subscription copy updated) |
| P4 | Cleanup (navbar dupes, About anchor, dead hooks) | ✅ (`use-ai-stream`, `use-ai-stats` removed) |

---

## Verification checklist

1. Free user: `GET /api/settings/quota` → `canAnalyze` / `canGenerate` false
2. Free user: `POST /api/ai/analysis/trigger` → **403**, no OpenRouter calls
3. New login: basic valid, extended pending → **can access** Git Card + My Space
4. Pro user: extended pending → blocked only on `/git-insights`
5. OAuth / Home / `/dashboard` → **`/git-card`**
6. Logged-in navbar: **Git Card + My Space** (desktop)
7. My Space AI sections: Pro lock for free; upgrade → `/subscription`; Free cannot delete history
8. `yarn vitest run src/__tests__/services/portrait/v3-quota-policy.test.ts`

---

## Remaining (optional)

- Full `yarn test` suite has pre-existing failures unrelated to v3
- ProFeatureLock uses banner UX, not full golden glass overlay
- Staging deploy + manual E2E smoke on production-like env
- `use-ai-portrait.ts` still used by ai-portrait template (not dead)

---

## Key files

| Area | Path |
|------|------|
| Router + gates | `src/client/router.tsx`, `src/client/components/auth/DataSyncGate.tsx` |
| Quota / 403 | `src/services/ai-analysis/analysis-quota-service.ts`, `src/api/routes/analysis.ts` |
| Pro locks | `src/client/components/my-space/ProFeatureLock.tsx` |
| Tests | `src/__tests__/services/portrait/v3-quota-policy.test.ts` |
