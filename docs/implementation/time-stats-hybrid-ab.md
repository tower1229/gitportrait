# Time Stats Hybrid A+B

## Overview

Time statistics use a **hybrid** model:

| Layer | Source | Role |
|-------|--------|------|
| **A** | `search/commits` (max 200) | Repo selection + user-level analyzers |
| **B** | `GET /repos/{owner}/{repo}/commits?author=&since=` | Per-repo `commitActivity` (replaces stats `commit_activity`) |
| **Stats** | `punch_card`, `participation` | Behavior + commit output (weekly participation) |
| **P1** | `stats/participation` | Commit output capability + analyzer fallback |

## Orchestrator (v1.2)

- **Phases** (per repo): `punch_card` → `participation` → `activity_commits`
- **Job version**: `timeStatsSyncState.version` = `1.2.0`
- **Progress**: `currentPhase` (legacy `currentEndpoint` mirrored for clients)
- **Stale job**: `TIME_STATS_FETCH_STALE_MS` = 120s
- **Activity pagination**: up to 3 pages per step, 10 pages per repo hard cap
- **Step budget**: `maxTotalSteps = repoCount × (3 phases × 4 retries + 4 activity page rounds)` — global across all target repos. Example: 5 repos → **80** steps.

## Product bar (P0)

- Representative repos reach **behavior + activity + commit_output** `ready` in ~2–5 minutes
- No long `waiting_github` on **activity** (stats `commit_activity` removed)
- **Commit output** from `participation.owner` and/or REST `commitActivity` days — not line stats

## Commit output (replaces `code_frequency`)

| Signal | Source |
|--------|--------|
| Weekly totals | `participation.owner` / `participation.all` |
| Daily/weekly rhythm | REST-built `commitActivity` |
| Ready rule | `participation.owner` has commits **or** `commitActivity` has days |

Stored JSON strips legacy `codeFrequency` and `contributors` on read (`normalizeTimeStatsData`). Optional migration: `yarn db:strip-time-stats-lines --apply`.

## Legacy `code_frequency` (benchmark only)

Production orchestrator **does not** call `GET /repos/{owner}/{repo}/stats/code_frequency`.

**Benchmark script:** `yarn benchmark:code-frequency --repo owner/name`  
See `scripts/benchmark-code-frequency.ts` for API investigation (`--simulate-orchestrator-35`, `--simulate-production-step`).

**Measured (dev token, 2026-05-28):**

- `tower1229/CangHai` (~10.7k commits): 35× rapid GET → **35× 202 in ~17s** (≥10k commits → expect 422).
- Smaller repos can stay **202** for minutes; unreliable inside `waitUntil`.

**Conclusion:** Line stats were dropped from sync fetch; commit trends + participation cover **提交产出 / Commit output**.

## Differences vs GitHub charts

REST-built `commitActivity` uses UTC weeks (Sunday start). Values may differ from GitHub’s async stats charts; UI/docs do not promise byte-level parity.

## Legacy jobs

- Endpoint `contributors` / `code_frequency` in old job JSON → `participation` when loading sync state
- `commit_activity` → `activity_commits`
- Unsupported endpoint names fail the job (retry with `force`)
