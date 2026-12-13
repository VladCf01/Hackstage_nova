"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from "react";
import { CAPTION_STYLES, isCaptionStyle, wordsFromTimings, type CaptionStyleId } from "@/components/fan/captions";
import { ClipCanvas } from "@/components/fan/ClipCanvas";
import { useKitAssets } from "@/components/fan/kitAssets";

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

/** The framing the fan most likely exported with: the moment's approved layout, else the default for the kind. */
function staffFrame(kit: any, momentId: number | null, hasPlan: boolean): "auto" | "center" | "full" {
  const m = kit?.moments?.find((x: any) => x.id === momentId);
  const l = m?.layout ?? "track";
  if ((l === "track" || l === "blur") && hasPlan) return "auto";
  return "center";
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
  const missing = false; // ClipCanvas shows black when the file is missing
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
  const assets = useKitAssets(kit?.assets, kit?.kind);
  const capWords = useMemo(() => wordsFromTimings(assets.words ?? undefined, start, end), [assets.words, start, end]);
  const spec = useMemo(() => ({
    posX: 50, topText: clip.overlay_text ?? "", lyricText: lyric, captionStyle: style, captionWords: capWords,
    reframe: assets.reframe, frame: staffFrame(kit, clip.moment_id, !!assets.reframe),
  }), [clip.overlay_text, clip.moment_id, kit, lyric, style, capWords, assets.reframe]);
  const codeText = clip.code_status === "found" ? "găsit" : clip.code_status === "missing" ? "lipsă" : "în așteptare";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of clip #${clip.id}`}
        className="flex max-h-full w-full max-w-2xl gap-6 overflow-auto rounded-3xl border border-line bg-panel p-5 text-[13px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-[9/16] w-[270px] shrink-0 overflow-hidden rounded-2xl border border-line bg-black" style={{ containerType: "inline-size" }}>
          {src && !missing ? (
            <>
              <ClipCanvas src={src} start={start} end={end > start ? end : start + 15} spec={spec} muted={muted} className="absolute inset-0 size-full" />
            </>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center text-dim">
              <b className="text-foreground">Lipsește fișierul video</b>
              <span className="break-all">{src ?? "niciun material pentru acest clip"}</span>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-display text-[18px] font-bold tracking-tight">Clip #{clip.id}</h2>
            <button className="rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold transition-colors hover:border-accent/60 hover:text-accent" onClick={onClose} aria-label="Închide previzualizarea">Închide</button>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <dt className="text-dim">Fan</dt><dd>{clip.fan_name} <span className="text-dim">{clip.fan_city}</span></dd>
            <dt className="text-dim">Material</dt><dd>{clip.kit_title}</dd>
            <dt className="text-dim">Fragment</dt><dd>{mmss(start)}–{mmss(end)} · {Math.round(end - start)} s</dd>
            <dt className="text-dim">Text sus</dt><dd>{clip.overlay_text || <span className="text-dim">fără</span>}</dd>
            <dt className="text-dim">Versuri</dt><dd>{lyric || <span className="text-dim">oprite</span>}</dd>
            <dt className="text-dim">Subtitrare</dt><dd>{style ? CAPTION_STYLES.find((s) => s.id === style)?.name : <span className="text-dim">fără</span>}</dd>
            <dt className="text-dim">Platformă</dt><dd>{clip.platform}{clip.account_handle ? ` · @${String(clip.account_handle).replace(/^@/, "")}` : ""}</dd>
            <dt className="text-dim">Cod</dt>
            <dd><b>{clip.caption_code}</b> <span className={codeText === "găsit" ? "text-accent" : codeText === "lipsă" ? "text-red-400" : "text-dim"}>{codeText}</span></dd>
            <dt className="text-dim">Link</dt><dd className="break-all"><a className="text-accent underline" href={clip.post_url} target="_blank" rel="noreferrer">{clip.post_url}</a></dd>
          </dl>
          {src && !missing && (
            <div className="flex gap-2">
              <button className="rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold transition-colors hover:border-accent/60 hover:text-accent" onClick={() => setMuted(!muted)}>{muted ? "Pornește sunetul" : "Oprește sunetul"}</button>
              <button className="rounded-full border border-line px-3 py-1.5 text-[12px] font-semibold transition-colors hover:border-accent/60 hover:text-accent" onClick={toStart}>De la început</button>
            </div>
          )}
          {failed && error && <p role="alert" className="mt-auto rounded-2xl border border-red-500/60 px-4 py-2.5 text-red-300">{error}</p>}
          <div className={`${failed && error ? "" : "mt-auto "}flex gap-2 border-t border-line pt-3`}>
            <button className="rounded-full bg-accent px-4 py-2 font-bold text-black transition hover:brightness-110 disabled:opacity-40" disabled={busy} onClick={() => decide(onApprove)}>Aprobă</button>
            <button className="rounded-full border border-red-500/40 px-4 py-2 font-semibold text-red-300 transition-colors hover:bg-red-500/10 disabled:opacity-40" disabled={busy} onClick={() => decide(onReject)}>Respinge</button>
          </div>
        </div>
      </div>
    </div>
  );
}
