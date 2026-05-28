# Time Stats Hybrid A+B

## Overview

Time statistics use a **hybrid** model:

| Layer | Source | Role |
|-------|--------|------|
| **A** | `search/commits` (max 200) | Repo selection + user-level analyzers |
| **B** | `GET /repos/{owner}/{repo}/commits?author=&since=` | Per-repo `commitActivity` (replaces stats `commit_activity`) |
| **Stats** | `punch_card`, optional `code_frequency` (single poll) | Behavior + optional lines |
| **P1** | `stats/participation` | Analyzer fallback + optional weekly signal |

## Orchestrator (v1.2)

- **Phases** (per repo): `punch_card` → `participation` → `activity_commits` → `code_frequency`
- **Job version**: `timeStatsSyncState.version` = `1.2.0`
- **Progress**: `currentPhase` (legacy `currentEndpoint` mirrored for clients)
- **Stale job**: `TIME_STATS_FETCH_STALE_MS` = 120s
- **Activity pagination**: up to 3 pages per step, 10 pages per repo hard cap
- **Step budget**: `maxTotalSteps = repoCount × (phases × 4 retries + activity page rounds)` — global across all target repos, not per repo. Example: 5 repos → 100 steps. Hitting the cap schedules unstarted repos or `retry_partial` before completing the job.

## Product bar (P0)

- Representative repos reach **behavior + activity** `ready` in ~2–5 minutes
- No long `waiting_github` on **activity** (stats `commit_activity` removed)
- **Lines** optional; do not block aggregate `ready`

## Code output (`code_frequency`) — API reality

| Item | Detail |
|------|--------|
| Endpoint | `GET /repos/{owner}/{repo}/stats/code_frequency` |
| Ready | `200` + `[[unixWeek, additions, deletions], ...]` |
| Computing | `202` — GitHub async cache build (not “slow JSON”, no data yet) |
| Too large | `422` — repo has **≥10,000 commits** (documented hard limit) |
| Orchestrator | Still uses this stats API; Hybrid A+B only replaced **activity** with REST commits |

**Benchmark script:** `yarn benchmark:code-frequency --repo owner/name`  
See `scripts/benchmark-code-frequency.ts` (`--simulate-orchestrator-35`, `--simulate-production-step`, `--warm-all-stats`).

**Measured (dev token, 2026-05-28):**

- `tower1229/CangHai` (~10.7k commits): 35× rapid GET → **35× 202 in ~17s** (no 200; over commit cap → expect 422 once cache settles).
- Same repo, one production step (6×4s poll): **still pending/202 in ~23s**.
- `tower1229/AI-Bank-Demo` (~1.1k commits): **202 for 3+ minutes** even after warming `punch_card` / `commit_activity` / `contributors`.

**Conclusion:** Missing “代码产出” after 35 steps is **not** “needs 35 minutes of wall time” in most cases — it is **too few 202 waits per step** + **global step budget** + for CangHai likely **API limit**. Treat lines as optional; consider skipping `code_frequency` when commit count ≥10k and/or moving long 202 polling out of `waitUntil` (or dropping lines from sync fetch).

## Differences vs GitHub charts

REST-built `commitActivity` uses UTC weeks (Sunday start). Values may differ from GitHub’s async stats charts; UI/docs do not promise byte-level parity.

## Legacy jobs

v1.1 jobs with `commit_activity` normalize to `activity_commits`. Unsupported endpoint names mark the job `failed` (retry with `force`).

## P1 fallbacks

- **Participation**: `analyzeCommitActivityType` uses 52-week `owner` counts when day-level activity is empty
- **Search commits**: `tryBuildActivityFromCommitsFallback` builds weekly activity from the 200-commit cap when B fails
