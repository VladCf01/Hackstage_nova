import fs from "node:fs";
import path from "node:path";

/**
 * Is this upload really a song? The upload form starts on "Podcast", so a music video sent without changing the kind
 * would be cut with podcast rules (and keep the blur on wide shots). Sung lyrics repeat a lot; speech almost never:
 * the share of 4-word phrases heard at least twice is ~0.55-0.65 in our songs and under ~0.02 in talk (a song sung inside an interview: ~0.16). Short and loud helps.
 */
export function looksLikeSong(assets: string, durationS: number, title: string): boolean {
  if (/videoclip|official (music )?video|lyric video|\bmv\b|\(audio\)/i.test(title)) return true;
  if (durationS > 600) return false; // a 10+ minute upload is not one song
  const read = <T,>(ext: string): T | null => {
    const f = path.join(process.cwd(), "public", `${assets}${ext}`);
    return fs.existsSync(/*turbopackIgnore: true*/ f) ? (JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ f, "utf8")) as T) : null;
  };
  const words = read<[string, number, number][]>(".words.json") ?? [];
  const toks = words.map((w) => w[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  const seen = new Map<string, number>();
  for (let i = 0; i + 4 <= toks.length; i++) { const k = toks.slice(i, i + 4).join(" "); seen.set(k, (seen.get(k) ?? 0) + 1); }
  const shingles = Math.max(1, toks.length - 3);
  let repeated = 0;
  for (const n of seen.values()) if (n >= 2) repeated += n;
  const repeatShare = repeated / shingles;
  const energy = read<{ lufs: Record<string, number> }>(".energy.json");
  const vals = energy ? Object.values(energy.lufs).filter((x) => x > -70) : [];
  const loud = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : -30;
  return repeatShare >= 0.25 || (repeatShare >= 0.15 && loud >= -14);
}
