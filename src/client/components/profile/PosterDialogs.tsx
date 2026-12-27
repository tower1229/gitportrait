import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@/components/ui/Dialog";
import { renderPoster, type PosterInput } from "@/lib/poster";

interface FrameProps {
  label: string;
  share?: boolean;
  children: ReactNode;
  onClose: () => void;
}
function Frame({ label, share = false, children, onClose }: FrameProps) {
  return (
    <Dialog className="gp-viewer" label={label} onDismiss={onClose}>
      <div className="gp-viewer-box" data-share={share}>
        <div className="gp-viewer-title">
          <span>{label}</span>
          <button onClick={onClose} aria-label="关闭预览">
            <X size={22} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </Dialog>
  );
}

export function EnlargedPoster({
  snapshot,
  onClose,
}: {
  snapshot: PosterInput;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const name = snapshot.soul?.archetypeTitle || snapshot.profile.stats.influenceArchetypeZh;
  useLayoutEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    try {
      renderPoster(surface, snapshot, 1800);
    } catch {
      toast.error("海报预览失败，请重试。");
      onClose();
    }
    return () => {
      surface.width = surface.height = 0;
    };
  }, [snapshot, onClose]);
  return (
    <Frame label={`角色海报 · ${name}`} onClose={onClose}>
      <span className="gp-rendered">
        <canvas ref={canvas} aria-label={`@${snapshot.profile.identity.login} 的角色海报`} />
      </span>
    </Frame>
  );
}

export function SharePoster({
  url,
  includesPrivate,
  onClose,
}: {
  url: string;
  includesPrivate: boolean;
  onClose: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [feedback, setFeedback] = useState<"idle" | "copied" | "manual">("idle");
  function select() {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }
  const firstCopy = useRef(false);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("copied");
    } catch {
      select();
      setFeedback("manual");
    }
  }, [url]);

  // Keep the one-click shortcut. Select the URL for browsers without clipboard access.
  useLayoutEffect(() => {
    select();
    if (firstCopy.current) return;
    firstCopy.current = true;
    void copy();
  }, [copy]);
  useEffect(() => {
    if (feedback !== "copied") return;
    const timer = window.setTimeout(() => setFeedback("idle"), 2400);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  return (
    <Frame label="复制链接" share onClose={onClose}>
      <div className="gp-viewer-share">
        <p>
          {includesPrivate
            ? "分享只包含公开资料。所选封面、头像和指标保留在链接里。"
            : "公开链接会记录当前背景、头像和所选四项指标。"}
        </p>
        <label htmlFor="gp-share-link">海报链接</label>
        <textarea
          className="gp-share-input"
          id="gp-share-link"
          ref={field}
          rows={3}
          readOnly
          spellCheck={false}
          value={url}
          onClick={select}
        />
        {feedback === "manual" && <p role="status">请手动复制链接。可长按链接或使用复制快捷键。</p>}
        <button className="gp-save-main" onClick={copy} aria-live="polite">
          {feedback === "copied" ? (
            <>
              <Check size={16} aria-hidden /> 已复制链接
            </>
          ) : (
            <>
              <Copy size={16} aria-hidden /> 复制海报链接
            </>
          )}
        </button>
      </div>
    </Frame>
  );
}
