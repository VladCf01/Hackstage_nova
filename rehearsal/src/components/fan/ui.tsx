import type { ReactNode } from "react";
import { Lock } from "lucide-react";

export const btnPrimary =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[15px] font-bold text-black transition-[transform,opacity] duration-150 ease-out active:scale-[.98] disabled:opacity-40";
export const btnGhost =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-4 text-[14px] font-semibold text-foreground transition-colors duration-150 hover:border-dim active:scale-[.98] disabled:opacity-40";
export const btnPink =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-pink px-5 text-[15px] font-bold text-black transition-[transform,opacity] duration-150 ease-out active:scale-[.98] disabled:opacity-40";
export const field =
  "min-h-12 w-full rounded-xl border border-line bg-black px-4 text-[16px] text-foreground outline-none placeholder:text-dim focus:border-accent";

export function Card({ children, className = "", tone }: { children: ReactNode; className?: string; tone?: "pink" | "lime" }) {
  const border = tone === "pink" ? "border-pink/50" : tone === "lime" ? "border-accent/50" : "border-line";
  return <section className={`rounded-2xl border ${border} bg-panel p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="font-display text-[13px] font-semibold uppercase tracking-[.08em] text-foreground">{children}</h2>
      {aside}
    </div>
  );
}

/** Marks mocked data. */
export function Demo() {
  return <span className="ml-1.5 inline-block rounded border border-dim/60 px-1 py-px align-middle text-[12px] font-semibold uppercase leading-none tracking-wide text-dim">demo</span>;
}

export function TierTag({ children = "Tier" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-pink/60 px-2 py-0.5 text-[12px] font-bold uppercase tracking-wide text-pink">
      {children}
    </span>
  );
}

export function LockedLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[13px] leading-snug text-pink">
      <Lock size={15} aria-hidden className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Small accent text button, 44px tall hit area. */
export const linkBtn = "inline-flex min-h-11 items-center text-[13px] font-semibold text-accent hover:underline underline-offset-2";

export function ErrorLine({ children, id }: { children: ReactNode; id?: string }) {
  return <p id={id} role="alert" className="text-[14px] leading-snug text-red-300">{children}</p>;
}
