"use client";
import { useState } from "react";
import { Bell, Check, Copy, Disc3, Lock, MapPin, Shirt } from "lucide-react";
import { api } from "@/lib/client";
import { Countdown } from "./Countdown";
import { useNow } from "./clock";
import { btnGhost, btnPink, btnPrimary, Card, SectionTitle, TierTag } from "./ui";
import { useToast } from "./Toast";
import { dateTime } from "./ro";
import type { MemberData } from "./FanApp";
import type { Act, AlertItem, Drop } from "./types";

const TYPES = {
  release: { label: "Lansare", Icon: Disc3 },
  tour: { label: "Turneu", Icon: MapPin },
  merch: { label: "Merch", Icon: Shirt },
} as const;

export function DropsTab({ data, act, goPass }: { data: MemberData; act: Act; goPass: () => void }) {
  const { artist, extras, me } = data;
  const hasTier = me.activeTiers.some((t) => t.artist_slug === artist.artist.slug);
  const now = useNow(1000);
  const drops = [...artist.drops].sort((a, b) => +new Date(a.goes_live_at) - +new Date(b.goes_live_at));
  const fresh = me.unreadAlerts.map((a) => a.id);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">Drops</h1>

      <div className="flex flex-col gap-3">
        {drops.map((d) => (
          <DropCard key={d.id} drop={d} live={new Date(d.goes_live_at).getTime() <= now} asked={extras.notifyDropIds.includes(d.id)} act={act} hasTier={hasTier} goPass={goPass} />
        ))}
        {drops.length === 0 && <p className="text-[14px] text-dim">Nu e nimic planificat încă.</p>}
      </div>

      {extras.alerts.length > 0 && (
        <section>
          <SectionTitle aside={<span className="text-[12px] text-dim">{extras.alerts.length}</span>}>Alertele tale</SectionTitle>
          <AlertList alerts={extras.alerts} fresh={fresh} />
        </section>
      )}
    </div>
  );
}

function DropCard({ drop, live, asked, act, hasTier, goPass }: { drop: Drop; live: boolean; asked: boolean; act: Act; hasTier: boolean; goPass: () => void }) {
  const { label, Icon } = TYPES[drop.type] ?? TYPES.release;
  const [busy, setBusy] = useState(false);
  // The switch shows what is saved: it flips after the server answered and the data reloaded.
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await act(() => api(`/api/drops/${drop.id}/notify`, asked ? "DELETE" : "POST", asked ? undefined : {}));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.14em] text-dim">
        <Icon size={16} aria-hidden /> {label}
        {live && <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-[12px] font-bold text-black">Live</span>}
      </div>
      <h3 className="mt-2 font-display text-[17px] font-bold leading-tight">{drop.title}</h3>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-[12px] uppercase tracking-wide text-dim">{live ? "A ieșit" : "Iese în"}</p>
          {live ? (
            <p className="font-display text-[20px] font-extrabold leading-tight">{dateTime(drop.goes_live_at)}</p>
          ) : (
            <Countdown to={drop.goes_live_at} className="block font-display text-[22px] font-extrabold leading-tight text-accent" />
          )}
          {!live && <p className="mt-0.5 text-[12px] text-dim">{dateTime(drop.goes_live_at)}</p>}
        </div>
        {!live && (
          <button
            role="switch"
            aria-checked={asked}
            disabled={busy}
            onClick={toggle}
            className="flex min-h-11 shrink-0 items-center gap-3 rounded-full pl-1 text-[14px] font-semibold"
          >
            <span>{asked ? "Te anunțăm" : "Anunță-mă"}<span className="sr-only"> · {drop.title}</span></span>
            <span className={`relative h-7 w-12 rounded-full border transition-colors duration-150 ${asked ? "border-accent bg-accent" : "border-dim bg-black"}`}>
              <span className={`absolute top-0.5 flex size-5 items-center justify-center rounded-full transition-all duration-150 ${asked ? "left-6 bg-black text-accent" : "left-0.5 bg-dim text-transparent"}`}>
                <Check size={12} aria-hidden strokeWidth={3.5} />
              </span>
            </span>
          </button>
        )}
      </div>
      {drop.presale_at && <Presale drop={drop} act={act} hasTier={hasTier} goPass={goPass} />}
    </Card>
  );
}

/** The members-only pre-sale row of a drop: a countdown, then the member's own code; locked for everyone else. */
function Presale({ drop, act, hasTier, goPass }: { drop: Drop; act: Act; hasTier: boolean; goPass: () => void }) {
  const now = useNow(1000);
  const toast = useToast();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = new Date(drop.presale_at!).getTime() <= now;

  const reveal = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await act(() => api<{ code: string }>(`/api/drops/${drop.id}/presale`, "POST", {}));
      if (r) setCode(r.code);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code!);
      toast("Cod copiat.");
    } catch {
      toast("Nu am putut copia. Ține apăsat pe cod.", "error");
    }
  };

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-display text-[14px] font-bold uppercase tracking-wide">Pre-sale membri</p>
        {!hasTier && <TierTag><Lock size={12} aria-hidden /> Doar membri</TierTag>}
        {hasTier && !open && <Countdown to={drop.presale_at!} className="font-display text-[16px] font-extrabold text-pink" />}
        {hasTier && open && !code && <span className="text-[12px] font-semibold uppercase tracking-wide text-accent">Deschis</span>}
      </div>
      {!hasTier && (
        <button onClick={goPass} className={`${btnPink} mt-3 !min-h-11 w-full !text-[14px]`}>Devino membru</button>
      )}
      {hasTier && open && !code && (
        <button onClick={reveal} disabled={busy} className={`${btnPrimary} mt-3 w-full`}>Vezi codul</button>
      )}
      {hasTier && open && code && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl border border-pink/60 bg-black px-4 py-4">
          <p className="select-all whitespace-nowrap text-center font-display text-[30px] font-extrabold tracking-wider text-pink" aria-label={`Codul tău: ${code}`}>{code}</p>
          <button onClick={copy} className={`${btnGhost} w-full`}><Copy size={18} aria-hidden /> Copiază</button>
        </div>
      )}
    </div>
  );
}

export function AlertList({ alerts, fresh }: { alerts: AlertItem[]; fresh: number[] }) {
  if (alerts.length === 0) {
    return (
      <Card><p className="flex items-center gap-3 text-[14px] text-dim"><Bell size={20} aria-hidden className="shrink-0" /> Nicio alertă încă. Cere să fii anunțat la un drop și apare aici.</p></Card>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {alerts.map((a) => {
        const isNew = fresh.includes(a.id);
        return (
          <li key={a.id} className={`flex gap-3 rounded-xl border px-4 py-3 ${isNew ? "border-accent/60 bg-[#10150a]" : "border-line bg-panel"}`}>
            <span className={`mt-1.5 size-2 shrink-0 rounded-full ${isNew ? "bg-accent" : "bg-line"}`} />
            <div>
              <p className="text-[15px] leading-snug">{a.body}</p>
              <p className="mt-0.5 text-[12px] text-dim">{dateTime(a.created_at)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
