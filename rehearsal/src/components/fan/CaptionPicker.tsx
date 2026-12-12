"use client";
import { useEffect, useMemo, useRef } from "react";
import { Ban } from "lucide-react";
import { motion } from "motion/react";
import { spring } from "../motion";
import { CAPTION_STYLES, CH, CW, drawCaptions, needsWords, type CapWord, type CaptionStyleId } from "./captions";

/** Live styled captions over the preview video: a canvas the size of the frame, redrawn every animation frame. */
export function CaptionOverlay({ video, style, words, start, hook }: {
  video: React.RefObject<HTMLVideoElement | null>; style: CaptionStyleId | null; words: CapWord[]; start: number; hook: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    let raf = 0;
    const s = c.width / CW;
    const tick = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      const v = video.current;
      if (style && v) {
        ctx.setTransform(s, 0, 0, s, 0, 0);
        drawCaptions(ctx, style, words, v.currentTime - start, hook);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [video, style, words, start, hook]);
  return <canvas ref={ref} width={CW / 2} height={CH / 2} aria-hidden className="pointer-events-none absolute inset-0 size-full" />;
}

/** A few seconds of the clip's own words, looped, for the picker cards. */
function sampleWords(words: CapWord[]): { words: CapWord[]; loop: number } {
  if (!words.length) return { words: [], loop: 3 };
  const t0 = words[0].s;
  const win = words.filter((w) => w.s - t0 < 4.2).map((w) => ({ ...w, s: w.s - t0 + 0.2, e: w.e - t0 + 0.2 }));
  return { words: win, loop: Math.max(2.5, win[win.length - 1].e + 0.9) };
}

/**
 * Style picker: one card per style the label approved, each playing the clip's own words in that style over the
 * kit poster, so the fan compares looks before choosing. Plus "Fără" (no styled captions).
 */
export function CaptionPicker({ value, onChange, words, poster, hook, timed, allowed }: {
  value: CaptionStyleId | null; onChange: (s: CaptionStyleId | null) => void; words: CapWord[]; poster: string | null; hook: string;
  /** the styles that fit this material (stylesForKind) */
  allowed?: CaptionStyleId[];
  /** true when the words carry real timings (vs a lyric line spread evenly) */
  timed: boolean;
}) {
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const sample = useMemo(() => sampleWords(words), [words]);
  // without words only the POV style (the fan's own text in a box) makes sense
  const styles = useMemo(
    () => CAPTION_STYLES.filter((s) => (!allowed || allowed.includes(s.id)) && (words.length > 0 || !needsWords(s.id))),
    [words.length, allowed],
  );
  useEffect(() => {
    const img = new Image();
    let ready = false;
    if (poster) { img.src = poster; img.onload = () => { ready = true; }; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = ((now - t0) / 1000) % sample.loop;
      styles.forEach((st, i) => {
        const c = refs.current[i];
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        const s = c.width / CW;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#111";
        ctx.fillRect(0, 0, c.width, c.height);
        if (ready && img.naturalWidth) {
          const k = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight);
          const w = img.naturalWidth * k, h = img.naturalHeight * k;
          ctx.globalAlpha = 0.75;
          ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
          ctx.globalAlpha = 1;
        }
        ctx.setTransform(s, 0, 0, s, 0, 0);
        drawCaptions(ctx, st.id, sample.words, t, hook);
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sample, poster, hook, styles]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <p className="text-[15px] font-semibold">Subtitrări</p>
        <p className="text-[12px] text-dim">{value ? CAPTION_STYLES.find((s) => s.id === value)?.hint : "alege un stil"}</p>
      </div>
      <div className="-mx-5 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Stil subtitrări">
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          onClick={() => onChange(null)}
          className={`flex w-[76px] shrink-0 snap-start flex-col items-center gap-2 p-[3px] text-[12px] font-semibold transition-colors duration-200 active:scale-[.97] ${value === null ? "text-accent" : "text-dim"}`}
        >
          <span className="relative flex aspect-[9/16] w-full items-center justify-center rounded-2xl bg-raise">
            <Ban size={20} aria-hidden />
            {value === null && <motion.span layoutId="caption-ring" transition={spring} className="pointer-events-none absolute -inset-[3px] rounded-[19px] border-2 border-accent" aria-hidden />}
          </span>
          Fără
        </button>
        {styles.map((st, i) => (
          <button
            key={st.id}
            type="button"
            role="radio"
            aria-checked={value === st.id}
            onClick={() => onChange(st.id)}
            className={`flex w-[76px] shrink-0 snap-start flex-col items-center gap-2 p-[3px] text-[12px] font-semibold leading-tight transition-colors duration-200 active:scale-[.97] ${value === st.id ? "text-accent" : "text-foreground"}`}
          >
            <span className="relative block w-full">
              <canvas
                ref={(el) => { refs.current[i] = el; }}
                width={152}
                height={270}
                aria-hidden
                className="block aspect-[9/16] w-full rounded-2xl"
              />
              {value === st.id && <motion.span layoutId="caption-ring" transition={spring} className="pointer-events-none absolute -inset-[3px] rounded-[19px] border-2 border-accent" aria-hidden />}
            </span>
            <span className="text-center">{st.name}</span>
          </button>
        ))}
      </div>
      {words.length === 0 ? (
        <p className="text-[12px] leading-snug text-dim">Pentru momentul ăsta nu avem încă versurile sincronizate, așa că stilurile cu versuri apar după ce echipa le încarcă. Poți folosi POV, cu textul tău sus.</p>
      ) : !timed && (
        <p className="text-[12px] leading-snug text-dim">Versurile momentului rulează pe un ritm aproximativ (nu sunt încă sincronizate pe cuvânt).</p>
      )}
    </div>
  );
}
