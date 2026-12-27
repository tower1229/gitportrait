import { useLayoutEffect, useRef, type ReactNode } from "react";

interface Props {
  label: string;
  className: string;
  onDismiss: () => void;
  children: ReactNode;
}

export function Dialog({ label, className, onDismiss, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={className}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onPointerDown={(event) => {
        outside.current = event.target === dialog.current;
      }}
      onClick={(event) => {
        if (outside.current && event.target === dialog.current) onDismiss();
        outside.current = false;
      }}
    >
      {children}
    </dialog>
  );
}
