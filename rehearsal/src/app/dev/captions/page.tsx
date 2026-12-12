"use client";
import { useEffect, useRef, useState } from "react";
import { CAPTION_STYLES, CW, drawCaptions, type CapWord } from "@/components/fan/captions";
import ref from "./ref-words.json";

/**
 * Design check for the styled captions: all 14 styles on the reference moment (05-body-go, Antonia LIVE NIBIRU,
 * 22:31.5-22:56.5) at one time, to set beside the approved ffmpeg renders (ai-clipper caption_styles.py).
 * ?t=6.6 picks the time; the default steps through the spec's acceptance times.
 */
export default function CaptionsDev() {
  const refs = useRef<(HTMLCanvasElement | null)[]>([]);
  const [t, setT] = useState(() => {
    const q = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("t");
    return q ? Number(q) : 6.6;
  });
  useEffect(() => {
    CAPTION_STYLES.forEach((st, i) => {
      const c = refs.current[i];
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#3a3a3a";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.setTransform(c.width / CW, 0, 0, c.width / CW, 0, 0);
      drawCaptions(ctx, st.id, ref as CapWord[], t, "POV: ești în primul rând la Antonia");
    });
  }, [t]);
  return (
    <main className="p-4">
      <div className="mb-3 flex items-center gap-3 text-sm">
        <b>Caption styles</b> · t = {t.toFixed(1)} s
        {[2.3, 6.6, 16.4].map((x) => (
          <button key={x} type="button" onClick={() => setT(x)} className="rounded border border-line px-2 py-1">{x}s</button>
        ))}
      </div>
      <div id="sheet" className="grid w-fit grid-cols-7 gap-0">
        {CAPTION_STYLES.map((st, i) => (
          <canvas key={st.id} ref={(el) => { refs.current[i] = el; }} width={180} height={320} title={st.id} />
        ))}
      </div>
    </main>
  );
}
