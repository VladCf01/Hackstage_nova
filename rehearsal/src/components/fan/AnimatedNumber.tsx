"use client";
import { useEffect, useRef, useState } from "react";
import { num } from "./ro";

/** Counts to its new value (900 ms, ease-out) and pops once. Jumps straight there with reduced motion. */
export function AnimatedNumber({ value, from, className }: { value: number; from?: number; className?: string }) {
  const [shown, setShown] = useState(from ?? value);
  const shownRef = useRef(shown);
  const el = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const start = shownRef.current;
    if (start === value) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const node = el.current;
    if (node && !reduce) {
      node.classList.remove("fan-pop");
      void node.offsetWidth;
      node.classList.add("fan-pop");
    }
    const t0 = performance.now();
    const dur = 900;
    let raf = 0;
    const step = (t: number) => {
      const p = reduce ? 1 : Math.min(1, (t - t0) / dur);
      const v = Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3)));
      shownRef.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span ref={el} className={`inline-block tabular-nums ${className ?? ""}`}>
      {num(shown)}
    </span>
  );
}
