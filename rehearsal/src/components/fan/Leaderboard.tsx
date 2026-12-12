"use client";
import { num } from "./ro";
import type { MemberData } from "./FanApp";

/** The room's ranking, opened from the trophy next to the points in the header. */
export function Leaderboard({ data }: { data: MemberData }) {
  const { me, extras, leaderboard } = data;
  const inList = leaderboard.some((r) => r.fanId === me.fan.id);
  return (
    <>
    {/* The header shows the balance (after rewards); the ranking counts confirmed points earned, so say so. */}
    <p className="border-b border-line px-5 py-3 text-[13px] leading-snug text-dim">
      După punctele câștigate. Recompensele luate nu te coboară în clasament.
    </p>
    <ol className="divide-y divide-line">
      {leaderboard.map((r) => {
        const you = r.fanId === me.fan.id;
        return (
          <li key={r.fanId} className={`flex items-center gap-3 px-5 py-3 ${you ? "bg-[#10150a] shadow-[inset_3px_0_0_var(--color-accent)]" : ""}`}>
            <span className={`w-7 shrink-0 font-display text-[15px] font-bold tabular-nums ${r.rank <= 3 ? "text-accent" : "text-dim"}`}>{r.rank}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{you ? "Tu" : r.name}{you && <span className="text-dim"> · {r.name}</span>}</p>
              <p className="truncate text-[12px] text-dim">{r.city}</p>
            </div>
            <span className="font-display text-[15px] font-bold tabular-nums">{num(r.points)}</span>
          </li>
        );
      })}
      {extras.rank !== null && !inList && (
        <li className="flex items-center gap-3 bg-[#10150a] px-5 py-3 shadow-[inset_3px_0_0_var(--color-accent)]">
          <span className="w-7 shrink-0 font-display text-[15px] font-bold tabular-nums text-accent">{extras.rank}</span>
          <p className="min-w-0 flex-1 truncate text-[15px] font-medium">Tu · {me.fan.name}</p>
          <span className="font-display text-[15px] font-bold tabular-nums">{num(extras.confirmedEarned)}</span>
        </li>
      )}
    </ol>
    </>
  );
}
