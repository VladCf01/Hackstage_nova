import type { ReactNode } from "react";
import { Lock } from "lucide-react";

const btnBase = "inline-flex items-center justify-center gap-2 rounded-full font-bold transition-[transform,opacity,background-color] duration-150 ease-out active:scale-[.98] disabled:opacity-40";
/** Pink pill: the everyday action. */
export const btnPrimary = `${btnBase} min-h-12 bg-accent px-6 text-[15px] text-black`;
/** White pill: the one main button of a screen (enter the room, continue). */
export const btnWhite = `${btnBase} min-h-13 bg-white px-6 text-[16px] text-black`;
/** Outline pill: the second choice. */
export const btnGhost = `${btnBase} min-h-11 border border-white/45 px-5 text-[14px] !font-semibold text-foreground hover:border-white`;
export const btnPink = `${btnBase} min-h-12 bg-pink px-6 text-[15px] text-black`;
export const field =
  "min-h-12 w-full rounded-3xl border border-line bg-sheet px-4 text-[16px] text-foreground outline-none placeholder:text-dim focus:border-accent";
/** Filter and choice chips: filled pink when picked, a light outline when not. */
export const chipOn = "border-accent bg-accent text-black";
export const chipOff = "border-white/35 text-foreground hover:border-white";

export function Card({ children, className = "", tone }: { children: ReactNode; className?: string; tone?: "pink" | "lime" }) {
  const border = tone === "pink" ? "border-pink/50" : tone === "lime" ? "border-accent/50" : "border-line";
  return <section className={`rounded-3xl border ${border} bg-panel p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="font-display text-[19px] font-extrabold leading-tight text-foreground">{children}</h2>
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

/** One quiet line for a members-only section: lock, label, a small pink pill. */
export function MembersOnly({ goPass, label = "Doar pentru membri" }: { goPass: () => void; label?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-3xl bg-panel p-3 pl-4">
      <Lock size={18} aria-hidden className="shrink-0 text-pink" />
      <p className="min-w-0 flex-1 text-[15px] font-semibold leading-tight">{label}</p>
      <button onClick={goPass} className={`${btnPink} !min-h-10 shrink-0 !px-4 !text-[14px]`}>Devino membru</button>
    </div>
  );
}

/** Small accent text button, 44px tall hit area. */
export const linkBtn = "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-[14px] font-semibold text-accent after:content-['→'] hover:underline underline-offset-2";

export function ErrorLine({ children, id }: { children: ReactNode; id?: string }) {
  return <p id={id} role="alert" className="text-[14px] leading-snug text-red-300">{children}</p>;
}
