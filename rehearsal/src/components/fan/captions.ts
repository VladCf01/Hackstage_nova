/**
 * Styled captions for Clip Studio: the 14 styles the label picked (SUPERURZI-CAPTION-STYLES-SPEC.md), drawn on a
 * 720x1280 canvas. One renderer for everything: the live preview, the style picker cards and the exported clip, so
 * what the fan sees is what they download. Timings and parameters follow the ASS styles in ai-clipper's
 * caption_styles.py (font sizes are converted from libass units, see K).
 */

export const CW = 720;
export const CH = 1280;

export type CaptionStyleId =
  | "01-karaoke" | "02-pop" | "04-minimal" | "06-pov-hook" | "07-typewriter" | "11-outline" | "12-outline-fill"
  | "15-typewriter-soft" | "16-outline-echo" | "17-outline-letters" | "18-typewriter-letters" | "19-outline-tilt"
  | "20-solid-hollow" | "21-outline-accent";

export const CAPTION_STYLES: { id: CaptionStyleId; name: string; hint: string }[] = [
  { id: "01-karaoke", name: "Karaoke", hint: "se umple galben pe ritm" },
  { id: "02-pop", name: "Pop", hint: "un cuvânt mare, cu pop" },
  { id: "04-minimal", name: "Minimal", hint: "litere mici, discret" },
  { id: "06-pov-hook", name: "POV", hint: "textul tău sus, versuri jos" },
  { id: "07-typewriter", name: "Typewriter", hint: "cuvânt cu cuvânt" },
  { id: "11-outline", name: "Outline", hint: "contur uriaș" },
  { id: "12-outline-fill", name: "Outline fill", hint: "conturul se umple" },
  { id: "15-typewriter-soft", name: "Soft", hint: "italic, cu fade" },
  { id: "16-outline-echo", name: "Echo", hint: "contur cu ecou" },
  { id: "17-outline-letters", name: "Litere", hint: "contur, literă cu literă" },
  { id: "18-typewriter-letters", name: "Mașina de scris", hint: "literă cu literă" },
  { id: "19-outline-tilt", name: "Tilt", hint: "contur înclinat" },
  { id: "20-solid-hollow", name: "Plin + contur", hint: "două cuvinte, două feluri" },
  { id: "21-outline-accent", name: "Color", hint: "contur alb, galben, cyan" },
];

/**
 * Which styles fit which material. Podcasts get the quieter, readable ones (the karaoke the podcast clips were rendered
 * with, minimal, typewriters, POV); music videos and concerts get the whole set, including the big animated words.
 */
const PODCAST_STYLES: CaptionStyleId[] = ["01-karaoke", "04-minimal", "07-typewriter", "15-typewriter-soft", "18-typewriter-letters", "06-pov-hook"];
export function stylesForKind(kind: string | null | undefined): CaptionStyleId[] {
  return kind === "podcast" ? PODCAST_STYLES : CAPTION_STYLES.map((s) => s.id);
}

/** A caption word, times in seconds relative to the clip start. */
export interface CapWord { w: string; s: number; e: number }

// libass sizes fonts by ascent+descent (~1.165 em for Helvetica Neue): canvas px ≈ ASS size × K.
const K = 0.82; // calibrated against the approved ffmpeg renders of 05-body-go (/dev/captions)
const SANS = '"Helvetica Neue", Helvetica, Inter, Arial, sans-serif';
const SERIF = 'Georgia, "Gelasio", "Times New Roman", serif';
const WHITE = "#ffffff", BLACK = "#000000", YELLOW = "#ffe500", CYAN = "#00e5ff";
const SH61 = "rgba(0,0,0,.61)", SH50 = "rgba(0,0,0,.5)", SOFT = "rgba(0,0,0,.69)";

/* ------------------------------------------------------------------ words */

/** Words of [start, end] (midpoint rule) from [[word, s, e], ...] on the source timeline, relative to start. */
export function wordsFromTimings(t: [string, number, number][] | undefined, start: number, end: number): CapWord[] {
  if (!t?.length) return [];
  return t.filter(([, s, e]) => (s + e) / 2 >= start && (s + e) / 2 <= end)
    .map(([w, s, e]) => ({ w, s: Math.max(s, start) - start, e: Math.min(e, end) - start }));
}

/** A moment lyric that is real words (not the "♪ Song · Artist" tag the seed uses as a placeholder). */
export const realLyric = (l: string | null | undefined): string | null => (l && l.trim() && !l.includes("♪") ? l.trim() : null);

