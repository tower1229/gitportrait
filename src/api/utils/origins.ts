export const DEV_ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:8787",
  "http://localhost:8797",
  "http://127.0.0.1:8797",
  "http://127.0.0.1:3000",
] as const;

const DEV_ALLOWED_ORIGIN_SET = new Set<string>(DEV_ALLOWED_ORIGINS);
const LOCAL_DEV_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function parseOrigin(
  rawUrl?: string
): { origin: string; hostname: string } | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return {
      origin: parsed.origin,
      hostname: parsed.hostname.toLowerCase(),
    };
  } catch {
    return null;
  }
}

/**
 * Local dev origins are only allowed when APP_URL is unset or points to localhost / loopback.
 * A malformed non-empty APP_URL fails closed.
 */
export function isLocalDevAppUrl(appUrl?: string): boolean {
  const trimmed = appUrl?.trim();
  if (!trimmed) return true;
  const parsed = parseOrigin(trimmed);
  if (!parsed) return false;
  return LOCAL_DEV_HOSTNAMES.has(parsed.hostname);
}

export function resolveAllowedCorsOrigin(
  origin: string,
  appUrl?: string
): string | null {
  if (!origin) return null;
  const parsedApp = parseOrigin(appUrl);
  if (parsedApp && parsedApp.origin === origin) {
    return origin;
  }
  if (isLocalDevAppUrl(appUrl) && DEV_ALLOWED_ORIGIN_SET.has(origin)) {
    return origin;
  }
  return null;
}

export function resolveTrustedOrigins(appUrl?: string): string[] {
  const origins = new Set<string>();
  const parsedApp = parseOrigin(appUrl);
  if (parsedApp) {
    origins.add(parsedApp.origin);
    // The preview proxies /api locally. GitHub still calls back on port 3000.
    if (parsedApp.origin === "http://localhost:3000") {
      origins.add("http://localhost:3001");
    }
  }
  if (isLocalDevAppUrl(appUrl)) {
    for (const devOrigin of DEV_ALLOWED_ORIGINS) {
      origins.add(devOrigin);
    }
  }
  return Array.from(origins);
}
