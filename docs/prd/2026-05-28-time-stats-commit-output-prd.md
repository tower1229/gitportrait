# PRD: Time Stats — Commit Output (Replace Lines / code_frequency)

| Attribute | Value |
| --------- | ----- |
| Version | 1.0 |
| Status | Reviewed — ready for agent |
| Created | 2026-05-28 |
| Branch target | `feat-repo-enhance` → `main` |
| Delivery | 2 PRs |
| Grill session | Decisions locked 2026-05-28 |

---

## Problem Statement

GitPortrait Settings fetches optional **time statistics** to improve AI analysis (active hours, weekend dev, commit patterns, etc.). The third capability was labeled **「代码产出」** and backed by GitHub **`GET /repos/{owner}/{repo}/stats/code_frequency`** (weekly additions/deletions).

Users experience:

1. **Stuck fetch**: Progress reaches the global step cap (e.g. 33/35) on the first repository while **「代码产出」** never turns ready; remaining repositories stay **「待获取」**.
2. **Misleading semantics**: The UI promises **line-level code output**, but GitHub’s stats API often returns **202 Accepted** for long periods (not “needs 35 minutes”), and repositories with **≥10,000 commits** cannot return usable `code_frequency` data (**422**).
3. **Product/engineering mismatch**: Hybrid A+B already replaced **commit activity** with REST commits, but **lines** still depend on the same async stats cache—so the refactor did not fix the slow/unreliable dimension.

Users need a **reliable, honest** third metric that reflects **commit-based productivity** without blocking the 2–5 minute “behavior + activity ready” bar.

---

## Solution

Replace the third time-stats capability **`lines` / 代码产出 (line stats)** with **`commit_output` / 提交产出 (Commit output)**:

- **Data**: `participation` (52-week owner commit counts) **and/or** `activity_commits` → `commitActivity` (already in Hybrid A+B).
- **Stop fetching** `code_frequency` in the orchestrator; remove legacy line fields from stored time-stats JSON via migration + normalize.
- **Align success criteria**: Time stats **ready** and fetch **success** toast require **behavior + activity + commit_output** on at least one representative repo.
- **AI analysis**: Rename analyzer items to commit-based metrics; invalidate analyses missing new keys; refresh `dataVersionLabel` on extended data refresh.

English product copy: **Commit output**. Chinese: **提交产出**.

---

## User Stories

### Settings & fetch

1. As a Pro user, I want time stats fetch to finish within a few minutes for representative repos, so that I am not stuck waiting on GitHub line statistics.
2. As a Pro user, I want the third capability badge to say **提交产出**, so that I understand the metric is commit-based, not lines of code.
3. As a Pro user, I want **提交产出** to become ready when participation or commit activity data exists, so that I get value even if participation fails but activity succeeded.
4. As a Pro user, I want fetch success only when behavior, activity, and commit output are ready, so that “success” matches what AI analysis needs.
5. As a Pro user, I want a clear partial state when behavior/activity are ready but commit output is not, so that I know what to retry.
6. As a Pro user, I want the **「继续获取代码统计」** action removed, so that I am not prompted to chase unavailable line stats.
7. As a Pro user, I want per-repo capability chips to reflect commit output status (ready / fetching / failed), so that I can see which repo blocked success.
8. As a Pro user, I want fetch progress to show only real phases (`punch_card`, `participation`, `activity_commits`), so that progress matches backend work.
9. As a Pro user with a large repo (≥10k commits), I want commit output to still be achievable without `code_frequency`, so that CangHai-class repos are not permanently blocked on lines.
10. As a Pro user, I want unstarted repos to be scheduled after step budget or partial completion, so that all five target repos are attempted.

### Data & storage

11. As the system, I want to stop writing `code_frequency` and `contributors` into new time-stats rows, so that storage reflects the new model.
12. As the system, I want a one-time migration to strip `code_frequency` and `contributors` from existing `timeStatsData` JSON, so that legacy line data does not confuse analyzers.
13. As the system, I want read-path normalization to strip legacy line fields if migration missed rows, so that data stays consistent.
14. As the system, I want `TimeStatsSummary.state === "ready"` to require behavior, activity, and commit output, so that validity matches toast and analysis gates.

