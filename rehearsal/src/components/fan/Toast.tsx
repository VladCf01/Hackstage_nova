"use client";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Check, CircleAlert } from "lucide-react";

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
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto flex w-full max-w-[430px] flex-col gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)]"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={`fan-toast-in flex items-center gap-2.5 rounded-xl border px-4 py-3 text-[15px] font-medium shadow-[0_8px_30px_rgba(0,0,0,.6)] ${
              t.kind === "error" ? "border-red-500/60 bg-[#1a0c0c] text-red-200" : "border-accent/60 bg-[#10150a] text-foreground"
            }`}
          >
            {t.kind === "error" ? <CircleAlert size={18} className="shrink-0 text-red-400" /> : <Check size={18} className="shrink-0 text-accent" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
