import { useEffect, useState } from "react";
import type {
  ProfileView,
  SoulPortraitResult,
} from "@/shared/types/profile";
import {
  DAILY_CAP_MESSAGE,
  requestMessage,
  streamSoul,
  type SoulStatus,
} from "@/lib/profile";
import { Verification } from "./Verification";

function Thinking({ status }: { status: SoulStatus }) {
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
        {composing ? "正在雕琢灵魂判词…" : "正在深度凝视代码轨迹"}
      </span>
      <span>已推演 {elapsed} 秒</span>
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
  profile: ProfileView;
  onReady: (result: SoulPortraitResult) => void;
}) {
  const siteKey = profile.runtimeConfig?.turnstileSiteKey;
  const [error, setError] = useState(
    profile.runtimeConfig?.soulDailyExhausted ? DAILY_CAP_MESSAGE : ""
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
          setError(requestMessage(reason, "解读暂时中断。"));
      }
    });
    return () => controller.abort();
  }, [error, siteKey, token, login, onReady]);

  if (error)
    return (
      <div className="gp-notice" role="status">
        <span>
          {error} 仍可自选指标并保存海报。
        </span>
        {error !== DAILY_CAP_MESSAGE && (
          <button
            onClick={() => {
              setToken(undefined);
              setStatus({ type: "status", phase: "connecting", elapsedMs: 0 });
              setError("");
            }}
          >
            重试
          </button>
        )}
      </div>
    );
  if (siteKey && !token)
    return (
      <Verification
        siteKey={siteKey}
        onToken={setToken}
        onFailure={() => setError("验证未通过，请重试。")}
      />
    );
  return <Thinking status={status} />;
}
