"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, Disc3 } from "lucide-react";
import { api } from "@/lib/client";
import { btnWhite, ErrorLine } from "./ui";
import { errText, num } from "./ro";
import { AccountSteps } from "./AccountSteps";
import { NovaLogo } from "./NovaLogo";
import type { FanData } from "./types";

export interface JoinResult { joined: boolean }
type Step = "landing" | "account";

export function Entry({ slug, data, onDone }: { slug: string; data: FanData; onDone: (r: JoinResult) => void | Promise<void> }) {
  const [step, setStep] = useState<Step>("landing");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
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

  return (
    <main className="mx-auto flex w-full max-w-[430px] flex-1 flex-col px-6 pt-[calc(env(safe-area-inset-top)+20px)] pb-[calc(env(safe-area-inset-bottom)+24px)]">
      {step === "landing" && (
        <>
          <div className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-[.14em] text-dim">
            <Link href="/" aria-label="Înapoi la toate camerele" className="-ml-2 flex min-h-11 items-center gap-1 pl-1 pr-2 hover:text-foreground">
              <ChevronLeft size={16} aria-hidden /> <span className="normal-case tracking-normal"><NovaLogo size={16} /></span>
            </Link>
          </div>

          <div className="fan-fade-in flex flex-1 flex-col justify-between pt-10 [container-type:inline-size]">
            <div>
              <p className="mb-3 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[.14em] text-accent"><span className="size-1.5 rounded-full bg-accent" aria-hidden /> Camera</p>
              <h1
                className="font-display font-extrabold uppercase leading-[.9] break-words text-foreground"
                style={{ fontSize: nameSize(artistName) }}
              >
                {artistName}
              </h1>
              <div className="mt-6 flex items-center gap-3 border-y border-line py-4">
                <Disc3 size={26} className="shrink-0 text-foreground" />
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-dim">Single nou</p>
                  <p className="font-display text-[22px] font-extrabold leading-tight text-accent">{song}</p>
                </div>
              </div>
              <p className="mt-6 text-[17px] leading-snug text-dim">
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
                  <button className={btnWhite} disabled={busy} onClick={() => guard(join)}>
                    Intră în cameră, {data.me.fan.name.split(" ")[0]} <ArrowRight size={18} />
                  </button>
                  {err && <ErrorLine>{err}</ErrorLine>}
                </>
              ) : (
                <button className={btnWhite} onClick={() => setStep("account")}>
                  Intră în cameră <ArrowRight size={18} />
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {step === "account" && (
        <AccountSteps
          onBack={() => setStep("landing")}
          onDone={join}
          doneLabel="Intră în cameră"
          busyLabel="Te băgăm în cameră..."
        />
      )}
    </main>
  );
}

/**
 * The artist's name is set big (84px) but must never run off the screen: the longest word decides the size, so
 * a short name stays big and a long one ("CARLA'S DREAMS") shrinks to fit the column. In the display font an
 * uppercase letter is about 0.68 of the font size wide; the container is the landing column (cqw).
 */
function nameSize(name: string) {
  const longest = Math.max(4, ...name.split(/\s+/).map((w) => w.length));
  return `min(84px, ${(100 / (0.68 * longest)).toFixed(2)}cqw)`;
}
