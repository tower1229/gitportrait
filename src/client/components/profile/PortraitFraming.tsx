import { useLayoutEffect, useRef } from "react";
import { Scan, X } from "lucide-react";
import "./portrait-framing.css";

const framingLabel = "正在调整构图";

export function FramingStatus() {
  return (
    <span className="gp-framing-status" role="status">
      <span className="gp-framing-focus" aria-hidden="true">
        <Scan size={20} strokeWidth={1.6} />
      </span>
      {framingLabel}
    </span>
  );
}

// Fast recoveries should not flash a dialog or take focus away from a user
// who has already started interacting with another control.
export function FramingDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const timer = setTimeout(() => {
      if (document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      dialog.showModal();
      dialog.focus({ preventScroll: true });
    }, 500);
    return () => {
      clearTimeout(timer);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="gp-framing-dialog"
      aria-label={framingLabel}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div>
        <FramingStatus />
        <button
          type="button"
          aria-label="关闭提示，继续调整构图"
          onClick={() => ref.current?.close()}
        >
          <X size={17} />
        </button>
      </div>
    </dialog>
  );
}
