/** In-browser export of a vertical clip: the source video's cropped frames + text on a 720x1280 canvas,
 * recorded in real time together with the video's audio. Same-origin media only (a cross-origin file would taint the canvas). */

import { CW, drawCaptions, type CapWord, type CaptionStyleId } from "./captions";
import { centreAt, shotAt, type ReframePlan } from "./kitAssets";
import { FADE_IN_S, FADE_OUT_S } from "@/lib/clipLength";

// 1080p vertical: the sources are 1080p, so the exported clip keeps that quality for posting.
export const OUT_W = 1080;
export const OUT_H = 1920;
// Where the text sits, as fractions of the frame. The preview (Cutter.tsx) uses the same numbers.
export const TEXT = { fontW: 0.064, topY: 0.22, lyricY: 0.78, maxW: 0.84, lineH: 1.2 };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export interface ExportSpec {
  src: string;
  startS: number;
  endS: number;
  /** horizontal crop position, 0..100 (CSS object-position x) */
  posX: number;
  topText: string;
  lyricText: string;
  /** styled captions (replace the plain lyric line); words are relative to startS */
  captionStyle?: CaptionStyleId | null;
  captionWords?: CapWord[];
  /** framing: auto = the pipeline's plan (face crop / pan / blur per shot), center / manual = cover-crop at
   *  50% / posX, full = the whole frame over a blurred copy (ai-clipper --layout blur) */
  frame?: FrameMode;
  reframe?: ReframePlan | null;
}
export type FrameMode = "auto" | "center" | "full" | "manual";
export interface ExportResult { blob: Blob; mime: string; ext: "mp4" | "webm" }

export function pickMime(): { mime: string; ext: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const tries: [string, "mp4" | "webm"][] = [
    ["video/mp4;codecs=avc1", "mp4"], ["video/mp4", "mp4"], ["video/webm;codecs=vp9", "webm"], ["video/webm", "webm"],
  ];
  for (const [mime, ext] of tries) if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawText(ctx: CanvasRenderingContext2D, text: string, cyFrac: number) {
  if (!text.trim()) return;
  const fs = OUT_W * TEXT.fontW;
  ctx.font = `800 ${fs}px ${FONT}`;
  const lines = wrap(ctx, text.trim(), OUT_W * TEXT.maxW);
  const lh = fs * TEXT.lineH;
  const top = OUT_H * cyFrac - (lines.length * lh) / 2;
  ctx.fillStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,.7)";
  ctx.shadowBlur = OUT_W * 0.012;
  ctx.shadowOffsetY = OUT_W * 0.003;
  lines.forEach((l, i) => ctx.fillText(l, OUT_W / 2, top + lh * i + lh / 2));
  ctx.shadowColor = "transparent";
}

let blurBuf: HTMLCanvasElement | null = null;
/** A cheap, cross-browser blur: draw tiny, scale up smoothed (canvas filter support varies). */
function drawBlurred(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, vw: number, vh: number) {
  if (!blurBuf) { blurBuf = document.createElement("canvas"); blurBuf.width = 36; blurBuf.height = 64; }
  const b = blurBuf.getContext("2d")!;
  const s = Math.max(36 / vw, 64 / vh);
  b.drawImage(v, (36 - vw * s) / 2, (64 - vh * s) / 2, vw * s, vh * s);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = 0.9;
  ctx.drawImage(blurBuf, 0, 0, OUT_W, OUT_H);
  ctx.restore();
}

type FrameSpec = Pick<ExportSpec, "posX" | "topText" | "lyricText" | "captionStyle" | "captionWords" | "reframe" | "frame"> & { startS?: number };

/**
 * One output frame at OUT_W x OUT_H (the caller may scale the context for a smaller preview):
 * the video framed for 9:16, then the fan's text and the styled captions on top.
 * Framing: with the pipeline's plan (autoFrame) it follows ai-clipper's --layout track: crop on the face of the shot,
 * pan when the face moves, full frame over a blurred copy on wide shots. Otherwise a manual cover-crop at posX.
 */
export function drawFrame(ctx: CanvasRenderingContext2D, v: HTMLVideoElement, spec: FrameSpec, mediaTime?: number) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  const vw = v.videoWidth, vh = v.videoHeight;
  // the time of the frame actually drawn (requestVideoFrameCallback), so a camera cut never gets the previous shot's crop
  const now = mediaTime ?? v.currentTime;
  const mode = spec.frame ?? "manual";
  if (vw && vh) {
    const shot = mode === "auto" && spec.reframe ? shotAt(spec.reframe, now) : null;
    if (mode === "full" || (shot && shot.mode === "blur")) {
      drawBlurred(ctx, v, vw, vh);
      const h = (vh * OUT_W) / vw;
      ctx.drawImage(v, 0, (OUT_H - h) / 2, OUT_W, h);
    } else if (shot) {
      const s = OUT_H / vh, sw = vw * s;
      const cx = centreAt(shot, now) ?? 0.5;
      const x = Math.min(Math.max(cx * sw - OUT_W / 2, 0), sw - OUT_W);
      ctx.drawImage(v, -x, 0, sw, OUT_H);
    } else {
      const s = Math.max(OUT_W / vw, OUT_H / vh);
      const dw = vw * s, dh = vh * s;
      const px = mode === "manual" ? spec.posX : 50;
      ctx.drawImage(v, (OUT_W - dw) * (px / 100), (OUT_H - dh) / 2, dw, dh);
    }
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const style = spec.captionStyle ?? null;
  // the POV style draws the fan's text itself (in its white box), so the plain top line is skipped there
  if (style !== "06-pov-hook") drawText(ctx, spec.topText, TEXT.topY);
  if (style) {
    ctx.save();
    ctx.scale(OUT_W / CW, OUT_W / CW); // caption styles are specified on a 720x1280 canvas
    drawCaptions(ctx, style, spec.captionWords ?? [], now - (spec.startS ?? 0), spec.topText);
    ctx.restore();
  } else {
    drawText(ctx, spec.lyricText, TEXT.lyricY);
  }
}

