"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Bottom sheet (or full-height with `full`). Backdrop tap, Escape and the X close it. */
export function Sheet({
  open, onClose, title, children, full = false,
}: { open: boolean; onClose: () => void; title?: string; children: ReactNode; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-center">
      <button aria-label="Închide" className="fan-fade-in absolute inset-0 bg-black/70" onClick={onClose} tabIndex={-1} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`fan-sheet-in relative mt-auto flex w-full max-w-[430px] flex-col overflow-hidden border border-line bg-[#0f0f0f] outline-none ${
          full ? "h-dvh rounded-none" : "max-h-[88dvh] rounded-t-3xl"
        }`}
      >
        <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-5 pt-[env(safe-area-inset-top)]">
          <h2 className="font-display text-[15px] font-semibold uppercase tracking-wide">{title}</h2>
          <button aria-label="Închide" onClick={onClose} className="-mr-2 flex size-11 items-center justify-center rounded-full text-dim hover:text-foreground">
            <X size={22} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+20px)]">{children}</div>
      </div>
    </div>
  );
}
