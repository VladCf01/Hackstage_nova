"use client";
import { AnimatePresence, motion } from "motion/react";
import { ease, spring } from "../motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Copy, Download, ExternalLink, RefreshCw, Volume2, VolumeX } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Sheet } from "./Sheet";
import { Progress } from "./Progress";
import { useToast } from "./Toast";
import { btnGhost, btnPink, btnPrimary, chipOff, chipOn, ErrorLine, field } from "./ui";
import { errText, mmss, platformLabel } from "./ro";
import { ConnectForm } from "./Accounts";
import { exportClip, pickMime, primeExport, type ExportResult, type FrameMode } from "./ClipExport";
import type { MemberData } from "./FanApp";
import type { Act, Kit, Moment, PlatformId } from "./types";
import { realLyric, stylesForKind, wordsFromText, wordsFromTimings, type CapWord, type CaptionStyleId } from "./captions";
import { CaptionPicker } from "./CaptionPicker";
import { ClipCanvas } from "./ClipCanvas";
import { useKitAssets, type ReframePlan } from "./kitAssets";
import { maxClipS } from "@/lib/clipLength";
type CapWordList = CapWord[];

// TODO: read clip_min_s from settings once the room endpoint exposes it. The server enforces the same limits (lib/clipLength).
const MIN_S = 7;
const STEPS = ["Alege momentul", "Fă-l al tău", "Descarcă", "Pune linkul"];
/** Ready-made top lines per kind of material (the fan can always type their own). */
function textIdeas(kind: Kit["kind"]): string[] {
  if (kind === "podcast") return ["POV: Antonia spune lucrurile pe nume", "partea asta din podcast 😂", "nu știam asta despre ea", "cea mai sinceră replică"];
  if (kind === "concert") return ["primul rând la Galaxia", "când intră refrenul…", "atmosfera asta 🔥", "nu sunt pregătit pentru asta"];
  return ["POV: refrenul ăsta la 3 dimineața", "când intră refrenul…", "piesa asta pe repeat", "nu sunt pregătit pentru asta"];
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const MOMENT_KIND: Record<string, string> = {
  chorus: "Refren", intro: "Intro", loop: "Loop", verse: "Strofă", hype: "Atmosferă", exclusive: "Exclusiv", outro: "Final",
  quote: "Citat", story: "Poveste", reaction: "Funny",
};
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function detectPlatform(url: string): PlatformId | null {
  try {
    const u = new URL(url.trim());
    const h = u.hostname.toLowerCase().replace(/^(www|m|vm|vt)\./, "");
    if (h === "tiktok.com" || h.endsWith(".tiktok.com")) return "tiktok";
    if (h === "instagram.com" || h.endsWith(".instagram.com")) return "instagram";
    if (h === "youtu.be" || ((h === "youtube.com" || h.endsWith(".youtube.com")) && u.pathname.startsWith("/shorts/"))) return "youtube";
  } catch { /* not a link */ }
  return null;
}

/** Plays [start, end] on a loop. */
function useLoop(ref: React.RefObject<HTMLVideoElement | null>, start: number, end: number, paused: boolean) {
  useEffect(() => {
    const v = ref.current;
    if (!v || paused) return;
    const id = setInterval(() => {
      if (v.currentTime >= end || v.currentTime < start - 0.5) v.currentTime = start;
    }, 80);
    return () => clearInterval(id);
  }, [ref, start, end, paused]);
}

function MuteBtn({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-label={muted ? "Pornește sunetul" : "Oprește sunetul"} className="absolute bottom-1 right-1 flex size-11 items-center justify-center rounded-full text-white">
      <span className="flex size-8 items-center justify-center rounded-full bg-black/60">{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</span>
    </button>
  );
}

export function Cutter({ kit, data, act, onClose }: { kit: Kit; data: MemberData; act: Act; onClose: () => void }) {
  const toast = useToast();
  const accounts = data.me.accounts ?? [];
  const dur = kit.duration_s ?? 60;
  const MAX_S = maxClipS(kit.kind);
  const first = kit.moments[0];
  const [step, setStep] = useState(0);
  const [stepDir, setStepDir] = useState(0); // +1 forward, -1 back: the next step slides in from that side
  const [range, setRange] = useState<[number, number]>(first ? [first.start_s, first.end_s] : [0, Math.min(dur, 15)]);
  const [muted, setMuted] = useState(true);
  const [posX, setPosX] = useState(50);
  const [topText, setTopText] = useState("");
  const [lyricsOn, setLyricsOn] = useState(false);
  const [lyricPick, setLyricPick] = useState(kit.lyric_options[0] ?? "");
  // undefined = not chosen yet: karaoke when the material has word timings (like the clips the pipeline renders)
  const [styleChoice, setCaptionStyle] = useState<CaptionStyleId | null | undefined>(undefined);
  const [frameChoice, setFrameChoice] = useState<{ sig: string; mode: FrameMode } | null>(null);
  const assets = useKitAssets(kit.assets, kit.kind);
  const [start, end] = range;

  const moment: Moment | undefined = kit.moments.find((m) => Math.abs(m.start_s - start) < 0.05 && Math.abs(m.end_s - end) < 0.05);
  const lyricText = lyricsOn ? (moment?.lyric ?? lyricPick) : "";
  const lenOk = end - start >= MIN_S - 0.01 && end - start <= MAX_S + 0.01;
  // styled captions: real word timings when the kit has them, else the moment's line spread over the clip
  const timed = !!assets.words?.length;
  const captionWords = useMemo(
    () => {
      if (timed) return wordsFromTimings(assets.words ?? undefined, start, end);
      const l = realLyric(moment?.lyric); // a line the team typed: spread it; the song-tag placeholder never becomes captions
      return l ? wordsFromText(l, end - start) : [];
    },
    [timed, assets.words, start, end, moment?.lyric],
  );
  const captionStyle: CaptionStyleId | null = styleChoice === undefined ? (timed ? "01-karaoke" : null) : styleChoice;
  // framing: the moment's approved layout, else follow the faces (a music video's wide shots stay cropped, no blur);
  // the fan can switch it (kept until they pick another range)
  const rangeSig = `${start}|${end}`;
  const defaultFrame: FrameMode = (() => {
    const l = moment?.layout ?? "track";
    if ((l === "track" || l === "blur") && assets.reframe) return "auto"; // never default to the blurred full frame
    return "center";
  })();
  const frame: FrameMode = frameChoice?.sig === rangeSig ? frameChoice.mode : defaultFrame;
  const setFrame = (mode: FrameMode) => setFrameChoice({ sig: rangeSig, mode });

  // step 3
  const [exp, setExp] = useState<{ phase: "working" | "done" | "error"; done: number; total: number; result?: ExportResult; url?: string; sig: string }>({ phase: "working", done: 0, total: end - start, sig: "" });
  const [codeInfo, setCodeInfo] = useState<{ code: string; hashtag: string | null; captionSuggestions: string[] } | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);
  const [capIdx, setCapIdx] = useState(0);
  const sig = `${start}|${end}|${posX}|${topText}|${lyricText}|${captionStyle ?? ""}|${frame}`;
  const urlRef = useRef<string | undefined>(undefined);

  const runExport = useCallback((signal: { aborted: boolean }) => {
    setExp({ phase: "working", done: 0, total: end - start, sig });
    exportClip(
      { src: kit.video_url, startS: start, endS: end, posX, topText, lyricText, captionStyle, captionWords, reframe: assets.reframe, frame },
      (done, total) => !signal.aborted && setExp((x) => ({ ...x, done, total })),
      signal,
    ).then((result) => {
      if (signal.aborted) return;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(result.blob);
      urlRef.current = url;
      setExp({ phase: "done", done: end - start, total: end - start, result, url, sig });
    }).catch((e: Error) => {
      if (signal.aborted) return;
      console.error("[clip-export] failed:", e?.name, e?.message, e);
      toast(e.message === "NO_RECORDER" ? "Browserul ăsta nu poate exporta video." : "Nu am putut pregăti clipul. Încearcă din nou.", "error");
      setExp((x) => ({ ...x, phase: "error" }));
    });
  }, [kit.video_url, start, end, posX, topText, lyricText, captionStyle, captionWords, assets.reframe, frame, sig, toast]);

  const [retry, setRetry] = useState(0);
  const expSig = useRef("");
  useEffect(() => {
    if (step !== 2) return;
    if (expSig.current === `${sig}|${retry}`) return; // same settings as the last export: keep it
    expSig.current = `${sig}|${retry}`;
    const signal = { aborted: false };
    runExport(signal);
    return () => { signal.aborted = true; expSig.current = ""; };
  }, [step, sig, retry, runExport]);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  const getCode = useCallback(async () => {
    setCodeBusy(true);
    try {
      setCodeInfo(await api("/api/kits/" + kit.id + "/code", "POST"));
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setCodeBusy(false);
    }
  }, [kit.id, toast]);
  const goNext = () => {
    setStepDir(1);
    if (step === 1) primeExport(kit.video_url); // inside the click: Safari needs a gesture to play the export's audio
    if (step === 1 && !codeInfo && !codeBusy) void getCode(); // the code is issued once, when the fan moves on to the download
    setStep(step + 1);
  };

  const caption = (() => {
    if (!codeInfo) return "";
    const line = codeInfo.captionSuggestions[capIdx % Math.max(1, codeInfo.captionSuggestions.length)] ?? "";
    const tag = codeInfo.hashtag ?? kit.hashtag;
    // a suggestion can already carry the hashtag: add it only once
    const hasTag = !!tag && line.toLowerCase().includes(tag.toLowerCase());
    return [line, codeInfo.code, hasTag ? null : tag].filter(Boolean).join(" ");
  })();

  const canNext = step === 0 ? lenOk : step === 2 ? exp.phase === "done" && !!codeInfo : true;

  return (
    <Sheet open onClose={onClose} title={kit.title} full>
      <div className="flex min-h-full flex-col gap-4">
        <div>
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((_, i) => (
              <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-raise">
                <motion.span className="block h-full origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: i <= step ? 1 : 0 }} transition={{ duration: 0.35, ease }} />
              </span>
            ))}
          </div>
          <p className="mt-2 text-[12px] font-semibold uppercase tracking-[.1em] text-dim">Pasul {step + 1} din 4</p>
          <motion.h3 key={step} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease }}
            className="font-display text-[22px] font-extrabold leading-tight">{STEPS[step]}</motion.h3>
        </div>

        <motion.div key={step} initial={{ opacity: 0, x: stepDir * 22 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28, ease }} className="flex flex-col gap-4">
        {step === 0 && <PickStep kit={kit} dur={dur} range={range} setRange={setRange} muted={muted} setMuted={setMuted} />}
        {step === 1 && (
          <MakeStep
            kit={kit} range={range} muted={muted} setMuted={setMuted} posX={posX} setPosX={setPosX}
            topText={topText} setTopText={setTopText} lyricsOn={lyricsOn} setLyricsOn={setLyricsOn}
            moment={moment} lyricPick={lyricPick} setLyricPick={setLyricPick} lyricText={lyricText}
            captionStyle={captionStyle} setCaptionStyle={setCaptionStyle} captionWords={captionWords} timed={timed}
            reframe={assets.reframe} frame={frame} setFrame={setFrame}
          />
        )}
        {step === 2 && (
          <DownloadStep
            kit={kit} exp={exp} start={start} codeInfo={codeInfo} codeBusy={codeBusy} getCode={getCode}
            caption={caption} nextCaption={() => setCapIdx((i) => i + 1)} onRetry={() => { primeExport(kit.video_url); setRetry((r) => r + 1); }}
          />
        )}
        {step === 3 && codeInfo && (
          <LinkStep
            kit={kit} accounts={accounts} act={act} code={codeInfo.code} caption={caption} start={start} end={end}
            momentId={moment?.id ?? null} topText={topText} lyricsOn={lyricsOn && !!lyricText && !captionStyle} lyricText={lyricText}
            captionStyle={captionStyle} onDone={onClose}
          />
        )}
        </motion.div>

        <div className="sticky bottom-0 -mx-5 mt-auto flex gap-3 border-t border-line bg-sheet px-5 pb-1 pt-3">
          {step > 0 && (
            <button type="button" onClick={() => { setStepDir(-1); setStep(step - 1); }} className={btnGhost} aria-label="Înapoi">
              <ArrowLeft size={18} aria-hidden /> Înapoi
            </button>
          )}
          {step < 3 && (
            <button type="button" disabled={!canNext} onClick={goNext} className={`${btnPrimary} flex-1`}>
              Continuă
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ step 1 */

function PickStep({ kit, dur, range, setRange, muted, setMuted }: {
  kit: Kit; dur: number; range: [number, number]; setRange: (r: [number, number]) => void; muted: boolean; setMuted: (m: boolean) => void;
}) {
  const [start, end] = range;
  const MAX_S = maxClipS(kit.kind);
  const vref = useRef<HTMLVideoElement>(null);
  const [track, setTrack] = useState<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<null | "start" | "end">(null);
  const [ready, setReady] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);

  useLoop(vref, start, end, !!drag);
  useEffect(() => {
    const v = vref.current;
    if (v && drag && scrub !== null) { v.pause(); v.currentTime = scrub; }
  }, [drag, scrub]);
  useEffect(() => {
    const v = vref.current;
    if (!v || !ready || drag) return;
    v.currentTime = start;
    v.play().catch(() => {});
  }, [start, end, drag, ready]);

  const timeAt = (clientX: number) => {
    const r = track!.getBoundingClientRect();
    return r1(clamp((clientX - r.left) / r.width, 0, 1) * dur);
  };
  const move = (which: "start" | "end", clientX: number) => {
    const t = timeAt(clientX);
    let s = start, e = end;
    if (which === "start") {
      s = clamp(t, Math.max(0, end - MAX_S), end - MIN_S);
    } else {
      e = clamp(t, start + MIN_S, Math.min(dur, start + MAX_S));
    }
    setRange([r1(s), r1(e)]);
    setScrub(which === "start" ? s : Math.max(s, e - 0.5));
  };
  const handleProps = (which: "start" | "end") => ({
    onPointerDown: (ev: React.PointerEvent<HTMLDivElement>) => { try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch { /* synthetic pointer */ } setDrag(which); },
    onPointerMove: (ev: React.PointerEvent<HTMLDivElement>) => { if (drag === which) move(which, ev.clientX); },
    onPointerUp: () => setDrag(null),
    onPointerCancel: () => setDrag(null),
  });
  const pct = (t: number) => `${(t / dur) * 100}%`;
  const portrait = kit.orientation === "portrait";

  return (
    <div className="flex flex-col gap-4">
      <div className={`relative overflow-hidden rounded-3xl border border-line bg-black ${portrait ? "mx-auto aspect-[9/16] max-h-[38dvh]" : "aspect-video w-full"}`}>
        <video
          ref={vref}
          src={kit.video_url}
          poster={kit.poster_url ?? undefined}
          muted={muted}
          playsInline
          preload="auto"
          onLoadedMetadata={() => setReady(true)}
          className="size-full object-contain"
        />
        <MuteBtn muted={muted} onToggle={() => setMuted(!muted)} />
      </div>

      <div>
        <p className="font-display text-[18px] font-bold tabular-nums">
          {mmss(start)} – {mmss(end)} <span className="text-[14px] font-semibold text-dim">· {Math.round(end - start)}s</span>
        </p>
        <div className="mt-2 flex flex-wrap gap-2 text-[13px] font-semibold">
          {([["Început", 0], ["Sfârșit", 1]] as const).map(([label, which]) => (
            <span key={label} className="flex items-center gap-1 rounded-full border border-line pl-3">
              {label}
              {[-1, -0.2, 0.2, 1].map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-label={`${label} ${d > 0 ? "+" : ""}${d}s`}
                  onClick={() => {
                    let s = start, e = end;
                    if (which === 0) s = clamp(r1(start + d), Math.max(0, end - MAX_S), end - MIN_S);
                    else e = clamp(r1(end + d), start + MIN_S, Math.min(dur, start + MAX_S));
                    setRange([s, e]);
                  }}
                  className="min-h-9 min-w-9 rounded-full px-1.5 tabular-nums text-dim hover:text-foreground"
                >
                  {d > 0 ? "+" : "−"}{Math.abs(d)}
                </button>
              ))}
            </span>
          ))}
        </div>
        <div className="relative mt-3 h-14 select-none">
          <div
            ref={setTrack}
            className="absolute inset-x-0 top-3 h-8 cursor-pointer rounded-full"
            onClick={(ev) => {
              // jump: centre the current window on the clicked time, same length (useful on an hour-long video)
              const len = end - start, t = timeAt(ev.clientX);
              const s0 = clamp(r1(t - len / 2), 0, Math.max(0, dur - len));
              setRange([s0, r1(s0 + len)]);
            }}
          >
          <div className="pointer-events-none absolute inset-x-0 top-2 h-4 rounded-full bg-raise">
            {kit.moments.map((m) => (
              <span key={m.id} className="absolute inset-y-0 rounded-sm bg-pink/50" style={{ left: pct(m.start_s), width: pct(m.end_s - m.start_s) }} />
            ))}
            <span className="absolute inset-y-0 rounded-sm bg-accent/45 ring-1 ring-accent" style={{ left: pct(start), width: pct(end - start) }} />
          </div>
          </div>
          <div
            {...handleProps("start")}
            role="slider"
            aria-label="Început"
            aria-valuemin={0}
            aria-valuemax={dur}
            aria-valuenow={start}
            className="absolute top-2 flex h-11 w-11 -translate-x-full cursor-ew-resize touch-none justify-end"
            style={{ left: pct(start) }}
          >
            <span className="h-11 w-2 rounded-l-md bg-accent" />
          </div>
          <div
            {...handleProps("end")}
            role="slider"
            aria-label="Sfârșit"
            aria-valuemin={0}
            aria-valuemax={dur}
            aria-valuenow={end}
            className="absolute top-2 flex h-11 w-11 cursor-ew-resize touch-none justify-start"
            style={{ left: pct(end) }}
          >
            <span className="h-11 w-2 rounded-r-md bg-accent" />
          </div>
        </div>
        <div className="flex justify-between text-[12px] tabular-nums text-dim"><span>0:00</span><span>{mmss(dur)}</span></div>
      </div>

      {kit.moments.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] text-dim">Momentele alese de AI pentru {kit.kind === "podcast" ? "podcastul ăsta" : kit.kind === "concert" ? "concertul ăsta" : "piesa asta"}. Poți și să-ți tragi singur secvența mai sus.</p>
          {kit.moments.map((m) => {
            const on = Math.abs(m.start_s - start) < 0.05 && Math.abs(m.end_s - end) < 0.05;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                onClick={() => setRange([m.start_s, m.end_s])}
                className={`flex min-h-12 flex-col rounded-3xl border px-4 py-3 text-left transition-colors duration-200 active:scale-[.99] ${on ? "border-accent bg-tint" : "border-line hover:border-white/40"}`}
              >
                <span className="flex items-center gap-2.5">
                  {m.kind && <span className={`shrink-0 text-[11px] font-bold uppercase tracking-[.08em] ${on ? "text-accent" : "text-dim"}`}>{MOMENT_KIND[m.kind] ?? m.kind}</span>}
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{m.label}</span>
                  <span className="shrink-0 text-[12px] tabular-nums text-dim">{mmss(m.start_s)} · {Math.round(m.end_s - m.start_s)}s</span>
                </span>
                <AnimatePresence initial={false}>
                  {on && m.why && (
                    <motion.span
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.24, ease }}
                      className="block overflow-hidden text-[12px] leading-snug text-dim"
                    >
                      <span className="block pt-1.5">{m.why}</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ step 2 */

function MakeStep({ kit, range, muted, setMuted, posX, setPosX, topText, setTopText, lyricsOn, setLyricsOn, moment, lyricPick, setLyricPick, lyricText,
  captionStyle, setCaptionStyle, captionWords, timed, reframe, frame, setFrame }: {
  kit: Kit; range: [number, number]; muted: boolean; setMuted: (m: boolean) => void; posX: number; setPosX: (n: number) => void;
  topText: string; setTopText: (s: string) => void; lyricsOn: boolean; setLyricsOn: (b: boolean) => void;
  moment?: Moment; lyricPick: string; setLyricPick: (s: string) => void; lyricText: string;
  captionStyle: CaptionStyleId | null; setCaptionStyle: (s: CaptionStyleId | null) => void; captionWords: CapWordList; timed: boolean;
  reframe: ReframePlan | null; frame: FrameMode; setFrame: (m: FrameMode) => void;
}) {
  const [start, end] = range;
  const hasLyrics = !!moment?.lyric || kit.lyric_options.length > 0;
  const spec = useMemo(() => ({ posX, topText, lyricText, captionStyle, captionWords, reframe, frame }),
    [posX, topText, lyricText, captionStyle, captionWords, reframe, frame]);
  const modes: [FrameMode, string][] = [
    ...(reframe ? [["auto", "Automat"] as [FrameMode, string]] : []),
    ["center", "Centru"], ["manual", "Manual"], // no blurred full-frame option: every clip stays a true vertical
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex justify-center">
        <ClipCanvas src={kit.video_url} start={start} end={end} spec={spec} muted={muted} className="w-[240px] rounded-3xl border border-line">
          <MuteBtn muted={muted} onToggle={() => setMuted(!muted)} />
        </ClipCanvas>
      </div>

      {kit.orientation === "landscape" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <p className="text-[15px] font-semibold">Încadrare</p>
            <p className="text-[12px] text-dim">{frame === "auto" ? (kit.kind === "concert" ? "urmărește artistul, altfel centrul scenei" : "urmărește fața, mereu vertical") : frame === "full" ? "tot cadrul, peste fundal blurat" : frame === "center" ? "decupaj pe centru" : "tu alegi"}</p>
          </div>
          <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Încadrare">
            {modes.map(([m, label]) => (
              <button key={m} type="button" role="radio" aria-checked={frame === m} onClick={() => setFrame(m)}
                className={`min-h-10 rounded-full border px-1 text-[12px] font-semibold ${frame === m ? chipOn : chipOff}`}>
                {label}
              </button>
            ))}
          </div>
          {frame === "manual" && (
            <input type="range" aria-label="Poziție încadrare" min={0} max={100} value={posX} onChange={(e) => setPosX(Number(e.target.value))} className="h-11 w-full accent-[var(--color-accent)]" />
          )}
        </div>
      )}

      <CaptionPicker value={captionStyle} onChange={setCaptionStyle} words={captionWords} poster={kit.poster_url} hook={topText} timed={timed}
        allowed={stylesForKind(kit.kind)} />

      <div className="flex flex-col gap-2">
        <p className="text-[15px] font-semibold">Textul tău {captionStyle === "06-pov-hook" && <span className="text-[13px] font-normal text-dim">· apare în cutia albă de sus</span>}</p>
        <div className="flex flex-wrap gap-2">
          {textIdeas(kit.kind).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={topText === t}
              onClick={() => setTopText(topText === t ? "" : t)}
              className={`min-h-11 rounded-full border px-3.5 text-left text-[13px] font-semibold ${topText === t ? chipOn : chipOff}`}
            >
              {t}
            </button>
          ))}
        </div>
        <input className={field} value={topText} maxLength={60} onChange={(e) => setTopText(e.target.value)} placeholder="Scrie ce vrei să apară sus" aria-label="Text sus" />
      </div>

      {hasLyrics && !captionStyle && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={lyricsOn}
            onClick={() => setLyricsOn(!lyricsOn)}
            className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 text-[15px] font-semibold"
          >
            Versuri
            <span className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${lyricsOn ? "bg-accent" : "bg-raise"}`}>
              <span className={`size-5 rounded-full transition-transform ${lyricsOn ? "translate-x-5 bg-black" : "bg-dim"}`} />
            </span>
          </button>
          {lyricsOn && !moment?.lyric && (
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Versuri">
              {kit.lyric_options.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  aria-checked={lyricPick === l}
                  onClick={() => setLyricPick(l)}
                  className={`min-h-11 rounded-xl border px-4 text-left text-[14px] font-medium ${lyricPick === l ? "border-accent bg-tint" : "border-line"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ step 3 */

function DownloadStep({ kit, exp, start, codeInfo, codeBusy, getCode, caption, nextCaption, onRetry }: {
  kit: Kit;
  exp: { phase: "working" | "done" | "error"; done: number; total: number; result?: ExportResult; url?: string };
  start: number; codeInfo: { code: string; hashtag: string | null; captionSuggestions: string[] } | null; codeBusy: boolean;
  getCode: () => void; caption: string; nextCaption: () => void; onRetry: () => void;
}) {
  const toast = useToast();
  const name = `${slug(kit.title)}-${Math.floor(start / 60)}m${String(Math.floor(start % 60)).padStart(2, "0")}s.${exp.result?.ext ?? "mp4"}`;
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copiat.");
    } catch {
      toast("Nu am putut copia. Selectează textul.", "error");
    }
  };
  const supported = useMemo(() => pickMime() !== null, []);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        {exp.phase === "working" && (
          <>
            <p className="text-[14px] font-semibold tabular-nums">Se pregătește · {Math.floor(exp.done)}/{Math.round(exp.total)}s</p>
            <Progress value={exp.done} max={exp.total} thick label="Pregătirea clipului" />
          </>
        )}
        {exp.phase === "done" && exp.url && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex flex-col gap-3">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden className="text-accent">
                <motion.circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2"
                  initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, ease }} />
                <motion.path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
                  initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, ease, delay: 0.35 }} />
              </svg>
              Clipul e gata
            </p>
            <a
              href={exp.url}
              download={name}
              data-size={exp.result?.blob.size}
              data-mime={exp.result?.mime}
              className={`${btnPrimary} w-full`}
            >
              <Download size={18} aria-hidden /> Descarcă clipul
            </a>
          </motion.div>
        )}
        {exp.phase === "error" && (
          <>
            {!supported && <ErrorLine>Browserul ăsta nu poate exporta video.</ErrorLine>}
            <button type="button" onClick={onRetry} className={btnGhost}><RefreshCw size={16} aria-hidden /> Încearcă din nou</button>
          </>
        )}
      </div>

      <div className="rounded-3xl border border-pink/50 bg-panel p-4">
        {codeInfo ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span className="rounded-xl border-2 border-pink px-3.5 py-1.5 font-display text-[26px] font-extrabold tracking-[.08em] text-pink" aria-label="Codul tău">{codeInfo.code}</span>
              {(codeInfo.hashtag ?? kit.hashtag) && <span className="text-[15px] font-bold">{codeInfo.hashtag ?? kit.hashtag}</span>}
            </div>
            <p className="text-[15px] leading-snug">{caption}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void copy(caption)} className={`${btnPink} flex-1`}><Copy size={16} aria-hidden /> Copiază</button>
              {codeInfo.captionSuggestions.length > 1 && (
                <button type="button" onClick={nextCaption} aria-label="Altă variantă" className={`${btnGhost} w-12 px-0`}><RefreshCw size={16} aria-hidden /></button>
              )}
            </div>
          </div>
        ) : (
          <button type="button" onClick={getCode} disabled={codeBusy} className={`${btnGhost} w-full`}>{codeBusy ? "Se pregătește codul" : "Încearcă din nou"}</button>
        )}
      </div>

      {kit.sound_url && (
        <a href={kit.sound_url} target="_blank" rel="noopener noreferrer" className={btnGhost}>
          <ExternalLink size={16} aria-hidden /> Sunetul oficial
        </a>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ step 4 */

function LinkStep({ kit, accounts, act, code, caption, start, end, momentId, topText, lyricsOn, lyricText, captionStyle, onDone }: {
  kit: Kit; accounts: { platform: string; handle: string }[]; act: Act; code: string; caption: string; start: number; end: number;
  momentId: number | null; topText: string; lyricsOn: boolean; lyricText: string; captionStyle: CaptionStyleId | null; onDone: () => void;
}) {
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const platform = detectPlatform(url);
  const connected = platform ? accounts.some((a) => a.platform === platform) : false;
  const bad = url.trim().length > 8 && !platform;

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/clips", "POST", {
        kitId: kit.id, code, postUrl: url.trim(), startS: start, endS: end, momentId: momentId ?? undefined,
        overlayText: topText.trim() || undefined, lyricsOn, caption, lyricLine: lyricsOn ? lyricText : undefined,
        captionStyle: captionStyle ?? undefined,
      });
      toast("Clip trimis.");
      await act(async () => {});
      onDone();
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* the connect box below holds its own form, so this one wraps only the link field (Enter submits) */}
      <form onSubmit={(e) => { e.preventDefault(); if (platform && connected && !busy) void submit(); }}>
      <input
        className={field}
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => { setUrl(e.target.value); setErr(null); }}
        placeholder="Linkul postării"
        aria-label="Linkul postării"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      </form>
      {platform && (
        <p className="flex items-center gap-2 text-[14px] font-semibold">
          <Check size={16} className="text-accent" aria-hidden /> {platformLabel(platform)}
        </p>
      )}
      {bad && <ErrorLine>{errText(new ApiError("BAD_URL", ""))}</ErrorLine>}
      {platform && !connected && (
        <div className="rounded-3xl border border-line bg-panel p-4">
          <p className="mb-3 text-[14px] font-semibold">{platformLabel(platform)}</p>
          <ConnectForm platform={platform} act={act} />
        </div>
      )}
      {err && <ErrorLine>{err}</ErrorLine>}
      <button type="button" onClick={() => void submit()} disabled={busy || !platform || !connected} className={btnPrimary}>{busy ? "Se trimite" : "Trimite clipul"}</button>
    </div>
  );
}
