import type { Bindings } from "@/shared/types/bindings";
import type { PortraitGenerationResult, ProfileDataResponse } from "@/shared/types/profile";
import { reserveDailyCap } from "../anti-abuse/daily-cap";
import { acquireGenerationLock } from "../anti-abuse/generation-lock";
import type { SoulCard } from "../soul/character-visual";
import { buildCinematicPortraitPrompt } from "./cinematic-prompt";
import { ImageClientFactory, ImageConfigFactory } from "./image-clients/image-factory";
import {
  checkPortraitQuota,
  portraitLockTtlMs,
  portraitBusy,
  portraitCapExhausted,
  PortraitServiceError,
  quotaAfterDraw,
  verifyPortraitReservation,
} from "./portrait-quota";
import { markPortraitReservationFailed, startPortrait, storePortrait } from "./portrait-storage";

export { getPublicPortraitsByUsername } from "./portrait-storage";
export { PortraitServiceError } from "./portrait-quota";

export async function getFreePortraitQuotaStatus(
  env: Bindings,
  profile: ProfileDataResponse,
  sessionUser: { id: string; username: string } | null,
) {
  const { status } = await checkPortraitQuota(env, profile, sessionUser);
  return status;
}

export async function generateFreeOwnerPortrait(
  env: Bindings,
  profile: ProfileDataResponse,
  soul: SoulCard,
  sessionUser: { id: string; username: string }
): Promise<PortraitGenerationResult> {
  const { status, denial } = await checkPortraitQuota(env, profile, sessionUser);
  if (denial) throw denial;

  if (!env.R2) {
    throw new PortraitServiceError("图像存储暂不可用", 503, "R2_UNAVAILABLE");
  }

  const prompt = buildCinematicPortraitPrompt(soul);
  if (!prompt) {
    throw new PortraitServiceError(
      "角色卡缺少可识别的作品或人物，暂时无法绘制剧照。",
      400,
      "PORTRAIT_SOURCE_MISSING"
    );
  }

  const lock = await acquireGenerationLock(env.DB, `portrait:${sessionUser.id}`, portraitLockTtlMs(env));
  if (!lock) throw portraitBusy();

  let portraitId: string | undefined;
  let reservation: Awaited<ReturnType<typeof reserveDailyCap>> = null;
  let stage: "image" | "upload" | null = null;
  let portrait;
  let userUsed;
  try {
    const started = await startPortrait(env.DB, sessionUser.id, soul);
    portraitId = started.id;
    userUsed = await verifyPortraitReservation(env, sessionUser.id, status.userLimit);
    reservation = await reserveDailyCap(env, "portrait");
    if (!reservation) throw portraitCapExhausted();

    stage = "image";
    const imageConfig = ImageConfigFactory.createConfig(env);
    // Leave time for the upload and the final conditional update.
    const budgetMs = lock.expiresAt - Date.now() - 5_000;
    if (budgetMs <= 0) throw new Error("Portrait lease expired");
    const signal = AbortSignal.timeout(budgetMs);
    const generated = await ImageClientFactory.executeWithFallback(
      imageConfig,
      (client) => {
        signal.throwIfAborted();
        return client.generateImage({ prompt, aspectRatio: "3:4", signal });
      },
    );

    stage = "upload";
    portrait = await storePortrait(
      env, started, lock, { id: sessionUser.id, username: profile.identity.login },
      soul, generated.base64, imageConfig.image.provider,
    );
  } catch (error) {
    await reservation?.refund();
    if (portraitId) {
      await markPortraitReservationFailed(
        env.DB, portraitId, stage, error instanceof Error ? error.message : String(error),
      );
    }
    throw error;
  } finally {
    await lock.release();
  }

  // R2 + D1 have committed. No additional reads can turn success into failure.
  return { ...portrait, quota: quotaAfterDraw(status, userUsed, reservation.status, portrait) };
}
