import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

interface Turnstile {
  render: (
    target: HTMLElement,
    options: {
      sitekey: string;
      theme: "dark";
      size: "flexible";
      language: string;
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
      "timeout-callback": () => void;
    }
  ) => string;
  remove: (id: string) => void;
}

let loading: Promise<Turnstile> | undefined;
function loadWidget() {
  const host = window as Window & { turnstile?: Turnstile };
  if (host.turnstile) return Promise.resolve(host.turnstile);
  if (!loading) {
    loading = new Promise<Turnstile>((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = window.setTimeout(fail, 15000);
      function fail() {
        window.clearTimeout(timeout);
        script.remove();
        loading = undefined;
        reject(new Error("人机验证暂时不可用"));
      }
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onerror = fail;
      script.onload = () => {
        window.clearTimeout(timeout);
        if (host.turnstile) resolve(host.turnstile);
        else fail();
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

// Each action mounts its own single-use challenge. Never reuse a soul token for a draw.
export function Verification({
  siteKey,
  onToken,
  onFailure,
}: {
  siteKey: string;
  onToken: (token: string) => void;
  onFailure: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onToken, onFailure });
  const { t } = useTranslation();
  useEffect(() => {
    callbacks.current = { onToken, onFailure };
  });
  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    function finish(token?: string) {
      if (!active) return;
      active = false;
      if (token) callbacks.current.onToken(token);
      else callbacks.current.onFailure();
    }
    loadWidget()
      .then((api) => {
        if (!active || !node.current) return;
        const id = api.render(node.current, {
          sitekey: siteKey,
          theme: "dark",
          size: "flexible",
          language: "zh-CN",
          callback: finish,
          "error-callback": () => finish(),
          "expired-callback": () => finish(),
          "timeout-callback": () => finish(),
        });
        dispose = () => api.remove(id);
      })
      .catch(() => finish());
    return () => {
      active = false;
      dispose?.();
    };
  }, [siteKey]);
  return (
    <div className="gp-verify">
      <p>{t("cinema.verify")}</p>
      <div ref={node} />
    </div>
  );
}
