"use client";
import { useState } from "react";
import { Check, Lock, Vote } from "lucide-react";
import { api } from "@/lib/client";
import { Countdown } from "./Countdown";
import { btnPink } from "./ui";
import { num } from "./ro";
import type { Act, PollView } from "./types";

/** The room's poll: buttons to vote; bars and percentages once you voted or it closed; greyed and locked for non-members. */
export function PollCard({ poll, act, goPass }: { poll: PollView; act: Act; goPass: () => void }) {
  const [busy, setBusy] = useState(false);
  const canVote = !poll.locked && !poll.closed && poll.myVote === null;
  const showBars = !poll.locked && poll.counts !== null && (poll.closed || poll.myVote !== null);
  const total = poll.total ?? 0;

  const choose = async (i: number) => {
    if (busy) return;
    setBusy(true);
    try {
      await act(() => api(`/api/polls/${poll.id}/vote`, "POST", { optionIndex: i }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl bg-panel p-5">
      <div className="flex items-center justify-between gap-3 text-[13px] text-dim">
        <span className="flex items-center gap-1.5">
          <Vote size={15} aria-hidden className={poll.closed ? "" : "text-accent"} /> Sondaj
        </span>
        {poll.closed ? <span>Închis</span> : <Countdown to={poll.closesAt} className="tabular-nums" liveText="Închis" />}
      </div>
      <h3 className="mt-2 font-display text-[18px] font-bold leading-tight">{poll.question}</h3>

      <div className="mt-4 flex flex-col gap-2">
        {showBars
          ? poll.options.map((o, i) => {
              const c = poll.counts![i] ?? 0;
              const pct = total > 0 ? Math.round((c / total) * 100) : 0;
              const mine = poll.myVote === i;
              return (
                <div key={i} className="relative overflow-hidden rounded-2xl bg-raise">
                  <span className={`absolute inset-y-0 left-0 ${mine ? "bg-accent/35" : "bg-white/10"}`} style={{ width: `${pct}%` }} />
                  <div className="relative flex min-h-12 items-center justify-between gap-3 px-4 py-2">
                    <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
                      {mine && <Check size={16} aria-label="Votul tău" strokeWidth={3} className="shrink-0 text-accent" />}
                      <span className="break-words">{o}</span>
                    </span>
                    <span className="shrink-0 font-display text-[15px] font-bold tabular-nums">{pct}%</span>
                  </div>
                </div>
              );
            })
          : poll.options.map((o, i) => (
              <button
                key={i}
                onClick={() => choose(i)}
                disabled={!canVote || busy}
                className={`min-h-12 rounded-2xl bg-raise px-4 py-2 text-left text-[15px] font-semibold transition-colors duration-150 ${
                  canVote ? "hover:bg-white/15 active:scale-[.99]" : "text-dim opacity-50"
                }`}
              >
                {o}
              </button>
            ))}
      </div>

      {showBars && <p className="mt-3 text-[13px] text-dim"><b className="font-display text-foreground">{num(total)}</b> {total === 1 ? "vot" : "voturi"}</p>}
      {poll.locked && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-[13px] text-pink"><Lock size={14} aria-hidden /> Doar membri</span>
          <button onClick={goPass} className={`${btnPink} !min-h-10 !px-4 !text-[14px]`}>Devino membru</button>
        </div>
      )}
    </section>
  );
}
