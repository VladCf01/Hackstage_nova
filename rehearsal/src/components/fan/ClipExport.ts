/** In-browser export of a vertical clip: the source video's cropped frames + text on a 720x1280 canvas,
 * recorded in real time together with the video's audio. Same-origin media only (a cross-origin file would taint the canvas). */

import { drawCaptions, type CapWord, type CaptionStyleId } from "./captions";

export const OUT_W = 720;
export const OUT_H = 1280;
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
}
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

/** Draws the video "cover"-cropped into the frame, the way CSS object-fit: cover + object-position does. */
export function drawFrame(
  ctx: CanvasRenderingContext2D, v: HTMLVideoElement,
  spec: Pick<ExportSpec, "posX" | "topText" | "lyricText" | "captionStyle" | "captionWords"> & { startS?: number },
) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  const vw = v.videoWidth, vh = v.videoHeight;
  if (vw && vh) {
    const s = Math.max(OUT_W / vw, OUT_H / vh);
    const dw = vw * s, dh = vh * s;
    ctx.drawImage(v, (OUT_W - dw) * (spec.posX / 100), (OUT_H - dh) / 2, dw, dh);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const style = spec.captionStyle ?? null;
  // the POV style draws the fan's text itself (in its white box), so the plain top line is skipped there
  if (style !== "06-pov-hook") drawText(ctx, spec.topText, TEXT.topY);
  if (style) {
    drawCaptions(ctx, style, spec.captionWords ?? [], v.currentTime - (spec.startS ?? 0), spec.topText);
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
    ac.createMediaElementSource(v).connect(dest);
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

    const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 6_000_000 });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    const stopped = new Promise<void>((res, rej) => { rec.onstop = () => res(); rec.onerror = () => rej(new Error("REC")); });

    rec.start(500);
    await v.play();
    await new Promise<void>((resolve) => {
      const tick = () => {
        drawFrame(ctx, v, spec);
        const done = Math.min(total, Math.max(0, v.currentTime - spec.startS));
        onProgress(done, total);
        if (signal.aborted || v.currentTime >= spec.endS || v.ended) { clearInterval(timer); resolve(); }
      };
      timer = setInterval(tick, 1000 / 30);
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
