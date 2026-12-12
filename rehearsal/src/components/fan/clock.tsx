"use client";
import { createContext, useContext, useEffect, useState } from "react";

/** Server clock minus device clock, in ms. Every phone that adds it gets the same "now". */
export const ClockOffset = createContext(0);

/** Server-synced current time in ms, re-rendered every `tickMs`. */
export function useNow(tickMs = 1000): number {
  const offset = useContext(ClockOffset);
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return t + offset;
}

export const pad = (n: number) => String(n).padStart(2, "0");

/** 83 -> "1:23", 3700 -> "1:01:40" */
export function clockText(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
