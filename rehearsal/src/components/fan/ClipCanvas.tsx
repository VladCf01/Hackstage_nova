"use client";
import { useEffect, useRef } from "react";
import { drawFrame, OUT_H, OUT_W, type ExportSpec } from "./ClipExport";

type Spec = Omit<ExportSpec, "src" | "startS" | "endS">;

/**
 * The clip exactly as it will be exported, live: a hidden video (it also plays the sound) drawn every animation
 * frame through the same drawFrame() the export uses (auto-framing, the fan's text, styled captions).
 * Loops [start, end].
 */
export function ClipCanvas({ src, start, end, spec, muted, className, children }: {
  src: string; start: number; end: number; spec: Spec; muted: boolean; className?: string; children?: React.ReactNode;
}) {
  const vref = useRef<HTMLVideoElement>(null);
  const cref = useRef<HTMLCanvasElement>(null);
  const specRef = useRef(spec);
  useEffect(() => { specRef.current = spec; }, [spec]);

  useEffect(() => {
    const v = vref.current;
    if (!v) return;
    const go = () => { v.currentTime = start; v.play().catch(() => {}); };
    if (v.readyState >= 1) go(); else v.addEventListener("loadedmetadata", go, { once: true });
    return () => v.removeEventListener("loadedmetadata", go);
  }, [start, src]);

  useEffect(() => {
    const v = vref.current, c = cref.current;
    const ctx = c?.getContext("2d");
    if (!v || !c || !ctx) return;
    let raf = 0;
    const tick = () => {
      if (v.currentTime >= end || v.currentTime < start - 0.5) v.currentTime = start;
      if (v.readyState >= 2) {
        ctx.setTransform(c.width / OUT_W, 0, 0, c.height / OUT_H, 0, 0);
        drawFrame(ctx, v, { ...specRef.current, startS: start });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, end]);

  return (
    <div className={`relative aspect-[9/16] overflow-hidden bg-black ${className ?? ""}`}>
      {/* kept in the layout (not display:none) so every browser keeps decoding frames */}
      <video ref={vref} src={src} muted={muted} playsInline preload="auto" crossOrigin="anonymous"
        className="pointer-events-none absolute inset-0 size-full opacity-0" aria-hidden />
      <canvas ref={cref} width={540} height={960} className="absolute inset-0 size-full" aria-label="Previzualizare clip" />
      {children}
    </div>
  );
}
