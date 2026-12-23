import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  ProfileDataResponse,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { requestMessage, streamSoul, type SoulStatus } from "@/lib/profile";
import { Verification } from "./Verification";

function Thinking({ status }: { status: SoulStatus }) {
  const { t } = useTranslation();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now() - status.elapsedMs;
    const tick = () =>
      setElapsed(Math.floor((performance.now() - start) / 1000));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [status.elapsedMs]);

  const composing = status.phase === "composing";
  const heat = composing ? 1 : Math.min(0.92, elapsed / 24);
  return (
    <div className="gp-thinking">
      <span role="status">
        {t(composing ? "cinema.composing" : "cinema.thinking")}
      </span>
      <span>{t("cinema.elapsed", { seconds: elapsed })}</span>
      <div
        style={{
          backgroundColor: `color-mix(in srgb, #64baff, #ffc358 ${heat * 100}%)`,
        }}
      />
    </div>
  );
}

export function SoulReading({
  profile,
  onReady,
}: {
  profile: ProfileDataResponse;
  onReady: (result: SoulPortraitResult) => void;
}) {
  const { t } = useTranslation();
  const siteKey = profile.runtimeConfig?.turnstileSiteKey;
  const [error, setError] = useState(
    profile.runtimeConfig?.soulDailyExhausted ? "cinema.cap" : ""
  );
  const [token, setToken] = useState<string>();
  const [status, setStatus] = useState<SoulStatus>({
    type: "status",
    phase: "connecting",
    elapsedMs: 0,
  });
  const login = profile.identity.login;

  useEffect(() => {
    if (error || (siteKey && !token)) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(180000),
    ]);
    // Skip the abandoned first effect in development StrictMode.
    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const soul = await streamSoul(login, token, signal, setStatus);
        if (!controller.signal.aborted) onReady(soul);
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(requestMessage(reason, "cinema.soulFailed"));
      }
    });
    return () => controller.abort();
  }, [error, siteKey, token, login, onReady]);

  if (error)
    return (
      <div className="gp-notice" role="status">
        <span>
          {t(error)} {t("cinema.available")}
        </span>
        {error !== "cinema.cap" && (
          <button
            onClick={() => {
              setToken(undefined);
              setStatus({ type: "status", phase: "connecting", elapsedMs: 0 });
              setError("");
            }}
          >
            {t("cinema.retry")}
          </button>
        )}
      </div>
    );
  if (siteKey && !token)
    return (
      <Verification
        siteKey={siteKey}
        onToken={setToken}
        onFailure={() => setError("cinema.verifyFailed")}
      />
    );
  return <Thinking status={status} />;
}
