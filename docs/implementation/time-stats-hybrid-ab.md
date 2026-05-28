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

## Product bar (P0)

- Representative repos reach **behavior + activity** `ready` in ~2–5 minutes
- No long `waiting_github` on **activity** (stats `commit_activity` removed)
- **Lines** optional; do not block aggregate `ready`

## Differences vs GitHub charts

REST-built `commitActivity` uses UTC weeks (Sunday start). Values may differ from GitHub’s async stats charts; UI/docs do not promise byte-level parity.

## Legacy jobs

v1.1 jobs with `commit_activity` normalize to `activity_commits`. Unsupported endpoint names mark the job `failed` (retry with `force`).

## P1 fallbacks

- **Participation**: `analyzeCommitActivityType` uses 52-week `owner` counts when day-level activity is empty
- **Search commits**: `tryBuildActivityFromCommitsFallback` builds weekly activity from the 200-commit cap when B fails
