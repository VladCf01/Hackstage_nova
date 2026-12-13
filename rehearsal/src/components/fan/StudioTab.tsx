"use client";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { Check, Info, X } from "lucide-react";
import { Progress } from "./Progress";
import { Cutter } from "./Cutter";
import { AccountsRow } from "./Accounts";
import { Card, SectionTitle } from "./ui";
import { boostUntilText, mmss, multText, num, platformLabel, signed } from "./ro";
import type { MemberData } from "./FanApp";
import type { Act, Clip, Kit } from "./types";

export function StudioTab({ data, act, onHow }: { data: MemberData; act: Act; onHow: () => void }) {
  const { artist, kits, clips, room } = data;
  const pool = artist.pool;
  const [kit, setKit] = useState<Kit | null>(null);
  const open = pool?.status === "open";
  const bonus = room.rules.find((r) => r.action === "clip_bonus")?.points;
  const minViews = room.clipMinViews ?? 1000;
  const accounts = data.me.accounts ?? [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">Clip Studio</h1>

      {pool && (
        <Card tone={open ? "lime" : undefined}>
          {/* The current campaign: its name, what a clip earns at most, and the points left in its pool. Every other rule is behind the info button. */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Campania curentă</p>
            <div className="-my-2 -mr-2 flex items-center gap-1">
              <span className={`rounded-full border px-2.5 py-0.5 text-[12px] font-bold uppercase tracking-wide ${open ? "border-accent/60 text-accent" : "border-dim/60 text-dim"}`}>
                {open ? "Deschisă" : "Închisă"}
              </span>
              <button onClick={onHow} aria-label="Cum funcționează" className="flex size-11 items-center justify-center rounded-full text-accent">
                <Info size={20} aria-hidden />
              </button>
            </div>
          </div>
          <h2 className="mt-1 font-display text-[28px] font-extrabold uppercase leading-tight">{pool.name}</h2>
          {room.bands[0] && (
            <p className="mt-1 text-[15px] text-dim">
              Până la <b className="font-bold text-foreground">{num(room.bands[0].points_per_1000)} puncte</b> la fiecare 1.000 de vizualizări
            </p>
          )}
          <div className="mt-4 border-t border-line/60 pt-3">
            <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Pool de puncte</p>
            <p className="mt-1 font-display text-[22px] font-extrabold leading-none tabular-nums">
              {num(pool.points_left)} <span className="text-[14px] font-semibold text-dim">din {num(pool.budget_points)}</span>
            </p>
            <div className="mt-2.5"><Progress value={pool.points_left} max={pool.budget_points} thick label="Puncte rămase în pool" /></div>
          </div>
          {!open && <p className="mt-2 text-[13px] text-dim">Pool-ul s-a terminat. Nu mai primim clipuri noi.</p>}
        </Card>
      )}

      {room.boost && (
        <div className="rounded-3xl border border-accent bg-accent/10 px-4 py-3">
          <p className="font-display text-[20px] font-extrabold text-accent">Puncte {multText(room.boost.multiplier)} la {artist.artist.name}</p>
          <p className="text-[14px] text-dim">
            Clipurile trimise acum primesc puncte {multText(room.boost.multiplier)} din vizualizări{room.boost.until ? `, ${boostUntilText(room.boost.until)}` : "."}
          </p>
        </div>
      )}

      <AccountsRow accounts={accounts} act={act} />

      {kits.length > 0 && (
        <section>
          <SectionTitle>Material</SectionTitle>
          <div className="flex flex-col gap-3">
            {kits.map((k) => (
              <MaterialCard key={k.id} kit={k} disabled={!open} onOpen={() => setKit(k)} />
            ))}
          </div>
        </section>
      )}

      {clips.length > 0 && (
        <section>
          <SectionTitle aside={<span className="text-[12px] text-dim">{clips.length} {clips.length === 1 ? "clip" : "clipuri"}</span>}>Clipurile mele</SectionTitle>
          <div className="flex flex-col gap-3">{clips.map((c) => <ClipTracker key={c.id} clip={c} minViews={minViews} bonus={bonus ?? 0} />)}</div>
        </section>
      )}

      <AnimatePresence>{kit && <Cutter key={kit.id} kit={kit} data={data} act={act} onClose={() => setKit(null)} />}</AnimatePresence>
    </div>
  );
}

const shortDay = (d: string) => new Date(d).toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
const KIND: Record<Kit["kind"], string> = { concert: "Concert", studio: "Studio", bts: "Backstage", song: "Videoclip", podcast: "Podcast" };

function MaterialCard({ kit, disabled, onOpen }: { kit: Kit; disabled: boolean; onOpen: () => void }) {
  const n = kit.moments.length;
  return (
    <button onClick={onOpen} disabled={disabled} className="group flex w-full gap-3 rounded-3xl border border-line bg-panel p-2.5 text-left transition-colors duration-150 hover:border-accent active:scale-[.985] disabled:opacity-50">
      <div className="relative h-[84px] w-[132px] shrink-0 overflow-hidden rounded-xl bg-raise">
        {kit.poster_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={kit.poster_url} alt="" className="size-full object-cover" />
        )}
        <span className="absolute left-1.5 top-1.5 rounded-md bg-accent px-1.5 py-0.5 text-[12px] font-extrabold uppercase leading-none tracking-wide text-black">{KIND[kit.kind]}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{kit.title}</p>
        <p className="text-[13px] tabular-nums text-dim">
          {kit.duration_s != null && <>{mmss(kit.duration_s)} · </>}{n} {n === 1 ? "moment" : "momente"}
        </p>
      </div>
    </button>
  );
}

