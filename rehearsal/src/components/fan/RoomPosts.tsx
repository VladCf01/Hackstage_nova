"use client";
import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Lock, Pause, Play } from "lucide-react";
import { clockText } from "./clock";
import { btnPink, TierTag } from "./ui";
import type { Msg } from "./types";

const dayTime = new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Play / pause with a clock. With a media file it plays that; when there is none, or it fails to load or play,
 * playing is simulated for `durationS` seconds. Reduced motion: the clock moves once a second instead of smoothly.
 */
function usePlayback(durationS: number, mediaUrl: string | null) {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const fileFailed = useRef(false);
  const elapsedRef = useRef(0);

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  const finish = () => {
    stopTimer();
    elapsedRef.current = 0;
    setElapsed(0);
    setPlaying(false);
  };
  const startSim = () => {
    stopTimer();
    const startedAt = Date.now() - elapsedRef.current * 1000;
    timer.current = setInterval(() => {
      const e = (Date.now() - startedAt) / 1000;
      if (e >= durationS) return finish();
      elapsedRef.current = e;
      setElapsed(e);
    }, reducedMotion() ? 1000 : 100);
  };
  const fallBack = () => {
    fileFailed.current = true;
    audio.current = null;
    startSim();
  };
  const toggle = () => {
    if (playing) {
      stopTimer();
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    if (mediaUrl && !fileFailed.current) {
      if (!audio.current) {
        const a = new Audio(mediaUrl);
        a.onended = finish;
        a.ontimeupdate = () => {
          elapsedRef.current = a.currentTime;
          setElapsed(a.currentTime);
        };
        a.onerror = fallBack;
        audio.current = a;
      }
      audio.current.play().catch(fallBack);
      return;
    }
    startSim();
  };
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    audio.current?.pause();
  }, []);
  return { playing, elapsed, toggle };
}

/** Bar heights that stay the same for the same post. */
function bars(seed: number, n = 34) {
  let s = seed * 9301 + 49297;
  return Array.from({ length: n }, (_, i) => {
    s = (s * 1103515245 + 12345) % 2147483648;
    const base = 0.3 + 0.7 * (s / 2147483648);
    return Math.round(base * (0.65 + 0.35 * Math.sin((i / n) * Math.PI)) * 100);
  });
}

function VoiceNote({ m }: { m: Msg }) {
  const dur = m.durationS ?? 0;
  const { playing, elapsed, toggle } = usePlayback(dur, m.mediaUrl);
  const heights = bars(m.id);
  const progress = dur > 0 ? elapsed / dur : 0;
  return (
    <div className="flex items-center gap-3 rounded-xl bg-raise px-3 py-3">
      <button
        onClick={toggle}
        aria-label={playing ? "Pauză" : "Redă mesajul vocal"}
        className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-black transition-transform duration-150 active:scale-95"
      >
        {playing ? <Pause size={22} aria-hidden fill="currentColor" /> : <Play size={22} aria-hidden fill="currentColor" className="ml-0.5" />}
      </button>
      <div className="flex h-10 min-w-0 flex-1 items-center gap-[3px]" role="img" aria-label="Undă audio">
        {heights.map((h, i) => (
          <span key={i} className={`w-[3px] flex-1 rounded-full ${i / heights.length < progress ? "bg-accent" : "bg-dim/60"}`} style={{ height: `${h}%` }} />
        ))}
      </div>
      <span className="w-11 shrink-0 text-right font-display text-[13px] font-semibold tabular-nums">{clockText(playing || elapsed > 0 ? elapsed : dur)}</span>
    </div>
  );
}

function VideoTile({ m }: { m: Msg }) {
  const dur = m.durationS ?? 0;
  const [failed, setFailed] = useState(false);
  const [filePlaying, setFilePlaying] = useState(false);
  const sim = usePlayback(dur, null);
  const file = !!m.mediaUrl && !failed;
  const playing = file ? filePlaying : sim.playing;
  const progress = dur > 0 ? sim.elapsed / dur : 0;
  return (
    <div className="relative mx-auto aspect-[9/16] w-[56%] overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#1d1d1d] via-[#101010] to-black">
      {file && filePlaying ? (
        <video src={m.mediaUrl!} autoPlay playsInline controls className="size-full object-cover" onError={() => { setFailed(true); setFilePlaying(false); }} onEnded={() => setFilePlaying(false)} />
      ) : (
        <>
          {/* With a file, its first frame shows behind the play button. */}
          {file && (
            <video src={`${m.mediaUrl}#t=0.5`} preload="metadata" muted playsInline aria-hidden tabIndex={-1} className="pointer-events-none absolute inset-0 size-full object-cover" onError={() => setFailed(true)} />
          )}
          <button
            onClick={() => (file ? setFilePlaying(true) : sim.toggle())}
            aria-label={playing ? "Pauză" : "Redă videoclipul"}
            className="absolute inset-0 flex items-center justify-center"
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-accent text-black">
              {playing ? <Pause size={26} aria-hidden fill="currentColor" /> : <Play size={26} aria-hidden fill="currentColor" className="ml-0.5" />}
            </span>
          </button>
          <span className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-black/70 px-1.5 py-0.5 font-display text-[12px] font-semibold tabular-nums">
            {clockText(sim.playing || sim.elapsed > 0 ? sim.elapsed : dur)}
          </span>
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-line">
            <span className="block h-full bg-accent" style={{ width: `${Math.min(100, progress * 100)}%` }} />
          </span>
        </>
      )}
    </div>
  );
}

function PhotoTile({ m }: { m: Msg }) {
  const [failed, setFailed] = useState(false);
  const showImg = !!m.mediaUrl && !failed;
  return (
    <div className="relative mx-auto flex aspect-[4/5] w-[70%] items-center justify-center overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-[#1d1d1d] via-[#101010] to-black">
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.mediaUrl!} alt={m.body ?? ""} className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <ImageIcon size={40} aria-hidden className="text-dim" />
      )}
    </div>
  );
}

export function ArtistPost({ m, name, hasTier, goPass }: { m: Msg; name: string; hasTier: boolean; goPass: () => void }) {
  return (
    <article className={`rounded-3xl border p-4 ${m.locked ? "border-pink/50 bg-panel" : "border-accent/50 bg-tint"}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2">
          <span className="rounded-md bg-accent px-2 py-0.5 font-display text-[12px] font-extrabold uppercase text-black">{name}</span>
          {m.tierOnly && <TierTag>Doar membri</TierTag>}
        </p>
        <span className="text-[12px] text-dim">{dayTime.format(new Date(m.createdAt))}</span>
      </div>
      {m.locked ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-xl bg-raise px-4 py-4">
            <Lock size={22} aria-hidden className="shrink-0 text-pink" />
            <div className="flex-1 space-y-2" aria-hidden>
              <div className="h-2 w-full rounded-full bg-line" />
              <div className="h-2 w-2/3 rounded-full bg-line" />
            </div>
            {m.durationS ? <span className="font-display text-[13px] font-semibold tabular-nums text-dim">{clockText(m.durationS)}</span> : null}
          </div>
          {!hasTier && <button onClick={goPass} className={`${btnPink} !min-h-11 w-full`}>Deblochează</button>}
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {m.kind === "voice" && <VoiceNote m={m} />}
          {m.kind === "video" && <VideoTile m={m} />}
          {m.kind === "photo" && <PhotoTile m={m} />}
          <p className="whitespace-pre-wrap break-words text-[16px] leading-snug">{m.body}</p>
        </div>
      )}
    </article>
  );
}
