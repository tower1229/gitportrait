import { logWarn } from "@/api/utils/logger";
import {
  isAnnualRepository, isAnnualSnapshot, isCount, type AnnualRepository, type AnnualSnapshot,
} from "@/shared/annual";
import { annualFeature } from "@/shared/annual-theme";
import type { Bindings } from "@/shared/types/bindings";
import { fetchPublicCalendar } from "./annual-calendar";
import { sampleNights } from "./annual-nights";
import { executeGraphQLWithToken, GitHubUpstreamError, queryGitHub } from "./graphql-client";

const SUMMARY_QUERY = `
query Annual($login: String!, $works: String!, $reviews: String!) {
  user(login: $login) { id login createdAt }
  works: search(type: REPOSITORY, query: $works, first: 3) {
    repositoryCount
    nodes {
      ... on Repository {
        owner { login }
        name createdAt visibility isFork primaryLanguage { name }
      }
    }
  }
  reviews: search(type: ISSUE, query: $reviews, first: 1) { issueCount }
}`;

interface PublicRepo {
  owner: { login: string };
  name: string;
  createdAt: string;
  visibility: string;
  isFork: boolean;
  primaryLanguage: { name: string } | null;
}

interface Summary {
  user: { id: string; login: string; createdAt: string };
  works: { repositoryCount: number; nodes: (PublicRepo | null)[] };
  reviews: { issueCount: number };
}

function reviewQuery(login: string, from: string, to: string) {
  return `is:pr is:public reviewed-by:${login} -author:${login} created:${from}..${to}`;
}

function selectWorks(summary: Summary, from: string, to: string) {
  const works: AnnualRepository[] = [];
  for (const node of summary.works.nodes) {
    if (!node || node.visibility !== "PUBLIC" || node.isFork !== false ||
      node.owner?.login.toLowerCase() !== summary.user.login.toLowerCase()) continue;
    const repo = {
      name: node.name,
      created: node.createdAt.slice(0, 10),
      language: node.primaryLanguage?.name ?? null,
    };
    if (isAnnualRepository(repo, from, to)) works.push(repo);
  }
  return works.sort((a, b) => a.created.localeCompare(b.created));
}

// Only the collaboration theme needs a histogram. One batched request, no per-month waterfall.
async function reviewMonths(snapshot: AnnualSnapshot, to: string, token: string, signal: AbortSignal) {
  const variables: Record<string, string> = {};
  const months = Array.from({ length: Number(to.slice(5, 7)) }, (_, i) => `m${i + 1}`);
  months.forEach((key, i) => {
    const start = new Date(Date.UTC(snapshot.year, i, 1)).toISOString().slice(0, 10);
    const last = new Date(Date.UTC(snapshot.year, i + 1, 0)).toISOString().slice(0, 10);
    variables[key] = reviewQuery(snapshot.login, start, last < to ? last : to);
  });
  const query = `query ReviewMonths(${months.map(key => `$${key}: String!`).join(", ")}) {
    ${months.map(key => `${key}: search(type: ISSUE, query: $${key}, first: 1) { issueCount }`).join("\n")}
  }`;
  try {
    const { data } = await executeGraphQLWithToken<Record<string, { issueCount: number }>>(
      token, query, variables, 4500, signal,
    );
    const totals = Array.from({ length: 12 }, (_, i) => i < months.length ? data[months[i]]?.issueCount : 0);
    if (totals.every(isCount) && totals.reduce((a, b) => a + b, 0) === snapshot.reviewed) return totals;
    // GitHub search results can move between requests. Never distribute a difference by hand.
    logWarn("annual.reviews.inconsistent");
  } catch {
    logWarn("annual.reviews.unavailable");
  }
  return undefined;
}

export async function fetchAnnualSnapshot(
  env: Pick<Bindings, "GITHUB_TOKENS" | "KV">,
  login: string,
  year: number,
  to: string,
): Promise<AnnualSnapshot> {
  const from = `${year}-01-01`;
  const controller = new AbortController();
  const budget = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
  try {
    const [contributions, { data, token }] = await Promise.all([
      fetchPublicCalendar(login, from, to, budget),
      queryGitHub<Summary>(
        { githubTokens: env.GITHUB_TOKENS, kv: env.KV },
        SUMMARY_QUERY,
        {
          login,
          works: `user:${login} is:public fork:false created:${from}..${to} sort:stars-desc`,
          reviews: reviewQuery(login, from, to),
        },
        budget,
      ),
    ]);
    if (data.user.login.toLowerCase() !== login.toLowerCase()) {
      throw new GitHubUpstreamError("Login changed during annual lookup");
    }
    const snapshot: AnnualSnapshot = {
      version: 1,
      year,
      login: data.user.login,
      joined: data.user.createdAt.slice(0, 10),
      contributions,
      repositoryCount: data.works.repositoryCount,
      repositories: selectWorks(data, from, to),
      reviewed: data.reviews.issueCount,
    };
    if (snapshot.joined > to) throw new AccountTooNewError();
    if (!isAnnualSnapshot(snapshot, year)) throw new GitHubUpstreamError("Invalid annual data");
    const { kind } = annualFeature(snapshot);
    if (kind === "review") {
      snapshot.reviewMonths = await reviewMonths(snapshot, to, token, budget);
    } else if (kind === "streak") {
      snapshot.nightSample = await sampleNights(data.user.id, from, to, token, budget);
    }
    return snapshot;
  } finally {
    controller.abort();
  }
}

export class AccountTooNewError extends Error {}
