"use client";
import { useState } from "react";
import { Bell, BellRing, Copy, Disc3, Lock, MapPin, Shirt } from "lucide-react";
import { api } from "@/lib/client";
import { Countdown } from "./Countdown";
import { useNow } from "./clock";
import { btnPink, btnPrimary } from "./ui";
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
    <div className="flex flex-col gap-8">
      <h1 className="sr-only">Drops</h1>

      <div className="flex flex-col divide-y divide-line">
        {drops.map((d) => (
          <DropCard key={d.id} drop={d} live={new Date(d.goes_live_at).getTime() <= now} asked={extras.notifyDropIds.includes(d.id)} act={act} hasTier={hasTier} goPass={goPass} />
        ))}
        {drops.length === 0 && <p className="text-[14px] text-dim">Nu e nimic planificat încă.</p>}
      </div>

      {extras.alerts.length > 0 && (
        <section>
          <h2 className="mb-1 text-[13px] font-semibold text-dim">Alertele tale · {extras.alerts.length}</h2>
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
    <article className="flex flex-col gap-3 py-5 first:pt-0">
      <div className="flex items-start gap-3">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${live ? "bg-accent text-black" : "bg-panel text-foreground"}`}>
          <Icon size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-dim">{label}{live && <span className="text-accent"> · Live</span>}</p>
          <h3 className="text-[16px] font-semibold leading-snug">{drop.title}</h3>
          <p className="mt-1 text-[13px] text-dim">
            {live ? (
              <>A ieșit {dateTime(drop.goes_live_at)}</>
            ) : (
              <>
                <Countdown to={drop.goes_live_at} className="whitespace-nowrap font-semibold tabular-nums text-accent" />
                {" · "}<span className="whitespace-nowrap">{dateTime(drop.goes_live_at)}</span>
              </>
            )}
          </p>
        </div>
        {!live && (
          <button
            role="switch"
            aria-checked={asked}
            aria-label={`${asked ? "Te anunțăm" : "Anunță-mă"} · ${drop.title}`}
            title={asked ? "Te anunțăm" : "Anunță-mă"}
            disabled={busy}
            onClick={toggle}
            className={`flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-150 ${asked ? "bg-accent text-black" : "bg-panel text-dim hover:text-foreground"}`}
          >
            {asked ? <BellRing size={18} aria-hidden /> : <Bell size={18} aria-hidden />}
          </button>
        )}
      </div>
      {drop.presale_at && <Presale drop={drop} act={act} hasTier={hasTier} goPass={goPass} />}
    </article>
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
    <div className="ml-[52px] flex min-h-12 items-center gap-3 rounded-3xl bg-panel py-1.5 pl-4 pr-1.5">
      {/* Once the code is out it speaks for itself; the label steps aside so it fits on small phones. */}
      {!code && (
        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[14px] font-semibold">
          {!hasTier && <Lock size={14} aria-hidden className="shrink-0 text-pink" />}
          Pre-sale membri
          {hasTier && !open && <Countdown to={drop.presale_at!} className="ml-1 whitespace-nowrap font-normal tabular-nums text-dim" />}
        </p>
      )}
      {!hasTier && <button onClick={goPass} className={`${btnPink} !min-h-9 shrink-0 !px-4 !text-[13px]`}>Devino membru</button>}
      {hasTier && open && !code && <button onClick={reveal} disabled={busy} className={`${btnPrimary} !min-h-9 shrink-0 !px-4 !text-[13px]`}>Vezi codul</button>}
      {hasTier && open && code && (
        <>
          <p className="min-w-0 flex-1 select-all whitespace-nowrap font-display text-[17px] font-extrabold tracking-wider text-accent" aria-label={`Codul tău pentru pre-sale: ${code}`}>{code}</p>
          <button onClick={copy} aria-label="Copiază codul" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-raise text-foreground transition-colors duration-150 hover:bg-white/15">
            <Copy size={16} aria-hidden />
          </button>
        </>
      )}
    </div>
  );
}

export function AlertList({ alerts, fresh }: { alerts: AlertItem[]; fresh: number[] }) {
  if (alerts.length === 0) {
    return (
      <p className="flex items-center gap-3 py-2 text-[14px] text-dim"><Bell size={18} aria-hidden className="shrink-0" /> Nicio alertă încă. Cere să fii anunțat la un drop și apare aici.</p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-line">
      {alerts.map((a) => {
        const isNew = fresh.includes(a.id);
        return (
          <li key={a.id} className="flex gap-3 py-3">
            <span className={`mt-2 size-1.5 shrink-0 rounded-full ${isNew ? "bg-accent" : "bg-transparent"}`} aria-label={isNew ? "Nouă" : undefined} />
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
