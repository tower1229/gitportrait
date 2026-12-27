import { logWarn } from "@/api/utils/logger";

// A single writer may acquire an absent or expired lease. Never delete by
// resource alone: the original request could outlive a replacement lease.
export async function acquireGenerationLock(db: D1Database, resource: string, ttlMs: number) {
  const now = Date.now();
  const token = crypto.randomUUID();
  const expiresAt = now + ttlMs;
  const row = await db.prepare(`
    INSERT INTO ai_generation_locks (resource, token, expires_at) VALUES (?, ?, ?)
    ON CONFLICT(resource) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at
    WHERE expires_at <= ?
    RETURNING token
  `).bind(resource, token, expiresAt, now).first<{ token: string }>();
  if (!row) return null;

  return {
    resource, token, expiresAt,
    async release() {
      try {
        await db.prepare("DELETE FROM ai_generation_locks WHERE resource = ? AND token = ?")
          .bind(resource, token).run();
      } catch (error) {
        logWarn("guardrails.lock_release_failed", { resource, error });
      }
    },
  };
}

export type GenerationLock = NonNullable<Awaited<ReturnType<typeof acquireGenerationLock>>>;