### AI analysis & insights

15. As a user viewing Git Insights, I want analysis cards to show **commit output** (totals, weekly/monthly commit trends), so that metrics match the new data model.
16. As a user, I want old analyses that only contain line-based keys to be treated as stale, so that I am not shown misleading added/deleted line counts.
17. As a user who refreshes GitHub extended data, I want `dataVersionLabel` to update and analysis to re-run, so that results match fresh time stats.
18. As a user, I want `weekly_commit_trend` charts to use commit counts per week, so that tooltips and axes are in commits, not lines.
19. As a user, I want `total_commit_output` to summarize commits (e.g. total commits, active weeks) with a `source` field, so that provenance is clear when participation vs activity is used.
20. As a user reading Tier1 **提交产出概览**, I want a single prominent commit metric, so that I grasp productivity at a glance.
21. As a user expanding Tier2 **提交产出详情**, I want weekly and monthly commit breakdowns, so that I see trends without line stats.
22. As a user viewing the Score page, I want labels to say commit output where appropriate, so that terminology is consistent (score may still use commit-count logic).
23. As a user viewing Sankey or portrait views, I want renamed analyzer keys to resolve correctly, so that nothing breaks after deploy.

### Developer & operations

24. As a developer, I want orchestrator phase order documented without `code_frequency`, so that Hybrid A+B docs stay accurate.
25. As a developer, I want unit tests for `commitOutputReady` and three-capability aggregate ready, so that regressions are caught.
26. As a developer, I want analyzer tests for new JSON shapes and `source` prioritization, so that aggregation rules are stable.
27. As a developer, I want a benchmark script retained for `code_frequency` investigations only, so that we can compare GitHub API behavior without using it in production.
28. As a support agent, I want implementation docs to explain why line stats were removed, so that user questions are answerable.

### Edge cases

29. As a user whose participation fetch fails, I want commit output ready if commit activity exists, so that one failure does not block the third badge.
30. As a user with only participation (no day-level activity), I want commit output ready and analyzers to use participation for totals, so that partial API success still delivers value.
31. As a user with mixed old/new analyzer output keys, I want the pipeline to trigger a full re-analysis, so that results are not half line-based and half commit-based.
32. As a user who never refreshes data after deploy, I want missing new analyzer keys to still force re-analysis, so that deploy does not leave stale line metrics visible.

---

## Implementation Decisions

### Locked product decisions (Grill 2026-05-28)

| Topic | Decision |
| ----- | -------- |
| API naming | **A**: `commit_output`, `commitOutputReady`; remove `lines` / `linesReady` |
| commit_output Ready | **C**: participation valid **OR** commitActivity has days |
| Analyzer item IDs | **B**: rename to `total_commit_output`, `weekly_commit_trend`, `monthly_commit_stats` |
| Stale analysis | **C** + **D**: manifest key check + `dataVersionLabel` on refresh |
| Toast / summary ready | **B** + **A**: all three capabilities required for success and `state === "ready"` |
| Orchestrator | **A**: remove `code_frequency` from phase order in PR1 |
| JSON field name | **A**: use `commits` in trend/monthly payloads |
| Data version | **A**: `Data-YYYYMMDD-HHmm` via existing `DataVersionService` on refresh |
| Analysis invalidation without refresh | **D**: **C** — if `analyzerOutput` lacks any new id or mixes old/new keys → full re-run |
| Data source split | **C**: weekly/monthly trends from **commitActivity**; totals/52w from **participation**; include `source` |
| Legacy JSON | **C** + **C**: migration strip `codeFrequency` + **contributors**; normalize on read |
| contributors in migration | **A**: delete entire `contributors` array |
| PR split | **B**: 2 PRs (data/orchestrator/migration → analysis/UI/docs/tests) |
| Scope | **B**: medium — Score/Sankey/Tier/PRD/test-cases同步 |
| English label | **A**: Commit output |

