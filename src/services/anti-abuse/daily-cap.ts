import { logWarn } from "@/api/utils/logger";
import type { Bindings } from "@/shared/types/bindings";
import { getGuardrailLimits, getUtcDateKey } from "./guardrails";

type Kind = "soul" | "portrait";
type CapEnv = Pick<Bindings, "DB" | "KV" | "DAILY_AI_TEXT_LIMIT" | "DAILY_PORTRAIT_LIMIT">;

function dailyLimit(env: CapEnv, kind: Kind) {
  const limits = getGuardrailLimits(env);
  return kind === "soul" ? limits.dailyAiTextLimit : limits.dailyPortraitLimit;
}

function status(used: number, limit: number) {
  return { used, limit, remaining: Math.max(0, limit - used), exhausted: used >= limit };
}

export type DailyCapStatus = ReturnType<typeof status>;

async function readUsage(env: CapEnv, bucket: string): Promise<number> {
  const row = await env.DB.prepare("SELECT used FROM ai_daily_usage WHERE bucket = ?")
    .bind(bucket).first<{ used: number }>();
  if (row) return row.used;

  // On the upgrade day only, carry over the old UTC counter. Reads (including
  // profile GETs) never seed a row. The first successful reservation does.
  const legacy = await env.KV?.get(bucket);
  if (!legacy) return 0;
  const used = Number(legacy);
  if (!Number.isSafeInteger(used) || used < 0) throw new Error("Invalid legacy AI usage");
  return used;
}

export async function getDailyGlobalCapStatus(env: CapEnv, kind: Kind): Promise<DailyCapStatus> {
  const limit = dailyLimit(env, kind);
  if (!limit) return status(0, 0);
  const used = await readUsage(env, `daily_cap:${kind}:${getUtcDateKey()}`);
  return status(used, limit);
}

// The public profile can render without AI. Keep the actual admission path strict.
export async function isDailyCapBlocked(env: CapEnv, kind: Kind) {
  try {
    return (await getDailyGlobalCapStatus(env, kind)).exhausted;
  } catch (error) {
    logWarn("guardrails.status_unavailable", { kind, error });
    return true;
  }
}

export async function reserveDailyCap(env: CapEnv, kind: Kind) {
  const limit = dailyLimit(env, kind);
  if (!limit) return null;
  const bucket = `daily_cap:${kind}:${getUtcDateKey()}`;
  const used = await readUsage(env, bucket);
  if (used >= limit) return null;

  // The conditional write arbitrates concurrent requests, including first use.
  // RETURNING the last available unit is a success even though remaining is 0.
  const row = await env.DB.prepare(`
    INSERT INTO ai_daily_usage (bucket, used) VALUES (?, ?)
    ON CONFLICT(bucket) DO UPDATE SET used = used + 1 WHERE used < ?
    RETURNING used, epoch
  `).bind(bucket, used + 1, limit).first<{ used: number; epoch: number }>();
  if (!row) return null;

  let refunded = false;
  return {
    status: status(row.used, limit),
    async refund() {
      if (refunded) return;
      refunded = true;
      try {
        // Never debit tomorrow's bucket or a new budget after an operator reset.
        await env.DB.prepare(`
          UPDATE ai_daily_usage SET used = used - 1
          WHERE bucket = ? AND epoch = ? AND used > 0
        `).bind(bucket, row.epoch).run();
      } catch (error) {
        logWarn("guardrails.daily_refund_failed", { bucket, error });
      }
    },
  };
}
