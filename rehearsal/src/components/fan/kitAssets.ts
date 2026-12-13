"use client";
import { useEffect, useState } from "react";

/**
 * Precomputed per-kit assets from the ai-clipper pipeline (pipeline/gen_kit_assets.py), served next to the video:
 *   <assets>.words.json    [[word, start_s, end_s], ...] on the source timeline (lyric fixes applied)
 *   <assets>.captions.json    songs only, same shape: the real lyrics when found (lib/lyrics), else the Whisper words
 *   <assets>.reframe.json  face-tracked 9:16 plan: per camera shot, crop on a face, pan with it, or blur a wide shot
 */
export type Shot =
  | { t0: number; t1: number; mode: "crop"; cx: number }
  | { t0: number; t1: number; mode: "pan"; keys: [number, number][] }
  | { t0: number; t1: number; mode: "blur" };
export interface ReframePlan { src: [number, number]; shots: Shot[] }
export interface KitAssets { words: [string, number, number][] | null; reframe: ReframePlan | null; loading: boolean }

const cache = new Map<string, Promise<Omit<KitAssets, "loading">>>();

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export function loadKitAssets(base: string | null | undefined, kind?: string | null): Promise<Omit<KitAssets, "loading">> {
  if (!base) return Promise.resolve({ words: null, reframe: null });
  const key = `${base}|${kind === "song" ? "song" : ""}`;
  let p = cache.get(key);
  if (!p) {
    // a song's caption words (real lyrics when found) beat the Whisper words; other kinds only have the Whisper words
    const words = kind === "song"
      ? getJson<[string, number, number][]>(`${base}.captions.json`).then((l) => l ?? getJson<[string, number, number][]>(`${base}.words.json`))
      : getJson<[string, number, number][]>(`${base}.words.json`);
    p = Promise.all([words, getJson<ReframePlan>(`${base}.reframe.json`)]).then(([w, reframe]) => ({ words: w, reframe }));
    cache.set(key, p);
  }
  return p;
}

/**
 * No clip ever switches to the horizontal frame over a blur: a wide shot keeps a vertical crop. Concert: the middle
 * of the stage (where the artist usually is). Music video and podcast: where the neighbouring shot's face was, else
 * the middle.
 */
export function cropWideShots(plan: ReframePlan, kind?: string | null): ReframePlan {
  const centre = (s: Shot | undefined) => (s && s.mode === "crop" ? s.cx : s && s.mode === "pan" ? s.keys.at(-1)?.[1] : undefined);
  return {
    ...plan,
    shots: plan.shots.map((s, i) => s.mode !== "blur" ? s
      : { t0: s.t0, t1: s.t1, mode: "crop" as const, cx: kind === "concert" ? 0.5 : centre(plan.shots[i - 1]) ?? centre(plan.shots[i + 1]) ?? 0.5 }),
  };
}

export function useKitAssets(base: string | null | undefined, kind?: string | null): KitAssets {
  const [state, setState] = useState<KitAssets>({ words: null, reframe: null, loading: !!base });
  useEffect(() => {
    let live = true;
    loadKitAssets(base, kind).then((a) => live && setState({
      ...a, reframe: a.reframe ? cropWideShots(a.reframe, kind) : a.reframe, loading: false,
    }));
    return () => { live = false; };
  }, [base, kind]);
  return state;
}

/** The shot at source time t (binary search; shots are sorted and contiguous). */
export function shotAt(plan: ReframePlan, t: number): Shot | null {
  const s = plan.shots;
  let lo = 0, hi = s.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < s[mid].t0) hi = mid - 1;
    else if (t >= s[mid].t1) lo = mid + 1;
    else return s[mid];
  }
  return s.length ? s[Math.min(Math.max(lo, 0), s.length - 1)] : null;
}

/** Face centre (0..1 of the source width) for a crop/pan shot at time t. */
export function centreAt(shot: Shot, t: number): number | null {
  if (shot.mode === "crop") return shot.cx;
  if (shot.mode === "pan") {
    const k = shot.keys;
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i][0]) {
        const [a, ca] = k[i - 1], [b, cb] = k[i];
        return b > a ? ca + ((cb - ca) * (t - a)) / (b - a) : cb;
      }
    }
    return k[k.length - 1][1];
  }
  return null;
}
