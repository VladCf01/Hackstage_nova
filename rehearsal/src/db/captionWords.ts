import type { Db } from "./index";
import levitateVideoclip from "./words/levitate-videoclip.json";

/**
 * Word timings for styled captions, keyed by the kit's source file: [[word, start_s, end_s], ...] on the source
 * timeline. Produced by ai-clipper (Whisper word timestamps, lyric fixes applied). Kits without timings fall back
 * to the moment's lyric line, spread evenly over the clip (see components/fan/captions.ts).
 */
export const CAPTION_WORDS: Record<string, [string, number, number][]> = {
  "/material/levitate-videoclip.mp4": levitateVideoclip as [string, number, number][],
};

/** Fills caption_words for known sources where it is still empty. Idempotent. */
export async function backfillCaptionWords(db: Db) {
  for (const [url, words] of Object.entries(CAPTION_WORDS)) {
    await db.query("update kits set caption_words=$1::jsonb where video_url=$2 and caption_words='[]'::jsonb", [JSON.stringify(words), url]);
  }
}
