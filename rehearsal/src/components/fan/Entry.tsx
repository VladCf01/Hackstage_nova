"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronLeft, Disc3 } from "lucide-react";
import { api } from "@/lib/client";
import { btnPrimary, ErrorLine, field } from "./ui";
import { errText, num } from "./ro";
import type { FanData } from "./types";

export interface JoinResult { joined: boolean }
type Step = "landing" | "phone" | "details";

export function Entry({ slug, data, onDone }: { slug: string; data: FanData; onDone: (r: JoinResult) => void | Promise<void> }) {
  const [step, setStep] = useState<Step>("landing");
  const [f, setF] = useState({ phone: "", code: "", name: "", city: "", age: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const artistName = data.artist.artist.name;
  const song = data.artist.song?.title ?? "";

  async function join() {
    const r = await api<{ joined: boolean }>(`/api/artists/${slug}/join`, "POST", {});
    await onDone({ joined: r.joined });
  }
  async function guard(fn: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  const phoneStep = () =>
    guard(async () => {
      const r = await api<{ exists: boolean }>("/api/auth/phone-check", "POST", { phone: f.phone, code: f.code });
      if (r.exists) {
        await api("/api/auth/login", "POST", { phone: f.phone, code: f.code });
        await join();
      } else setStep("details");
    });
  const detailsStep = () =>
    guard(async () => {
      await api("/api/auth/login", "POST", { phone: f.phone, code: f.code, name: f.name.trim(), city: f.city.trim(), age: f.age });
      await join();
    });

  return (
    <main className="mx-auto flex w-full max-w-[430px] flex-1 flex-col px-6 pt-[calc(env(safe-area-inset-top)+20px)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <div className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-[.14em] text-dim">
        {step === "landing" ? (
          <Link href="/" aria-label="Înapoi la toate camerele" className="-ml-2 flex min-h-11 items-center gap-1 pl-1 pr-2 hover:text-foreground">
            <ChevronLeft size={16} aria-hidden /> Superurzi
          </Link>
        ) : (
          <button onClick={() => { setErr(null); setStep(step === "details" ? "phone" : "landing"); }} className="-ml-2 flex min-h-11 items-center gap-1.5 px-2 text-dim hover:text-foreground">
            <ArrowLeft size={16} aria-hidden /> Înapoi
          </button>
        )}
      </div>

      {step === "landing" && (
        <div className="fan-fade-in flex flex-1 flex-col justify-between pt-10 [container-type:inline-size]">
          <div>
            <p className="mb-3 text-[13px] font-semibold uppercase tracking-[.14em] text-dim">Camera lui</p>
            <h1
              className="font-display font-extrabold uppercase leading-[.88] tracking-tight break-words text-accent"
              style={{ fontSize: nameSize(artistName) }}
            >
              {artistName}
            </h1>
            <div className="mt-6 flex items-center gap-3 border-y border-line py-4">
              <Disc3 size={26} className="shrink-0 text-foreground" />
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Single nou</p>
                <p className="font-display text-[20px] font-semibold leading-tight">{song}</p>
              </div>
            </div>
            <p className="mt-6 text-[18px] leading-snug text-foreground">
              Postezi piesa, strângi puncte, le schimbi pe acces: guest list, soundcheck, merch.
            </p>
          </div>
          <div className="mt-10 flex flex-col gap-4">
            <p className="flex items-center gap-2.5 text-[15px] text-dim">
              <span className="fan-pulse inline-block size-2.5 rounded-full bg-accent" />
              <span><b className="font-display text-[16px] font-semibold text-foreground">{num(data.room.fanCount)}</b> fani sunt deja înăuntru</span>
            </p>
            {data.me && !data.member ? (
              <>
                <button className={btnPrimary} disabled={busy} onClick={() => guard(join)}>
                  Intră în cameră, {data.me.fan.name.split(" ")[0]} <ArrowRight size={18} />
                </button>
                {err && <ErrorLine>{err}</ErrorLine>}
              </>
            ) : (
              <button className={btnPrimary} onClick={() => setStep("phone")}>
                Intră în cameră <ArrowRight size={18} />
              </button>
            )}
          </div>
        </div>
      )}

      {step === "phone" && (
        <form className="fan-fade-in flex flex-1 flex-col pt-10" onSubmit={(e) => { e.preventDefault(); void phoneStep(); }}>
          <h1 className="font-display text-[28px] font-bold uppercase leading-tight">Cum te găsim?</h1>
          <div className="mt-8 flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Telefon
              <input className={field} type="tel" inputMode="tel" autoComplete="tel" placeholder="07xx xxx xxx" value={f.phone} onChange={set("phone")} />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              <span>Cod</span>
              <input className={field} inputMode="numeric" autoComplete="one-time-code" placeholder="0000" value={f.code} onChange={set("code")} />
            </label>
          </div>
          <div className="mt-auto flex flex-col gap-3 pt-8">
            {err && <ErrorLine>{err}</ErrorLine>}
            <button className={btnPrimary} disabled={busy || !f.phone.trim() || !f.code.trim()}>
              {busy ? "Verificăm..." : "Continuă"} <ArrowRight size={18} />
            </button>
          </div>
        </form>
      )}

      {step === "details" && (
        <form className="fan-fade-in flex flex-1 flex-col pt-10" onSubmit={(e) => { e.preventDefault(); void detailsStep(); }}>
          <h1 className="font-display text-[28px] font-bold uppercase leading-tight">Cine ești?</h1>
          <div className="mt-8 flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Nume
              <input className={field} autoComplete="name" placeholder="Prenume și nume" value={f.name} onChange={set("name")} />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Oraș
              <input className={field} autoComplete="address-level2" placeholder="Unde locuiești?" value={f.city} onChange={set("city")} />
            </label>
            <label className="flex flex-col gap-2 text-[13px] font-semibold uppercase tracking-wide text-dim">
              Vârstă
              <input className={field} inputMode="numeric" placeholder="Câți ani ai?" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
            </label>
          </div>
          <div className="mt-auto flex flex-col gap-3 pt-8">
            {err && <ErrorLine>{err}</ErrorLine>}
            <button className={btnPrimary} disabled={busy || !f.name.trim() || !f.city.trim() || !f.age}>
              {busy ? "Te băgăm în cameră..." : `Intru în camera lui ${artistName}`} <ArrowRight size={18} />
            </button>
          </div>
        </form>
      )}
    </main>
  );
}

/**
 * The artist's name is set big (84px) but must never run off the screen: the longest word decides the size, so
 * a short name stays big and a long one ("CARLA'S DREAMS") shrinks to fit the column. In the display font an
 * uppercase letter is about 0.86 of the font size wide; the container is the landing column (cqw).
 */
function nameSize(name: string) {
  const longest = Math.max(4, ...name.split(/\s+/).map((w) => w.length));
  return `min(84px, ${(100 / (0.86 * longest)).toFixed(2)}cqw)`;
}
