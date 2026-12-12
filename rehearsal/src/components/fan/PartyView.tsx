"use client";
import { Users } from "lucide-react";
import { Sheet } from "./Sheet";
import { Progress } from "./Progress";
import { clockText, useNow } from "./clock";
import { Countdown } from "./Countdown";
import { num } from "./ro";
import type { Party } from "./types";

/** Seconds into the song on the shared clock; negative before the start. */
export function partyElapsed(party: Party, now: number) {
  return (now - new Date(party.starts_at).getTime()) / 1000;
}

export function PartyView({ party, joined, artistName, onClose }: { party: Party; joined: number; artistName: string; onClose: () => void }) {
  const now = useNow(250);
  const elapsed = partyElapsed(party, now);
  const before = elapsed < 0;
  const len = party.song_length_s;
  const over = elapsed >= len;
  return (
    <Sheet open onClose={onClose} title="Listening party" full>
      <div className="flex min-h-[70dvh] flex-col">
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Acum ascultăm</p>
        <h1 className="mt-1 font-display text-[28px] font-extrabold uppercase leading-tight text-foreground">{party.song_title}</h1>
        <p className="mt-1 text-[15px] text-dim">{artistName}</p>

        <div className="mt-10 rounded-3xl border border-line bg-panel p-5">
          {before ? (
            <>
              <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Începe în</p>
              <Countdown to={party.starts_at} className="mt-2 block font-display text-[48px] font-extrabold leading-none text-accent" />
              <div className="mt-6"><Progress value={0} max={len} thick label="Progresul piesei" /></div>
              <p className="mt-4 text-[14px] leading-snug text-dim">La 0:00 dai play la piesă, pe platforma ta.</p>
            </>
          ) : over ? (
            <>
              <p className="font-display text-[22px] font-bold">S-a terminat</p>
              <div className="mt-4"><Progress value={len} max={len} thick label="Progresul piesei" /></div>
              <p className="mt-4 text-[14px] leading-snug text-dim">Mulțumim că ai ascultat cu noi.</p>
            </>
          ) : (
            <>
              <div className="flex items-baseline justify-between">
                <span className="font-display text-[48px] font-extrabold leading-none tabular-nums text-accent">{clockText(elapsed)}</span>
                <span className="font-display text-[16px] font-semibold tabular-nums text-dim">{clockText(len)}</span>
              </div>
              <div className="mt-5"><Progress value={elapsed} max={len} thick label="Progresul piesei" /></div>
              <p className="mt-4 text-[14px] leading-snug text-dim">Dă play la piesă la secunda asta.</p>
            </>
          )}
        </div>

        <p className="mt-6 flex items-center gap-2.5 text-[16px]">
          <span className="fan-pulse inline-block size-2.5 rounded-full bg-accent" />
          <Users size={18} aria-hidden className="text-dim" />
          <span><b className="font-display font-semibold">{num(joined)}</b> {joined === 1 ? "fan e aici" : "fani sunt aici"}</span>
        </p>
      </div>
    </Sheet>
  );
}
