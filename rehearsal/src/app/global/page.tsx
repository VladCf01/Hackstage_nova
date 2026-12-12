"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Clapperboard, Film, Loader2 } from "lucide-react";
import { api } from "@/lib/client";
import { GlobalNav } from "@/components/global/GlobalNav";

/** Home of the Global Records team: what needs attention now, and the way into each area. */
export default function GlobalHome() {
  const [mat, setMat] = useState<{ jobs: any[]; kits: any[] } | null>(null);
  const [queue, setQueue] = useState<{ clips: any[]; kits: any[] } | null>(null);
  const load = useCallback(async () => {
    const [m, q] = await Promise.all([
      api("/api/label/material?artist=antonia").catch(() => null),
      api("/api/staff/queue").catch(() => null),
    ]);
    setMat(m); setQueue(q);
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, 4000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [load]);

  const working = mat?.jobs.filter((j) => ["uploading", "queued", "running"].includes(j.status)).length ?? 0;
  const toReview = mat?.kits.filter((k) => k.status === "pending").length ?? 0;
  const live = mat?.kits.filter((k) => k.status === "approved").length ?? 0;
  const clipsWaiting = queue?.clips.length ?? 0;

  return (
    <>
      <GlobalNav />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 py-8">
        <header>
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Antonia · camera fanilor</p>
          <h1 className="font-display text-[30px] font-extrabold leading-tight">Bun venit în Superurzi Studio</h1>
          <p className="text-[14px] text-dim">Tot ce ține de clipurile fanilor, într-un singur loc.</p>
        </header>

        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Se pregătesc" value={working} spin={working > 0} />
          <Stat label="Material de verificat" value={toReview} accent={toReview > 0} />
          <Stat label="Clipuri de aprobat" value={clipsWaiting} accent={clipsWaiting > 0} />
          <Stat label="Video-uri în Clip Studio" value={live} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Area href="/label" icon={Film} title="Material pentru clipperi"
            text="Adaugă un videoclip, un podcast sau un concert (fișier sau link). Sistemul face transcrierea, încadrarea și alege momentele; tu le verifici și le publici." />
          <Area href="/staff" icon={Clapperboard} title="Aprobări și campanie"
            text="Clipurile trimise de fani (cu preview și stilul de subtitrare ales), codurile din descriere, vizualizări, puncte, recompense, drops, postări și cifre." />
        </div>
      </main>
    </>
  );
}

function Stat({ label, value, accent, spin }: { label: string; value: number; accent?: boolean; spin?: boolean }) {
  return (
    <div className={`flex flex-col gap-1 rounded-2xl border p-4 ${accent ? "border-pink/60" : "border-line"} bg-panel`}>
      <span className="text-[12px] text-dim">{label}</span>
      <span className="flex items-center gap-2 font-display text-[28px] font-extrabold tabular-nums">
        {value} {spin && <Loader2 size={18} className="animate-spin text-accent" aria-hidden />}
        {!spin && !accent && value > 0 && <CheckCircle2 size={18} className="text-accent" aria-hidden />}
      </span>
    </div>
  );
}

function Area({ href, icon: Icon, title, text }: { href: string; icon: typeof Film; title: string; text: string }) {
  return (
    <Link href={href} className="group flex flex-col gap-3 rounded-3xl border border-line bg-panel p-5 transition-colors hover:border-accent">
      <Icon size={22} className="text-accent" aria-hidden />
      <h2 className="font-display text-[19px] font-bold">{title}</h2>
      <p className="text-[14px] leading-snug text-dim">{text}</p>
      <span className="mt-auto flex items-center gap-1 text-[13px] font-semibold text-accent">Deschide <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></span>
    </Link>
  );
}