/** Compact tracker: trimis -> cod -> aprobat -> vizualizări -> confirmat. Approval pays nothing:
 * points start once a reading reaches the room's minimum views. */
function ClipTracker({ clip, minViews, bonus }: { clip: Clip; minViews: number; bonus: number }) {
  const approved = clip.status === "approved";
  const rejected = clip.status === "rejected";
  const views = clip.latest_views;
  const earning = views !== null && views >= minViews;
  const range = clip.start_s != null && clip.end_s != null ? `${mmss(clip.start_s)}–${mmss(clip.end_s)}` : null;
  const steps: { label: string; done: boolean; bad?: boolean; line: string }[] = [
    { label: "Trimis", done: true, line: shortDay(clip.submitted_at) },
    { label: "Cod", done: clip.code_status === "found", bad: clip.code_status === "missing", line: clip.code_status === "found" ? "găsit" : clip.code_status === "missing" ? "lipsă" : "în verificare" },
    { label: "Aprobat", done: approved, bad: rejected, line: rejected ? "respins" : approved ? "da" : "în așteptare" },
    { label: "Vizualizări", done: earning, line: views === null ? "—" : num(views) },
    { label: "Confirmat", done: clip.points_confirmed > 0 && clip.points_pending === 0, line: clip.points_confirmed > 0 ? signed(clip.points_confirmed) : "—" },
  ];
  return (
    <Card>
      <p className="truncate text-[15px] font-semibold">{clip.kit_title}{range && <span className="font-medium text-dim tabular-nums"> · {range}</span>}</p>
      <p className="text-[13px] text-dim">
        {platformLabel(clip.platform)}{clip.account_handle && <> · @{clip.account_handle}</>}
        {(clip.views_multiplier ?? 1) > 1 && <span className="font-semibold text-accent"> · puncte {multText(clip.views_multiplier!)}</span>}
      </p>
      <ol className="mt-3 grid grid-cols-5 gap-2">
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-col items-center gap-1 text-center">
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "bg-transparent" : s.done || s.bad ? "bg-accent" : "bg-line"}`} />
              <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${s.bad ? "border-red-400 text-red-400" : s.done ? "border-accent bg-accent text-black" : "border-line text-transparent"}`}>
                {s.bad ? <X size={11} strokeWidth={3.5} /> : <Check size={11} strokeWidth={3.5} />}
              </span>
              <span className={`h-0.5 flex-1 ${i === steps.length - 1 ? "bg-transparent" : "bg-line"}`} />
            </div>
            <p className={`text-[12px] font-semibold leading-tight tracking-tight ${s.done ? "text-foreground" : "text-dim"}`}>{s.label}</p>
            <p className="text-[12px] leading-tight text-dim tabular-nums">{s.line}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-line pt-2.5 text-[13px] text-dim">
        {earning ? (
          <>
            În așteptare <b className="text-foreground">{num(clip.points_pending)}</b> · Confirmate <b className="text-foreground">{num(clip.points_confirmed)}</b>
          </>
        ) : (
          <>încă <b className="text-foreground">{num(Math.max(0, minViews - (views ?? 0)))}</b> până la <b className="text-accent">{signed(bonus)}</b></>
        )}
      </p>
    </Card>
  );
}