### Deep modules (build or modify)

1. **Time stats orchestrator** — Phase graph, step budget, job advance, finalize vs resume unstarted repos, phase check ordering. *Deep module*: single place that interprets step results and moves repo/phase pointer.

2. **Time stats quality & summary** — Capability inference (`behavior` / `activity` / `commit_output`), aggregate `ready`, repo summaries for Settings API. *Deep module*: maps stored `TimeStatsData` + active job → `TimeStatsSummary`.

3. **Time stats messages** — Completion tier and toast keys; remove line-continuation and `behavior_ready` (lines-specific) paths.

4. **Time stats data normalization** — Strip legacy line fields on read; optional migration runner for D1 `github_extended_datas.time_stats_data`.

5. **Commit output analyzers** — Three pure functions over `timeStats` (+ commits fallback only where already defined for activity): aggregate weekly/monthly **commit counts**, `total_commit_output` with `source: "participation" | "activity"`.

6. **Analysis staleness detector** — Small function: `isAnalyzerOutputStale(output): boolean` based on required keys; used by analysis service before serving or on trigger.

7. **Client capability UI** — Chips, repo rows, Settings fetch CTA; i18n keys under `settings.data.timeStats.capabilities.commit_output`.

Interfaces (behavioral, not file paths):

```ts
// Capability (replace lines)
type TimeStatsRepoCapabilities = {
  behavior: TimeStatsCapabilityStatus;
  activity: TimeStatsCapabilityStatus;
  commit_output: TimeStatsCapabilityStatus;
};

type TimeStatsSummary = {
  state: "none" | "partial" | "ready";
  behaviorReady: boolean;
  activityReady: boolean;
  commitOutputReady: boolean;
  repos: TimeStatsRepoSummary[];
};

// Orchestrator phases (PR1)
const PHASE_ORDER = ["punch_card", "participation", "activity_commits"] as const;

// commit_output ready (per repo)
function repoHasCommitOutput(repo: TimeStatsData): boolean {
  const hasParticipation =
    Array.isArray(repo.participation?.owner) &&
    repo.participation.owner.some((c) => c > 0);
  const hasActivityDays = /* existing commitActivity day check */;
  return hasParticipation || hasActivityDays;
}

// Analyzer outputs (PR2)
type TotalCommitOutput = {
  totalCommits: number;
  activeWeeks: number;
  peakWeekCommits?: number;
  source: "participation" | "activity";
};

type WeeklyCommitTrendItem = {
  week: string; // ISO date
  commits: number;
  source?: "activity" | "participation";
};

type MonthlyCommitStatsItem = {
  month: string; // YYYY-MM
  commits: number;
};
```

**Analyzer output staleness (no new DB column):**

```ts
const REQUIRED_ANALYZER_KEYS = [
  "total_commit_output",
  "weekly_commit_trend",
  "monthly_commit_stats",
] as const;

function isAnalyzerOutputStale(items: AnalysisItem[]): boolean {
  const names = new Set(items.map((i) => i.name));
  const hasAllNew = REQUIRED_ANALYZER_KEYS.every((k) => names.has(k));
  const hasAnyOld =
    names.has("total_lines_of_code") ||
    names.has("weekly_code_trend") ||
    names.has("monthly_code_stats");
  return !hasAllNew || hasAnyOld;
}
```

**Weekly/monthly aggregation priority (decision C):**

- Build week/month buckets from **commitActivity** first (day → week/month sum of commits).
- For `total_commit_output` totals and 52-week rollups when participation exists, prefer **participation.owner** for `totalCommits` / `activeWeeks`.
- Set `source` on each analyzer result metadata or payload.

### API contracts

- Validity / extended-data responses: expose `commitOutputReady`; remove `linesReady`.
- Time stats fetch result messages: success only if `behaviorReady && activityReady && commitOutputReady`.
- No new GitHub endpoints.

