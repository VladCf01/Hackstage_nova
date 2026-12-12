"use client";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CircleAlert } from "lucide-react";
import { spring } from "../motion";

interface ToastItem { id: number; text: string; kind: "ok" | "error" }
const ToastCtx = createContext<(text: string, kind?: "ok" | "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const push = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    const id = nextId.current++;
    setItems((x) => [...x.slice(-2), { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "error" ? 5000 : 4200);
  }, []);
  const dismiss = (id: number) => setItems((x) => x.filter((t) => t.id !== id));
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto flex w-full max-w-[430px] flex-col gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)]"
      >
        <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, transition: { duration: 0.18 } }}
            transition={spring}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.6, bottom: 0 }}
            onDragEnd={(_, info) => { if (info.offset.y < -24) dismiss(t.id); }}
            className={`pointer-events-auto flex cursor-grab touch-none items-center gap-2.5 rounded-2xl border px-4 py-3 text-[15px] font-medium shadow-[0_8px_30px_rgba(0,0,0,.6)] ${
              t.kind === "error" ? "border-red-500/60 bg-[#1a0c0c] text-red-200" : "border-accent/60 bg-tint text-foreground"
            }`}
          >
            {t.kind === "error" ? <CircleAlert size={18} className="shrink-0 text-red-400" /> : <Check size={18} className="shrink-0 text-accent" />}
            <span>{t.text}</span>
          </motion.div>
        ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
