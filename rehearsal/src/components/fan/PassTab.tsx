"use client";
import { useRef, useState } from "react";
import { Clock, Crown, LogOut, Plus, Stamp } from "lucide-react";
import { api } from "@/lib/client";
import { AnimatedNumber } from "./AnimatedNumber";
import { btnPink, btnPrimary, Card, field, linkBtn, SectionTitle, TierTag } from "./ui";
import { calendarDay, dateTime, dayYear, monthsText, monthYear, num, reasonLabel, signed } from "./ro";
import { useToast } from "./Toast";
import type { MemberData } from "./FanApp";
import type { Act, PointRec } from "./types";


export function PassTab({
  data, slug, act, onSeeAll, onHow, onLogout,
}: { data: MemberData; slug: string; act: Act; onSeeAll: () => void; onHow: () => void; onLogout: () => void }) {
  const toast = useToast();
  const { me, tier, extras } = data;
  const active = me.activeTiers.find((t) => t.artist_slug === slug);
  const tickets = extras.tickets;
  const [code, setCode] = useState("");
  const [paying, setPaying] = useState(false);
  const payBusy = useRef(false); // set at once, before React re-renders: a second tap in the same moment does nothing

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await act(() => api<{ newlyClaimed: boolean }>("/api/tickets/claim", "POST", { code }));
    if (r) {
      setCode("");
      if (!r.newlyClaimed) toast("Biletul ăsta era deja pe Pass-ul tău.");
    }
  };
  const pay = async () => {
    if (payBusy.current) return;
    payBusy.current = true;
    setPaying(true);
    try {
      const r = await act(() => api(`/api/artists/${slug}/tier/pay`, "POST", {}));
      if (r) toast("Ești membru. Plată demo, nu s-a retras nimic.");
    } finally {
      payBusy.current = false;
      setPaying(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <Card className="!p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate font-display text-[22px] font-bold leading-tight">{me.fan.name}</h1>
            <p className="mt-0.5 text-[14px] text-dim">{me.fan.city}</p>
          </div>
        </div>
        <div className="mt-5">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Puncte</p>
          <AnimatedNumber value={me.balance} className="font-display text-[60px] font-extrabold leading-[1.1] text-accent" />
        </div>
        {me.pending > 0 && (
          <div className="mt-4 rounded-xl border border-dashed border-dim/50 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
                <Clock size={16} aria-hidden /> În așteptare
              </p>
              <AnimatedNumber value={me.pending} className="font-display text-[22px] font-bold text-foreground" />
            </div>
          </div>
        )}
      </Card>

      {active ? (
        <MemberCard name={data.artist.artist.name} number={extras.memberNumber} since={extras.memberSince} months={extras.memberMonths} endsAt={active.ends_at} onHow={onHow} />
      ) : (
        <Card tone="pink">
          <SectionTitle aside={<TierTag>Inactiv</TierTag>}>Membru</SectionTitle>
          <div className="-mt-1 flex flex-col gap-3">
            <div>
              <button onClick={pay} disabled={paying} className={`${btnPink} w-full`}>Devino membru · {num(tier.priceLei)} lei/{tier.months === 1 ? "lună" : `${tier.months} luni`}</button>
              <p className="mt-2 text-center text-[12px] text-dim">Demo · nu se plătește nimic</p>
            </div>
            <button onClick={onHow} className={`${linkBtn} self-start`}>Ce primești</button>
          </div>
        </Card>
      )}

      <Card>
        <SectionTitle aside={tickets.length > 0 ? <span className="text-[12px] text-dim">{tickets.length} {tickets.length === 1 ? "ștampilă" : "ștampile"}</span> : undefined}>Concerte</SectionTitle>
        {tickets.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {tickets.map((t) => (
              <div key={t.code} className="flex flex-col gap-1 rounded-xl border-2 border-accent/70 px-3 py-3 [transform:rotate(-1.5deg)] odd:[transform:rotate(1.2deg)]">
                <Stamp size={18} aria-hidden className="text-accent" />
                <p className="font-display text-[13px] font-bold uppercase leading-tight">{t.event_name}</p>
                <p className="text-[12px] text-dim">{t.event_date ? calendarDay(t.event_date) : dayYear(t.claimed_at)}</p>
              </div>
            ))}
          </div>
        )}
        <form onSubmit={claim} className={`${tickets.length > 0 ? "mt-4 " : ""}flex gap-2`}>
          <input className={`${field} min-w-0`} aria-label="Codul de pe bilet" placeholder="Codul de pe bilet" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className={`${btnPrimary} shrink-0 !px-4`} disabled={!code.trim()}><Plus size={20} aria-hidden /> {tickets.length === 0 ? "Adaugă bilet" : "Adaugă"}</button>
        </form>
      </Card>

      {data.points.length > 0 && (
      <Card>
        <SectionTitle aside={<button onClick={onSeeAll} className="min-h-11 text-[13px] font-semibold text-accent">Vezi tot</button>}>Ultimele puncte</SectionTitle>
        <PointsList points={data.points.slice(0, 3)} />
      </Card>
      )}

      <button onClick={onLogout} className="mx-auto mt-2 flex min-h-11 items-center gap-2 px-4 text-[13px] text-dim hover:text-foreground">
        <LogOut size={16} aria-hidden /> Ieși din cont
      </button>
    </div>
  );
}

/** The member card: place, since when, how many months, until when. */
function MemberCard({
  name, number, since, months, endsAt, onHow,
}: { name: string; number: number | null; since: string | null; months: number | null; endsAt: string; onHow: () => void }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-pink/70 bg-gradient-to-br from-[#2b0f20] via-[#150a10] to-black p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-pink">{name}</p>
        <Crown size={22} aria-hidden className="text-pink" />
      </div>
      <p className="mt-4 font-display text-[40px] font-extrabold uppercase leading-none text-foreground">
        Membru{number !== null && <span className="text-pink"> #{num(number)}</span>}
      </p>
      {(since || months !== null) && (
        <p className="mt-3 text-[15px] font-semibold">
          {since && <>din {monthYear(since)}</>}
          {since && months !== null && <span className="text-dim"> · </span>}
          {months !== null && <span className="font-display">{monthsText(months)}</span>}
        </p>
      )}
      <div className="mt-5 flex items-end justify-between gap-3 border-t border-pink/30 pt-3">
        <p className="text-[14px] text-dim">Valabil până pe <b className="text-foreground">{dayYear(endsAt)}</b></p>
        <button onClick={onHow} className={`${linkBtn} !text-pink`}>Ce primești</button>
      </div>
    </section>
  );
}

function PointsList({ points }: { points: PointRec[] }) {
  if (points.length === 0) return null;
  return (
    <ul className="-my-2 divide-y divide-line">
      {points.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-medium">
              {reasonLabel(p.reason)}
              {p.release_stage ? <span className="text-dim"> · ziua {p.release_stage}</span> : null}
            </p>
            <p className="text-[12px] text-dim">{dateTime(p.created_at)}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className={`font-display text-[16px] font-bold ${p.delta < 0 ? "text-foreground" : p.status === "pending" ? "text-dim" : "text-accent"}`}>{signed(p.delta)}</p>
            {p.status !== "confirmed" && (
              <p className={`text-[12px] font-semibold uppercase tracking-wide ${p.status === "pending" ? "text-foreground" : "text-dim"}`}>
                {p.status === "pending" ? "în așteptare" : "anulat"}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FullHistory({ points }: { points: PointRec[] }) {
  return <PointsList points={points} />;
}
