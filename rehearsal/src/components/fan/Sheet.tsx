"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { X } from "lucide-react";
import { spring } from "../motion";

/**
 * Bottom sheet (or full-height with `full`). Backdrop tap, Escape, the X, or dragging the handle down close it.
 * Slides in and out on a spring; respects reduced motion through MotionConfig.
 */
export function Sheet({
  open, onClose, title, children, full = false,
}: { open: boolean; onClose: () => void; title?: string; children: ReactNode; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useDragControls();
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

  return (
    <AnimatePresence propagate>
      {open && (
        <motion.div key="sheet" className="fixed inset-0 z-50 flex justify-center" exit={{ opacity: 1 }} transition={{ duration: 0.3 }}>
          <motion.button
            aria-label="Închide"
            className="absolute inset-0 bg-black/70"
            onClick={onClose}
            tabIndex={-1}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          />
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            initial={full ? { opacity: 0, y: 28 } : { y: "100%" }}
            animate={full ? { opacity: 1, y: 0 } : { y: 0 }}
            exit={full ? { opacity: 0, y: 28 } : { y: "100%" }}
            transition={spring}
            drag={full ? false : "y"}
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 650) onClose(); }}
            className={`relative mt-auto flex w-full max-w-[430px] flex-col overflow-hidden border border-line bg-sheet outline-none ${
              full ? "h-dvh rounded-none" : "max-h-[88dvh] rounded-t-3xl"
            }`}
          >
            {!full && (
              <div onPointerDown={(e) => drag.start(e)} className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 active:cursor-grabbing" aria-hidden>
                <span className="h-1 w-10 rounded-full bg-white/25" />
              </div>
            )}
            <div
              onPointerDown={full ? undefined : (e) => drag.start(e)}
              className={`flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-5 ${full ? "pt-[env(safe-area-inset-top)]" : "touch-none"}`}
            >
              <h2 className="font-display text-[19px] font-extrabold">{title}</h2>
              <button aria-label="Închide" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}
                className="-mr-2 flex size-11 items-center justify-center rounded-full text-dim transition-colors hover:text-foreground">
                <X size={22} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+20px)]">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