### PR delivery

| PR | Scope |
| -- | ----- |
| **PR1** | Orchestrator without `code_frequency`; types & quality & messages; Settings API/UI capabilities; migration + normalize; tests; update Hybrid A+B implementation doc |
| **PR2** | Rename analyzers + pipeline map + modules registry; staleness check; Tier1/2, formatter, Sankey, Portrait, Score i18n; update PRD/test-cases references; analysis tests |

---

## Testing Decisions

### What makes a good test

- Assert **observable outcomes**: capability status, summary flags, phase order, analyzer JSON shape, stale detection—not private step counters unless tied to user-visible progress.
- Prefer table-driven cases for per-repo capability matrix (participation only, activity only, both, neither).
- Do not assert GitHub network; mock fetch service in orchestrator tests (prior art: `time-stats-multi-step.test.ts`).

### Modules to test

| Module | PR | Prior art |
| ------ | -- | --------- |
| Time stats job utils (advance, resume, max steps) | PR1 | `time-stats-job-utils.test.ts` |
| Time stats quality (commitOutputReady, aggregate ready) | PR1 | `time-stats-quality.test.ts` |
| Time stats messages (completion tier) | PR1 | `time-stats-messages.test.ts` |
| Orchestrator (no code_frequency phase) | PR1 | `time-stats-multi-step.test.ts` |
| Commit output analyzers | PR2 | `enhanced-metrics-analyzers.test.ts`, `commits-fallback-analyzers.test.ts` |
| Analyzer staleness helper | PR2 | `analysis-four-stage-service.test.ts` (version patterns) |
| Client formatter UX | PR2 | `analyzer-formatter-ux-optimization.test.ts` |

### Not required in V1

- E2E Playwright for Settings (manual acceptance list in issue).
- Live GitHub `code_frequency` benchmark in CI (script is manual).

---

## Out of Scope

- Reintroducing **line-level** metrics via `GET /commits/{sha}` per-SHA stats aggregation (future option).
- PR-level **additions/deletions** as a proxy for output.
- Long-running background polling of GitHub stats 202 outside `waitUntil`.
- Translating historical analyzer text from lines to commits (full re-run instead).
- Keeping `linesReady` as a deprecated API alias (explicit removal per Grill A).
- Changing Hybrid A+B **activity** REST commit fetch design.
- New D1 column for analyzer manifest version (use key-presence check only).

---

## Further Notes

### Background: why 35 steps failed (investigation summary)

- Global step budget was **across all repos** (e.g. 5 × ~7 ≈ 35), not per repo.
- `code_frequency` often returned **202**; old config used **one poll per step**, so 35 rapid requests did not equal “wait long enough.”
- `tower1229/CangHai` (~10.7k commits) exceeds GitHub’s documented **10k** limit for `code_frequency`.
- Manual benchmark script: `yarn benchmark:code-frequency` (see implementation doc).

### Related docs to update in PR2

- `docs/implementation/time-stats-hybrid-ab.md` — phase list, product bar, remove code_frequency as P0 path.
- `docs/test-cases/ai-analysis-enhanced-metrics*.md` — new analyzer names and JSON.
- `docs/prd/2025-12-31-ai-analysis-enhanced-metrics-ux-optimization-prd.md` — addendum or cross-link (historical line UX superseded).

### Acceptance checklist (release)

- [x] No production call to `stats/code_frequency` in orchestrator.
- [x] Settings third badge: **提交产出** / Commit output; no “continue line stats” CTA.
- [x] Fetch success requires three capabilities ready on ≥1 repo.
- [x] Migration + normalize remove `codeFrequency` and `contributors` from stored JSON.
- [x] New analyses emit only `total_commit_output`, `weekly_commit_trend`, `monthly_commit_stats`.
- [x] Old analyses: `analyzerStale` + no partial resume; regenerate via trigger.
- [x] Unit tests updated and passing (PR1 committed; PR2 pending merge).
