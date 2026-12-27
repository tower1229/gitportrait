import { logWarn } from "@/api/utils/logger";
import { DAY_MS, isCalendarDate, type NightSample } from "@/shared/annual";
import { executeGraphQLWithToken } from "./graphql-client";

const DAWN = 5;
const MAX_OFFSET_HOURS = 14;
const HOUR_MS = 3_600_000;

// GitActor.date preserves the Git offset. Commit.authoredDate would give a UTC instant instead.
const NIGHT_QUERY = `
query AnnualNights($id: ID!, $from: GitTimestamp!, $to: GitTimestamp!) {
  node(id: $id) {
    ... on User {
      repositories(first: 3, ownerAffiliations: [OWNER], visibility: PUBLIC, isFork: false,
        orderBy: { field: PUSHED_AT, direction: DESC }) {
        nodes {
          visibility isFork owner { id }
          defaultBranchRef {
            target {
              ... on Commit {
                history(first: 60, author: { id: $id }, since: $from, until: $to) {
                  nodes { oid author { user { id } date } }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

interface PublicHistory {
  visibility: string;
  isFork: boolean;
  owner: { id: string };
  defaultBranchRef: { target: { history?: { nodes: {
    oid: string;
    author: { user: { id: string } | null; date: string | null } | null;
  }[] } } } | null;
}

interface NightData {
  node: { repositories: { nodes: PublicHistory[] } };
}

function summarize(data: NightData, id: string, from: string, to: string): NightSample | undefined {
  const seen = new Set<string>(), nights = new Set<string>();
  let commits = 0;
  for (const repo of data.node.repositories.nodes) {
    if (repo.visibility !== "PUBLIC" || repo.isFork !== false || repo.owner.id !== id) continue;
    for (const { author, oid } of repo.defaultBranchRef?.target.history?.nodes ?? []) {
      if (!oid || seen.has(oid) || author?.user?.id !== id || !author.date) continue;
      const time = author.date;
      // Missing/ambiguous offsets are not evidence of local night work.
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[+-](?:(?:0\d|1[0-3]):?[0-5]\d|14:?00)$/.test(time) ||
          !Number.isFinite(Date.parse(time)) || /-00:?00$/.test(time)) continue;
      const date = time.slice(0, 10), hour = Number(time.slice(11, 13));
      if (!isCalendarDate(date) || hour > 23) continue;
      // A local day runs from 05:00 through 04:59 the following morning.
      // Apply this to both the sample denominator and the evening count.
      const night = hour < DAWN ? new Date(Date.parse(date) - DAY_MS).toISOString().slice(0, 10) : date;
      if (night < from || night > to) continue;
      seen.add(oid);
      if (hour >= DAWN && hour < 22) continue;
      nights.add(night);
      commits++;
    }
  }
  if (nights.size && seen.size <= 180) return { sampled: seen.size, commits, nights: nights.size };
}

export async function sampleNights(id: string, from: string, to: string, token: string, budget: AbortSignal) {
  try {
    // GitHub filters instants before we see each author's recorded offset.
    const earliest = Date.parse(from) + (DAWN - MAX_OFFSET_HOURS) * HOUR_MS;
    const latest = Date.parse(to) + DAY_MS + (DAWN + MAX_OFFSET_HOURS) * HOUR_MS - 1000;
    const { data } = await executeGraphQLWithToken<NightData>(token, NIGHT_QUERY, {
      id, from: new Date(earliest).toISOString(), to: new Date(latest).toISOString(),
    }, 1500, budget);
    return summarize(data, id, from, to);
  } catch {
    // An optional close-up must never prevent the public calendar from being archived.
    logWarn("annual.nights.unavailable");
    return undefined;
  }
}
