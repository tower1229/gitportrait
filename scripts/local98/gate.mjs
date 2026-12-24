/* global Response, URL, Request */
// Miniflare entry point. Only the loopback front end holds this per-run secret.
import worker from "../../dist/worker/index.js";

// The public calendar supplies totals, not per-kind activity. Remove the core
// analyzer's zero defaults from the persisted public cache and all API results.
function publicProfile(profile) {
  if (profile.meta?.includesPrivate !== false) throw new Error("Expected public snapshots only");
  profile.meta.publicCalendar = true;
  profile.scores = null;
  for (const name of ["careerCommits", "careerPRs", "careerIssues", "careerReviews", "reviewToPrPct"]) {
    profile.stats[name] = null;
  }
  for (const entry of [...profile.yearlyTrend, profile.peakYear]) {
    if (entry) entry.commits = entry.prs = entry.issues = entry.reviews = null;
  }
  profile.prideMetrics = profile.prideMetrics.filter(m => m.key !== "careerCommits" && m.key !== "careerPRs");
  const best = [...profile.prideMetrics].sort((a, b) => b.prideScore - a.prideScore);
  profile.defaultPrideKeys = best.slice(0, 4).map(m => m.key);
  const total = profile.prideMetrics.find(m => m.key === "careerTotal");
  if (profile.meta.yearsPartial) {
    delete total.sublabelZh;
    profile.peakYear = null;
    profile.yearlyTrend = [];
    profile.meta.yearsCovered = 0;
  } else if (profile.identity.accountYears > profile.meta.yearsCovered) {
    total.labelZh = "近" + profile.meta.yearsCovered + "年贡献";
  }
  return profile;
}

export default {
  async fetch(request, env, ctx) {
    if (request.headers.get("x-local98") !== env.LOCAL_AUTH) return new Response(null, { status: 403 });
    const url = new URL(request.url);
    const headers = { "content-type": "application/json", "cf-connecting-ip": "127.0.0.1" };
    const incoming = new Request(url, { method: request.method, headers, body: request.body });
    // Only narrative results are versioned here. Preserve the profile cache,
    // IP limits and concurrency locks across local prompt revisions.
    const localKey = key => key.startsWith("soul_v8:zh:") ? env.SOUL_CACHE_PREFIX + key : key;
    const KV = {
      get: key => env.KV.get(localKey(key)),
      delete: key => env.KV.delete(localKey(key)),
      put(key, value, options) {
        if (key.startsWith("profile_v5:pub:")) value = JSON.stringify(publicProfile(JSON.parse(value)));
        return env.KV.put(localKey(key), value, options);
      },
    };
    const result = await worker.fetch(incoming, { ...env, KV }, ctx);
    if (result.ok && /^\/api\/profile\/[^/]+$/.test(url.pathname)) {
      return Response.json(publicProfile(await result.json()));
    }
    return result;
  },
};