/**
 * Safari only lets a media element play with sound, and an AudioContext run, when that starts inside a user gesture.
 * The export loads the file first, so its play() lands outside the click. Call this synchronously in the click that
 * starts the export: it creates the element and the audio context there and unlocks both; exportClip then uses them.
 */
let primed: { src: string; v: HTMLVideoElement; ac: AudioContext } | null = null;
export function primeExport(src: string) {
  try {
    if (primed) void primed.ac.close();
    const v = document.createElement("video");
    v.src = src;
    v.playsInline = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.play().catch(() => {}); // play + pause in the same tick: no sound, but the element now counts as user-started
    v.pause();
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    void ac.resume();
    primed = { src, v, ac };
  } catch {
    primed = null;
  }
}

export async function exportClip(
  spec: ExportSpec,
  onProgress: (doneS: number, totalS: number) => void,
  signal: { aborted: boolean },
): Promise<ExportResult> {
  const fmt = pickMime();
  if (!fmt) throw new Error("NO_RECORDER");
  const total = spec.endS - spec.startS;

  const pre = primed && primed.src === spec.src ? primed : null;
  primed = null;
  let v: HTMLVideoElement;
  if (pre) {
    v = pre.v;
  } else {
    v = document.createElement("video");
    v.src = spec.src;
    v.playsInline = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
  }
  if (v.readyState < 2) {
    await new Promise<void>((res, rej) => {
      v.onloadeddata = () => res();
      v.onerror = () => rej(new Error("LOAD"));
      if (v.error) rej(new Error("LOAD"));
    });
  }
  v.currentTime = spec.startS;
  await new Promise<void>((res) => { v.onseeked = () => res(); });

  const canvas = document.createElement("canvas");
  canvas.width = OUT_W;
  canvas.height = OUT_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("NO_CANVAS");
  drawFrame(ctx, v, spec);

  const stream = canvas.captureStream(30);
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ac = pre?.ac ?? new AC();
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    await ac.resume();
    // Audio goes only to the recorder, not the speakers.
    const dest = ac.createMediaStreamDestination();
    // short fades at both edges: a clip never starts or stops with a click
    const gain = ac.createGain();
    gain.gain.value = 0;
    ac.createMediaElementSource(v).connect(gain);
    gain.connect(dest);
    let fadingOut = false;
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

    const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 14_000_000 });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    const stopped = new Promise<void>((res, rej) => { rec.onstop = () => res(); rec.onerror = () => rej(new Error("REC")); });

    rec.start(500);
    await v.play();
    gain.gain.setValueAtTime(0, ac.currentTime);
    gain.gain.linearRampToValueAtTime(1, ac.currentTime + FADE_IN_S);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; clearInterval(timer); resolve(); } };
      const check = () => {
        onProgress(Math.min(total, Math.max(0, v.currentTime - spec.startS)), total);
        const left = spec.endS - v.currentTime;
        if (!fadingOut && left <= FADE_OUT_S + 0.15) {
          fadingOut = true;
          gain.gain.cancelScheduledValues(ac.currentTime);
          gain.gain.setValueAtTime(gain.gain.value, ac.currentTime);
          gain.gain.linearRampToValueAtTime(0, ac.currentTime + Math.max(0.05, left));
        }
        if (signal.aborted || v.currentTime >= spec.endS || v.ended) finish();
      };
      type RVFC = HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, m: { mediaTime: number }) => void) => number };
      const rv = v as RVFC;
      if (rv.requestVideoFrameCallback) {
        // draw once per decoded frame, at that frame's own time
        const onFrame = (_n: number, m: { mediaTime: number }) => {
          if (done) return;
          drawFrame(ctx, v, spec, m.mediaTime);
          rv.requestVideoFrameCallback!(onFrame);
        };
        rv.requestVideoFrameCallback(onFrame);
        timer = setInterval(check, 100);
      } else {
        timer = setInterval(() => { drawFrame(ctx, v, spec); check(); }, 1000 / 30);
      }
    });
    v.pause();
    if (rec.state !== "inactive") rec.stop();
    await stopped;
    if (signal.aborted) throw new Error("ABORTED");
    const blob = new Blob(chunks, { type: fmt.mime.split(";")[0] });
    return { blob, mime: fmt.mime.split(";")[0], ext: fmt.ext };
  } finally {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    v.pause();
    v.removeAttribute("src");
    v.load();
    void ac.close();
  }
}