/** Styles that need words; the POV style can run on the fan's own text alone. */
export const needsWords = (id: CaptionStyleId) => id !== "06-pov-hook";

/** No timings: spread a text line over the clip at a sung pace, repeating with a breath between passes. */
export function wordsFromText(text: string, dur: number): CapWord[] {
  const ws = text.replace(/[♪·]/g, " ").split(/\s+/).filter(Boolean);
  if (!ws.length) return [];
  const out: CapWord[] = [];
  const step = 0.42;
  let t = 0.3;
  while (t < dur - 0.3) {
    for (const w of ws) {
      if (t >= dur - 0.2) break;
      out.push({ w, s: t, e: Math.min(t + step * 0.9, dur) });
      t += step;
    }
    t += 0.9;
  }
  return out;
}

/* ------------------------------------------------------------------ common algorithms (spec section 3) */

function lines(words: CapWord[], n: number, gap = 0.6): CapWord[][] {
  const out: CapWord[][] = [];
  let cur: CapWord[] = [];
  for (const w of words) {
    if (cur.length && (cur.length >= n || w.s - cur[cur.length - 1].e > gap)) { out.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out;
}

/** End time per line, never overlapping the next line. */
function ends(ls: CapWord[][], pad: number): number[] {
  return ls.map((l, i) => {
    const e = l[l.length - 1].e + pad;
    return i + 1 < ls.length ? Math.min(e, ls[i + 1][0].s - 0.02) : e;
  });
}

function wordEnd(words: CapWord[], i: number): number {
  const w = words[i], nx = words[i + 1];
  if (nx && nx.s - w.e < 0.6) return Math.min(Math.max(w.e, w.s + 0.18), nx.s);
  return w.e + 0.3;
}

function fit(txt: string, base = 150, chars = 5, lo = 80): number {
  return txt.length <= chars ? base : Math.max(lo, (base * chars) / txt.length);
}

const strip = (w: string) => w.replace(/^[,.]+|[,.]+$/g, "");
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, x: number) => a + (b - a) * clamp01(x);

/** Pop scale from keyframes [ms, scale][], given ms since the word started. */
function popScale(ms: number, keys: [number, number][]): number {
  if (ms <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (ms <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], (ms - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
  }
  return keys[keys.length - 1][1];
}

/* ------------------------------------------------------------------ drawing primitives */

interface TextOpts {
  size: number; // ASS size
  family?: string; weight?: number; italic?: boolean; spacing?: number;
  fill?: string | null; // null = hollow (transparent fill)
  outline?: number; outlineColor?: string; outlineAlpha?: number;
  shadow?: number; shadowColor?: string;
  scale?: number; rot?: number; alpha?: number;
  /** karaoke: fraction 0..1 of the word painted in kfColor (left to right) */
  kf?: number; kfColor?: string;
  /** shrink the font so the text never gets wider than this (canvas px) */
  maxW?: number;
}

const font = (o: TextOpts) => `${o.italic ? "italic " : ""}${o.weight ?? 700} ${o.size * K}px ${o.family ?? SANS}`;

let scratch: HTMLCanvasElement | null = null;
function scratchCtx(): CanvasRenderingContext2D {
  if (!scratch) { scratch = document.createElement("canvas"); scratch.width = CW; scratch.height = CH; }
  const c = scratch.getContext("2d")!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, CW, CH);
  return c;
}

function measure(ctx: CanvasRenderingContext2D, txt: string, o: TextOpts): number {
  ctx.save();
  ctx.font = font(o);
  if (o.spacing) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing}px`;
  const w = ctx.measureText(txt).width;
  ctx.restore();
  return w;
}

/**
 * Draws `txt` centred on (x, y) (middle baseline), or left-aligned at x when `left` is true.
 * Hollow text is drawn on a scratch canvas and composited, so its transparent inside never erases what is under it.
 */
function text(ctx: CanvasRenderingContext2D, txt: string, x: number, y: number, o: TextOpts, left = false) {
  if (!txt) return;
  if (o.maxW) {
    const w = measure(ctx, txt, o) + (o.outline ?? 0) * 2;
    if (w > o.maxW) o = { ...o, size: (o.size * o.maxW) / w, maxW: undefined };
  }
  const hollow = o.fill === null;
  const target = hollow ? scratchCtx() : ctx;
  target.save();
  target.globalAlpha = o.alpha ?? 1;
  target.translate(x, y);
  if (o.rot) target.rotate((o.rot * Math.PI) / 180);
  if (o.scale && o.scale !== 1) target.scale(o.scale, o.scale);
  target.font = font(o);
  if (o.spacing) (target as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing}px`;
  target.textAlign = left ? "left" : "center";
  target.textBaseline = "middle";
  target.lineJoin = "round";
  const ow = o.outline ?? 0;
  // shadow: the whole glyph + outline, offset, in the shadow colour
  if (o.shadow) {
    target.save();
    target.translate(o.shadow, o.shadow);
    target.fillStyle = target.strokeStyle = o.shadowColor ?? SH61;
    if (ow) { target.lineWidth = ow * 2; target.strokeText(txt, 0, 0); }
    target.fillText(txt, 0, 0);
    target.restore();
  }
  if (ow) {
    target.save();
    target.globalAlpha = (o.alpha ?? 1) * (o.outlineAlpha ?? 1);
    target.lineWidth = ow * 2;
    target.strokeStyle = o.outlineColor ?? BLACK;
    target.strokeText(txt, 0, 0);
    target.restore();
  }
  if (hollow) {
    target.globalCompositeOperation = "destination-out";
    target.fillText(txt, 0, 0);
    target.globalCompositeOperation = "source-over";
  } else {
    target.fillStyle = o.fill ?? WHITE;
    target.fillText(txt, 0, 0);
  }
  if (o.kf !== undefined && o.kf > 0) {
    const w = target.measureText(txt).width;
    const x0 = left ? 0 : -w / 2;
    target.save();
    target.beginPath();
    target.rect(x0, -o.size, w * clamp01(o.kf), o.size * 2);
    target.clip();
    target.fillStyle = o.kfColor ?? YELLOW;
    target.fillText(txt, 0, 0);
    target.restore();
  }
  target.restore();
  if (hollow) ctx.drawImage(scratch!, 0, 0);
}

