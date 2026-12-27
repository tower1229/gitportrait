type EdgeContext = {
  request: Request & { eo?: { clientIp?: string } };
  env: { WORKER_ORIGIN?: string; EDGE_ORIGIN_SECRET?: string };
};

const forwardedHeaders = [
  "accept", "accept-language", "authorization", "content-type", "cookie",
  "if-match", "if-none-match", "if-modified-since", "origin", "range",
  "referer", "sec-fetch-dest", "sec-fetch-mode", "sec-fetch-site", "user-agent",
];

function unavailable() {
  return new Response("暂时无法连接服务，请稍后再试。", {
    status: 502,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

// Some GETs consume an OAuth code. Only replay specific read-only routes.
function canRetry(request: Request, path: string) {
  if (request.method !== "GET" || request.headers.has("authorization")) return false;
  return ["/api/health", "/api/auth/get-session", "/wallpapers.json"].includes(path)
    || ["/p/", "/year/", "/static/wall/", "/api/year/", "/api/profile/", "/api/ai/portrait/view/"]
      .some(prefix => path.startsWith(prefix));
}

async function fetchOrigin(request: Request, target: URL, headers: Headers) {
  const readOnly = canRetry(request, target.pathname);
  // HTML shells, archive reads and session checks should not wait on the AI budget.
  // A cold profile API call may still need to query GitHub.
  const readBudget = target.pathname.startsWith("/api/profile/") ? 20_000 : 7_000;
  const readTimeout = readOnly ? readBudget : 90_000;
  const send = (connectTimeout: number) => {
    const init = {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
      cache: "no-store",
      // EdgeOne defaults to 3s for connections and 15s between reads.
      eo: { timeoutSetting: { connectTimeout, readTimeout, writeTimeout: 30_000 } },
    } satisfies RequestInit & { eo: { timeoutSetting: Record<string, number> } };
    return fetch(target.href, init);
  };
  if (!readOnly) return send(10_000);
  const response = await send(4_000).catch(() => null);
  if (response && ![502, 503, 504].includes(response.status)) return response;
  if (response?.headers.has("retry-after") || response?.headers.has("x-request-id")) return response;
  await response?.body?.cancel();
  return send(8_000);
}

/** Only installed on GitPortrait's dynamic routes. Never follow OAuth redirects with credentials. */
export default async function onRequest({ request, env }: EdgeContext): Promise<Response> {
  const ip = request.eo?.clientIp;
  const key = env.EDGE_ORIGIN_SECRET;
  if (!ip || !key || key.length < 32 || !env.WORKER_ORIGIN) return unavailable();

  try {
    const target = new URL(env.WORKER_ORIGIN);
    const url = new URL(request.url);
    if (target.protocol !== "https:" || target.host === url.host || target.origin !== env.WORKER_ORIGIN) {
      return unavailable();
    }
    target.pathname = url.pathname;
    target.search = url.search;
    const headers = new Headers();
    for (const name of forwardedHeaders) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    headers.set("x-gp-edge-key", key);
    headers.set("x-gp-edge-ip", ip);
    // Preserve separate Set-Cookie headers, streaming responses and status codes.
    return await fetchOrigin(request, target, headers);
  } catch {
    // Do not expose upstream addresses, request data or credentials in error responses.
    return unavailable();
  }
}
