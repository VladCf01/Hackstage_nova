/**
 * Longest clip per kind of material. Podcast moments (a story, an emotional or inspiring point) need room to land, so
 * they go to 90 s; songs and concerts keep the clip_max_s setting (60 s). Shared by the cutter, the server check and
 * the AI moment picker so the three never disagree.
 */
export const PODCAST_MAX_S = 90;

export function maxClipS(kind: string | null | undefined, settingMax = 60): number {
  return kind === "podcast" ? Math.max(settingMax, PODCAST_MAX_S) : settingMax;
}
