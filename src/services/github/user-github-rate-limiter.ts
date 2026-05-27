import type { AnyKVNamespace } from "../cloudflare/kv-service";

export type GitHubRateLimitClass = "core" | "search";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs?: number;
  remaining?: number;
}

const LIMITS = {
  core: { max: 4800, windowMs: 60 * 60 * 1000 },
  search: { max: 30, windowMs: 60 * 1000 },
} as const;

export class UserGitHubRateLimiter {
  constructor(private kv: AnyKVNamespace | undefined) {}

  async consume(
    userId: string,
    endpointClass: GitHubRateLimitClass
  ): Promise<RateLimitResult> {
    if (!this.kv || !userId) {
      return { allowed: true };
    }

    const config = LIMITS[endpointClass];
    const windowStart = Math.floor(Date.now() / config.windowMs);
    const key = `github_rl:${userId}:${endpointClass}:${windowStart}`;

    const currentRaw = await this.kv.get(key);
    const current = currentRaw ? Number.parseInt(currentRaw, 10) : 0;

    if (current >= config.max) {
      const retryAfterMs =
        (windowStart + 1) * config.windowMs - Date.now();
      return {
        allowed: false,
        retryAfterMs: Math.max(retryAfterMs, 1000),
        remaining: 0,
      };
    }

    const next = current + 1;
    await this.kv.put(key, String(next), {
      expirationTtl: Math.ceil(config.windowMs / 1000) + 60,
    });

    return {
      allowed: true,
      remaining: config.max - next,
    };
  }
}

export function createUserGitHubRateLimiter(
  kv: AnyKVNamespace | undefined
): UserGitHubRateLimiter {
  return new UserGitHubRateLimiter(kv);
}
