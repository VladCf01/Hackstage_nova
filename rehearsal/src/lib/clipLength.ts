/**
 * Longest clip per kind of material, shared by the cutter, the server check and the AI moment picker so the three
 * never disagree. A podcast story or confession needs room to land (90 s); a concert intro that builds into a full
 * chorus too (90 s); a music-video intro plus a whole chorus fits in 75 s. Never below the clip_max_s setting.
 */
export const KIND_MAX_S: Record<string, number> = { podcast: 90, concert: 90, song: 75 };

export function maxClipS(kind: string | null | undefined, settingMax = 60): number {
  return Math.max(settingMax, KIND_MAX_S[kind ?? ""] ?? settingMax);
}

/** Audio fades at the clip's edges (seconds), so a clip never starts or stops with a click. */
export const FADE_IN_S = 0.12;
export const FADE_OUT_S = 0.6;