/** A row of words centred on cx at y; `show(i)` decides which are drawn (hidden words keep their place). */
function row(ctx: CanvasRenderingContext2D, ws: string[], cx: number, y: number, o: TextOpts,
  per?: (i: number) => Partial<TextOpts> | null) {
  let space = measure(ctx, " ", o);
  let widths = ws.map((w) => measure(ctx, w, o));
  let total = widths.reduce((a, b) => a + b, 0) + space * (ws.length - 1);
  const maxW = CW - 100;
  if (total > maxW) { // long words: shrink the whole row so it stays inside the frame
    const k = maxW / total;
    o = { ...o, size: o.size * k };
    space *= k; widths = widths.map((w) => w * k); total = maxW;
  }
  let x = cx - total / 2;
  ws.forEach((w, i) => {
    const extra = per ? per(i) : {};
    if (extra !== null) text(ctx, w, x, y, { ...o, ...extra }, true);
    x += widths[i] + space;
  });
}

/** Wraps words into lines no wider than maxW (for the POV hook box). */
function wrapWords(ctx: CanvasRenderingContext2D, txt: string, o: TextOpts, maxW: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of txt.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && measure(ctx, t, o) > maxW) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}

/* ------------------------------------------------------------------ styles */

// y of a bottom-aligned line (alignment 2) for a given MarginV and ASS size: centre = bottom - half the line box
const bottomY = (marginV: number, size: number) => CH - marginV - (size * K * 1.165) / 2;

function karaokeLines(ctx: CanvasRenderingContext2D, words: CapWord[], t: number, size: number, marginV: number,
  ow: number, sh: number) {
  const ls = lines(words, 3), es = ends(ls, 0.25);
  const i = ls.findIndex((l, k) => t >= l[0].s && t < es[k]);
  if (i < 0) return;
  const l = ls[i];
  row(ctx, l.map((w) => w.w.toUpperCase()), CW / 2, bottomY(marginV, size),
    { size, fill: WHITE, outline: ow, shadow: sh, shadowColor: SH61 },
    (k) => ({ kf: (t - l[k].s) / Math.max(l[k].e - l[k].s, 0.01), kfColor: YELLOW }));
}

/** Word-at-a-time styles: the active word and ms since it started. */
function activeWord(words: CapWord[], t: number): { i: number; ms: number } | null {
  for (let i = 0; i < words.length; i++) if (t >= words[i].s && t < wordEnd(words, i)) return { i, ms: (t - words[i].s) * 1000 };
  return null;
}

