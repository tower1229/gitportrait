/* global AbortSignal, Headers, Response, URL, fetch */
// Never run the Worker's unmodified contributionsCollection with a PAT.
// It may have access to private activity, even on another user's profile.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { fetchCalendar } from "./calendar.mjs";

export const githubURL = "https://api.github.com/graphql";
export const loginPattern = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const reviewedQuery = "bfa98a4776b32ba09fa0bfd485eab42662baf7fee456401cf256fef2489897bf";

export function publicQuery(query) {
  if (createHash("sha256").update(query).digest("hex") !== reviewedQuery) {
    throw new Error("Review the changed GitHub profile query before use");
  }
  const repos = query.slice(0, query.indexOf("    contributionsCollection {"))
    .replace("repositoriesContributedTo(", "repositoriesContributedTo(privacy: PUBLIC,")
    .replace("... on Repository {", "... on Repository { visibility");
  return repos + "  }\n  rateLimit { cost remaining resetAt }\n}";
}

function token() {
  const env = parseEnv(readFileSync(new URL("../../.dev.vars", import.meta.url), "utf8"));
  return env.GITHUB_TOKENS?.split(",").map(t => t.trim()).find(Boolean);
}

async function githubUser(query, login) {
  const key = token();
  if (!key) throw new Error("Missing GitHub token");
  const response = await fetch(githubURL, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(9000),
    headers: {
      authorization: "Bearer " + key,
      "content-type": "application/json", "user-agent": "GitPortrait-local98",
    },
    body: JSON.stringify({ query, variables: { login } }),
  });
  if (!response.ok) return new Response(null, { status: response.status });
  const result = await response.json();
  if (result.errors?.length || !result.data?.user) return Response.json(result);

  const user = result.data.user;
  user.pinnedItems.nodes = user.pinnedItems.nodes.filter(repo => repo?.visibility === "PUBLIC");
  const first = new Date(user.createdAt).getUTCFullYear();
  const now = new Date().getUTCFullYear();
  if (!Number.isFinite(first) || first > now || first < 2007) throw new Error("Invalid account year");

  // The authenticated request is complete. Calendars are always anonymous.
  const calendar = await fetchCalendar(login);
  user.contributionsCollection = {
    contributionCalendar: calendar,
    contributionYears: Array.from({ length: Math.min(10, now - first + 1) }, (_, i) => now - i),
  };
  const headers = new Headers();
  for (const name of ["x-ratelimit-remaining", "x-ratelimit-reset"]) {
    if (response.headers.has(name)) headers.set(name, response.headers.get(name));
  }
  return Response.json(result, { headers });
}

async function annualTotals(login, years) {
  const user = {};
  const deadline = Date.now() + 7350;
  const queue = [...years];
  // Keep concurrency low. Missing a complete year invokes the existing Worker
  // yearsPartial path, which labels only the recent twelve months as available.
  async function next() {
    while (queue.length && Date.now() < deadline) {
      const year = queue.shift();
      user["y" + year] = { contributionCalendar: await fetchCalendar(login, year) };
    }
  }
  try {
    await Promise.all([next(), next(), next()]);
    if (Object.keys(user).length !== years.length) throw new Error("Incomplete calendar");
    return Response.json({ data: { user } });
  } finally {
    queue.length = 0;
  }
}

// Only accept the two shapes produced by the compiled Worker. Never forward
// annual queries to the authenticated endpoint, regardless of their contents.
export async function githubResponse(request) {
  const { query, variables } = await request.json();
  const login = variables?.login;
  if (typeof login !== "string" || !loginPattern.test(login)) return new Response(null, { status: 403 });
  if (query.includes("top5:")) return githubUser(publicQuery(query), login);
  const years = Array.from(query.matchAll(/y(\d{4}): contributionsCollection\(from:/g), m => Number(m[1]));
  if (!years.length || years.length > 10 || years.some(y => y < 2007 || y > new Date().getUTCFullYear())) {
    return new Response(null, { status: 403 });
  }
  return annualTotals(login, years);
}
