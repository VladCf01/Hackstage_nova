"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from "react";
import { TEXT } from "@/components/fan/ClipExport";
import { CAPTION_STYLES, isCaptionStyle, wordsFromTimings, type CaptionStyleId } from "@/components/fan/captions";
import { CaptionOverlay } from "@/components/fan/CaptionPicker";

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

/** Text over the 9:16 frame, placed and sized like Clip Studio's (container-relative units). */
function Overlay({ text, y }: { text: string; y: number }) {
  if (!text.trim()) return null;
  return (
    <div
      className="pointer-events-none absolute text-center font-extrabold text-white"
      style={{
        left: "50%", top: `${y * 100}%`, width: `${TEXT.maxW * 100}%`, transform: "translate(-50%,-50%)",
        fontSize: `${TEXT.fontW * 100}cqw`, lineHeight: TEXT.lineH, fontFamily: FONT, textShadow: "0 0.3cqw 1.2cqw rgba(0,0,0,.7)",
      }}
    >
      {text.trim()}
    </div>
  );
}

/**
 * The fan's cut, rebuilt from what the clip stores: the kit's footage from start_s to end_s, looping,
 * with their top text (and the lyric line if they turned lyrics on). Framing is centred: the clip does
 * not store the fan's horizontal position, so landscape footage is an approximation.
 */
export function ClipPreview({
  clip, kit, error, onClose, onApprove, onReject,
}: { clip: any; kit: any | undefined; error?: string | null; onClose: () => void; onApprove: () => Promise<unknown>; onReject: () => Promise<unknown> }) {
  const video = useRef<HTMLVideoElement>(null);
  const [missing, setMissing] = useState(false);
  const [muted, setMuted] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false); // the last Approve/Reject from this window failed: show the page's error here
  const start = Number(clip.start_s ?? 0);
  const end = Number(clip.end_s ?? start);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toStart = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = start;
    void v.play().catch(() => {});
  };
  const onTime = () => {
    const v = video.current;
    if (v && end > start && v.currentTime >= end) toStart();
  };
  /** The staff page's act() resolves to undefined when the call failed (the error shows in its top bar): stay open then. */
  const decide = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(false);
    try {
      if ((await fn()) !== undefined) onClose();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const src: string | undefined = kit?.video_url;
  const lyric = clip.lyrics_on ? (clip.lyric_line ?? "") : "";
  const style: CaptionStyleId | null = clip.caption_style && isCaptionStyle(clip.caption_style) ? clip.caption_style : null;
  const capWords = useMemo(() => wordsFromTimings(kit?.caption_words, start, end), [kit?.caption_words, start, end]);
  const codeText = clip.code_status === "found" ? "found" : clip.code_status === "missing" ? "missing" : "pending";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of clip #${clip.id}`}
        className="flex max-h-full w-full max-w-2xl gap-5 overflow-auto border border-line bg-panel p-4 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-[9/16] w-[270px] shrink-0 overflow-hidden border border-line bg-black" style={{ containerType: "inline-size" }}>
          {src && !missing ? (
            <>
              <video
                ref={video}
                src={src}
                poster={kit?.poster_url ?? undefined}
                muted={muted}
                playsInline
                autoPlay
                preload="auto"
                onLoadedMetadata={toStart}
                onTimeUpdate={onTime}
                onError={() => setMissing(true)}
                className="absolute inset-0 size-full object-cover"
              />
              {style !== "06-pov-hook" && <Overlay text={clip.overlay_text ?? ""} y={TEXT.topY} />}
              {!style && <Overlay text={lyric} y={TEXT.lyricY} />}
              <CaptionOverlay video={video} style={style} words={capWords} start={start} hook={clip.overlay_text ?? ""} />
            </>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center text-dim">
              <b className="text-foreground">Video file missing</b>
              <span className="break-all">{src ?? "no footage for this clip"}</span>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-sm font-semibold">Clip #{clip.id}</h2>
            <button className="border border-line px-2 py-1 hover:border-accent hover:text-accent" onClick={onClose} aria-label="Close preview">Close</button>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-dim">Fan</dt><dd>{clip.fan_name} <span className="text-dim">{clip.fan_city}</span></dd>
            <dt className="text-dim">Footage</dt><dd>{clip.kit_title}</dd>
            <dt className="text-dim">Cut</dt><dd>{mmss(start)}–{mmss(end)} · {Math.round(end - start)} s</dd>
            <dt className="text-dim">Top text</dt><dd>{clip.overlay_text || <span className="text-dim">none</span>}</dd>
            <dt className="text-dim">Lyrics</dt><dd>{lyric || <span className="text-dim">off</span>}</dd>
            <dt className="text-dim">Captions</dt><dd>{style ? CAPTION_STYLES.find((s) => s.id === style)?.name : <span className="text-dim">none</span>}</dd>
            <dt className="text-dim">Platform</dt><dd>{clip.platform}{clip.account_handle ? ` · @${String(clip.account_handle).replace(/^@/, "")}` : ""}</dd>
            <dt className="text-dim">Code</dt>
            <dd><b>{clip.caption_code}</b> <span className={codeText === "found" ? "text-accent" : codeText === "missing" ? "text-red-400" : "text-dim"}>{codeText}</span></dd>
            <dt className="text-dim">Link</dt><dd className="break-all"><a className="text-accent underline" href={clip.post_url} target="_blank" rel="noreferrer">{clip.post_url}</a></dd>
          </dl>
          {src && !missing && (
            <div className="flex gap-2">
              <button className="border border-line px-2 py-1 hover:border-accent hover:text-accent" onClick={() => setMuted(!muted)}>{muted ? "Sound on" : "Sound off"}</button>
              <button className="border border-line px-2 py-1 hover:border-accent hover:text-accent" onClick={toStart}>Replay</button>
            </div>
          )}
          {failed && error && <p role="alert" className="mt-auto border border-red-500 px-3 py-2 text-red-300">{error}</p>}
          <div className={`${failed && error ? "" : "mt-auto "}flex gap-2 border-t border-line pt-3`}>
            <button className="bg-accent px-3 py-1.5 font-semibold text-black hover:opacity-80 disabled:opacity-40" disabled={busy} onClick={() => decide(onApprove)}>Approve</button>
            <button className="border border-line px-3 py-1.5 hover:border-accent hover:text-accent disabled:opacity-40" disabled={busy} onClick={() => decide(onReject)}>Reject</button>
          </div>
        </div>
      </div>
    </div>
  );
}