const HOL: TextOpts = { size: 150, fill: null, outline: 4, outlineColor: WHITE, maxW: CW - 60 };

type Draw = (ctx: CanvasRenderingContext2D, words: CapWord[], t: number, hook: string) => void;

const DRAW: Record<CaptionStyleId, Draw> = {
  "01-karaoke": (ctx, words, t) => karaokeLines(ctx, words, t, 62, 330, 5, 2),

  "02-pop": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const txt = strip(words[a.i].w).toUpperCase();
    text(ctx, txt, CW / 2, CH / 2, {
      size: 104, maxW: CW - 60, fill: txt.length >= 5 ? YELLOW : WHITE, outline: 7, shadow: 3, shadowColor: SH50,
      scale: popScale(a.ms, [[0, 0.6], [90, 1.08], [160, 1]]),
    });
  },

  "04-minimal": (ctx, words, t) => {
    const ls = lines(words, 6, 0.8), es = ends(ls, 0.35);
    const i = ls.findIndex((l, k) => t >= l[0].s && t < es[k]);
    if (i < 0) return;
    const fade = Math.min(1, (t - ls[i][0].s) / 0.15, (es[i] - t) / 0.15);
    text(ctx, ls[i].map((w) => w.w).join(" ").toLowerCase(), CW / 2, bottomY(170, 44),
      { size: 44, weight: 400, spacing: 1, fill: WHITE, shadow: 2, shadowColor: SH50, alpha: clamp01(fade), maxW: CW - 160 });
  },

  "06-pov-hook": (ctx, words, t, hook) => {
    const o: TextOpts = { size: 50, fill: BLACK };
    const ls = wrapWords(ctx, hook.trim() || "POV: scrie textul tău", o, CW - 140 - 32);
    const lh = 50 * K * 1.2, pad = 16;
    let y = 190 + pad;
    ls.forEach((l) => {
      const w = measure(ctx, l, o);
      ctx.fillStyle = WHITE;
      ctx.fillRect(CW / 2 - w / 2 - pad, y - pad, w + pad * 2, lh + pad * 2);
      y += lh;
    });
    y = 190 + pad;
    ls.forEach((l) => { text(ctx, l, CW / 2, y + lh / 2, o); y += lh; });
    karaokeLines(ctx, words, t, 46, 200, 4, 1);
  },

  "07-typewriter": (ctx, words, t) => {
    const ls = lines(words, 4), es = ends(ls, 0.3);
    const i = ls.findIndex((l, k) => t >= l[0].s && t < es[k]);
    if (i < 0) return;
    const l = ls[i];
    row(ctx, l.map((w) => w.w.toUpperCase()), CW / 2, bottomY(330, 60),
      { size: 60, fill: WHITE, outline: 5, shadow: 2, shadowColor: SH61 }, (k) => (k === 0 || t >= l[k].s ? {} : null));
  },

  "11-outline": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const txt = words[a.i].w.toUpperCase();
    text(ctx, txt, 360, 760, { ...HOL, size: fit(txt), scale: popScale(a.ms, [[0, 0.85], [120, 1]]) });
  },

  "12-outline-fill": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const w = words[a.i], txt = w.w.toUpperCase();
    const k = Math.max(w.e - w.s, 0.08);
    const size = fit(txt);
    text(ctx, txt, 360, 760, { ...HOL, size });
    // the fill sweeps white over the hollow word while it is sung
    text(ctx, txt, 360, 760, { size, maxW: CW - 60, outline: 4, fill: "rgba(0,0,0,0)", kf: (t - w.s) / k, kfColor: WHITE, outlineAlpha: 0 });
  },

  "15-typewriter-soft": (ctx, words, t) => {
    const ls = lines(words, 4, 0.8), es = ends(ls, 0.4);
    const i = ls.findIndex((l, k) => t >= l[0].s && t < es[k]);
    if (i < 0) return;
    const l = ls[i];
    const newest = l.reduce((n, w, k) => (k === 0 || t >= w.s ? k : n), 0);
    row(ctx, l.map((w) => w.w.toLowerCase()), 360, 880,
      { size: 58, family: SERIF, weight: 400, italic: true, fill: WHITE, outline: 3, outlineColor: SOFT, shadow: 2, shadowColor: SOFT },
      (k) => {
        if (k > newest) return null;
        if (k === newest) return { alpha: clamp01((t - (k === 0 ? l[0].s : l[k].s)) / 0.18) };
        return {};
      });
  },

  "16-outline-echo": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const txt = words[a.i].w.toUpperCase();
    const o = { ...HOL, size: fit(txt), scale: popScale(a.ms, [[0, 0.85], [120, 1]]) };
    text(ctx, txt, 360, 650, { ...o, outlineAlpha: 0.25 });
    text(ctx, txt, 360, 725, { ...o, outlineAlpha: 0.5 });
    text(ctx, txt, 360, 800, o);
  },

  "17-outline-letters": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const w = words[a.i], txt = w.w.toUpperCase();
    const step = Math.max((w.e - w.s) / txt.length, 0.03);
    const n = Math.min(txt.length, Math.floor((t - w.s) / step) + 1);
    let o: TextOpts = { ...HOL, size: fit(txt), maxW: undefined };
    const full = measure(ctx, txt, o) + 8;
    if (full > CW - 60) o = { ...o, size: (o.size * (CW - 60)) / full };
    text(ctx, txt.slice(0, n), 360 - measure(ctx, txt, o) / 2, 760, o, true);
  },

  "18-typewriter-letters": (ctx, words, t) => {
    const ls = lines(words, 3), es = ends(ls, 0.4);
    const i = ls.findIndex((l, k) => t >= l[0].s && t < es[k]);
    if (i < 0) return;
    const l = ls[i];
    // each word types out letter by letter from its start; the space before a word appears with that word
    const shown = l.map((w) => {
      const up = w.w.toUpperCase();
      if (t < w.s) return "";
      const step = Math.max((w.e - w.s) / up.length, 0.03);
      return up.slice(0, Math.min(up.length, Math.floor((t - w.s) / step) + 1));
    }).filter(Boolean).join(" ");
    const full = l.map((w) => w.w.toUpperCase()).join(" ");
    let o: TextOpts = { size: 58, fill: WHITE, outline: 5, shadow: 2, shadowColor: SH61 };
    const fw = measure(ctx, full, o) + 10;
    if (fw > CW - 100) o = { ...o, size: (o.size * (CW - 100)) / fw };
    text(ctx, shown, 360 - measure(ctx, full, o) / 2, 900, o, true);
  },

  "19-outline-tilt": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const txt = words[a.i].w.toUpperCase();
    // ASS \frz is counter-clockwise; canvas rotate() is clockwise
    text(ctx, txt, 360, 760, { ...HOL, size: fit(txt), rot: a.i % 2 === 0 ? 7 : -7, scale: popScale(a.ms, [[0, 0.7], [110, 1.04], [170, 1]]) });
  },

  "20-solid-hollow": (ctx, words, t) => {
    const ps = lines(words, 2), es = ends(ps, 0.3);
    const i = ps.findIndex((p, k) => t >= p[0].s && t < es[k]);
    if (i < 0) return;
    const [w1, w2] = ps[i];
    const t1 = w1.w.toUpperCase();
    text(ctx, t1, 360, 700, { size: fit(t1, 120, 6), maxW: CW - 60, fill: WHITE, outline: 3, shadow: 2, shadowColor: SH50,
      scale: popScale((t - w1.s) * 1000, [[0, 0.8], [100, 1]]) });
    if (w2 && t >= w2.s) {
      const t2 = w2.w.toUpperCase();
      text(ctx, t2, 360, 830, { size: fit(t2, 120, 6), maxW: CW - 60, fill: null, outline: 4, outlineColor: WHITE,
        scale: popScale((t - w2.s) * 1000, [[0, 0.8], [100, 1]]) });
    }
  },

  "21-outline-accent": (ctx, words, t) => {
    const a = activeWord(words, t);
    if (!a) return;
    const txt = words[a.i].w.toUpperCase();
    text(ctx, txt, 360, 760, { ...HOL, outline: 5, outlineColor: [WHITE, YELLOW, CYAN][a.i % 3], size: fit(txt),
      scale: popScale(a.ms, [[0, 0.85], [120, 1]]) });
  },
};

/** Draws the captions of `style` at clip time `t` onto a 720x1280 context (the caller scales the context). */
export function drawCaptions(ctx: CanvasRenderingContext2D, style: CaptionStyleId, words: CapWord[], t: number, hook = "") {
  ctx.save();
  DRAW[style](ctx, words, t, hook);
  ctx.restore();
}

export const isCaptionStyle = (s: string): s is CaptionStyleId => CAPTION_STYLES.some((x) => x.id === s);
