/** Thin or regular progress bar. `tone` = lime (default) or pink for tier things. */
export function Progress({
  value, max, tone = "lime", thick = false, label,
}: { value: number; max: number; tone?: "lime" | "pink"; thick?: boolean; label?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={`w-full overflow-hidden rounded-full bg-raise ${thick ? "h-2.5" : "h-1"}`}
    >
      <div className={`fan-bar h-full rounded-full ${tone === "pink" ? "bg-pink" : "bg-accent"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}
