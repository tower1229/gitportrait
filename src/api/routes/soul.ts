import { Hono } from "hono";
import type { Bindings } from "@/shared/types/bindings";
import { logError } from "../utils/logger";
import { errorResponse, HttpStatus } from "../utils/response";
import { parseGenerationRequest } from "./generation-request";
import { getCachedSoulPortrait } from "../../services/soul/soul-cache";
import {
  checkAndConsumeIpRateLimit,
  extractClientIp,
  verifyTurnstileToken,
} from "../../services/anti-abuse/guardrails";
import {
  isValidGitHubUsername,
  normalizeGitHubUsername,
  ProfileNotFoundError,
} from "../../services/github/graphql-profile-fetcher";
import { getDailyGlobalCapStatus } from "../../services/anti-abuse/daily-cap";
import { prepareSoulGeneration } from "../../services/soul/soul-service";
import type { SoulStreamEvent } from "../../services/soul/soul-provider";

export const soulRoutes = new Hono<{ Bindings: Bindings }>();

const headers = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
};

function cachedReading(result: Extract<SoulStreamEvent, { type: "done" }>["result"]) {
  return new Response(`data: ${JSON.stringify({ type: "done", result })}\n\n`, { headers });
}

function streamReading(
  username: string,
  run: (send: (event: SoulStreamEvent) => void) => Promise<void>,
) {
  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: SoulStreamEvent) => {
        if (!cancelled) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      try {
        await run(send);
      } catch (error) {
        logError("profile.soul.generation_failed", { username, error });
        send({
          type: "error",
          code: "SOUL_GENERATION_FAILED",
          message: "灵魂解读暂时中断，请稍后重试。",
        });
      } finally {
        if (!cancelled) controller.close();
      }
    },
    cancel() {
      cancelled = true;
    },
  });
  return new Response(stream, { headers });
}

soulRoutes.post("/:username/soul/stream", async (c) => {
  const username = normalizeGitHubUsername(c.req.param("username") || "");
  if (!isValidGitHubUsername(username)) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "GitHub 用户名无效");
  }

  const input = await parseGenerationRequest(c);
  if (input instanceof Response) return input;
  const cached = await getCachedSoulPortrait(c.env.KV, username);
  if (cached) return cachedReading(cached);

  const clientIp = extractClientIp(c.req.raw.headers);
  const turnstile = await verifyTurnstileToken(
    c.env,
    input.turnstileToken,
    clientIp
  );
  if (!turnstile.ok) {
    return c.json(
      { error: turnstile.reason, code: "TURNSTILE_REQUIRED" },
      HttpStatus.FORBIDDEN
    );
  }

  const exhausted = () => c.json({
    error: "今日全站免费 AI 灵魂解读额度已满，明日 UTC 0 点恢复（硬核数据卡仍可照常使用）。",
    code: "DAILY_CAP_EXHAUSTED",
  }, HttpStatus.TOO_MANY_REQUESTS);

  try {
    if ((await getDailyGlobalCapStatus(c.env, "soul")).exhausted) return exhausted();
    const ip = await checkAndConsumeIpRateLimit(c.env.KV, clientIp, "soul");
    if (!ip.allowed) {
      return c.json({ error: ip.reason, code: ip.code }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const generation = await prepareSoulGeneration(c.env, username);
    if (generation.kind === "cached") return cachedReading(generation.result);
    if (generation.kind === "exhausted") return exhausted();
    if (generation.kind === "busy") {
      return c.json({
        error: "该账号正在生成灵魂解读，请 10 秒后刷新查看。",
        code: "SOUL_IN_PROGRESS",
      }, HttpStatus.CONFLICT);
    }
    return streamReading(username, generation.run);
  } catch (error) {
    if (error instanceof ProfileNotFoundError) {
      return c.json({ error: error.message, code: error.code }, HttpStatus.NOT_FOUND);
    }
    logError("profile.soul.prepare_failed", { username, error });
    return errorResponse(c, HttpStatus.SERVICE_UNAVAILABLE, "暂时无法生成灵魂解读，请稍后重试。");
  }
});
