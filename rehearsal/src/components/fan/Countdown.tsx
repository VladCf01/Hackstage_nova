"use client";
import { pad, useNow } from "./clock";

/** Time left until `to`. "3 zile 04:12:09" far out, "04:12:09" inside a day, `liveText` once it has passed. */
export function Countdown({ to, liveText = "acum", className }: { to: string; liveText?: string; className?: string }) {
  const now = useNow(1000);
  const left = Math.floor((new Date(to).getTime() - now) / 1000);
  if (left <= 0) return <span className={className}>{liveText}</span>;
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return (
    <span className={`tabular-nums ${className ?? ""}`}>
      {d > 0 ? `${d} ${d === 1 ? "zi" : "zile"} ` : ""}
      {hms}
    </span>
  );
}
