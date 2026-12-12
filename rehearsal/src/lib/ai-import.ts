import type { Db } from "../db";
import { AppError } from "./errors";
import { KIT_KINDS } from "./material";

/**
 * Import the output of the AI clipper (ai-clipper/, see its README) as one kit with its moments.
 * Accepts the rendered manifest.json ({ source, clips[] }) or a moments-<slug>.json ({ source, moments[] }):
 * the moments carry the same fields. The kit points at the SOURCE video (fans cut from it by start/end),
 * starts as 'pending' so the team approves it, and every moment keeps the AI's score and reason.
 * Same mapping as ai-clipper/pipeline/to_app_sql.py.
 */

export interface AiMoment { id?: string; label?: unknown; start?: unknown; end?: unknown; kind?: unknown; why?: unknown; score?: unknown; lyric?: unknown }
export interface AiManifest { source?: { title?: unknown; type?: unknown; duration_s?: unknown }; clips?: AiMoment[]; moments?: AiMoment[] }

export interface AiImportInput {
  artistId: number;
  manifest: unknown;
  videoUrl: string;
  songId?: number | null; // default: the artist's first song
  orientation?: string;
  hashtag?: string | null;
  posterUrl?: string | null;
}

const KIND: Record<string, (typeof KIT_KINDS)[number]> = { podcast: "bts", interview: "bts", music_video: "song", concert: "concert", studio: "studio" };
const MAX_MOMENTS = 50;

export function parseManifest(raw: unknown) {
  const m = (typeof raw === "string" ? safeJson(raw) : raw) as AiManifest | null;
  if (!m || typeof m !== "object") throw new AppError("BAD_MANIFEST", "Not an AI clipper manifest (expected JSON with source and clips)");
  const list = Array.isArray(m.clips) ? m.clips : Array.isArray(m.moments) ? m.moments : null;
  if (!list) throw new AppError("BAD_MANIFEST", "The manifest has no clips or moments");
  if (list.length === 0) throw new AppError("BAD_MANIFEST", "The manifest has no moments");
  if (list.length > MAX_MOMENTS) throw new AppError("BAD_MANIFEST", `At most ${MAX_MOMENTS} moments per import`);
  const src = m.source ?? {};
  const durationRaw = Number(src.duration_s);
  const durationS = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null;
  const moments = list.map((c, i) => {
    const start = Number(c.start), end = Number(c.end);
    const label = typeof c.label === "string" ? c.label.trim() : "";
    const where = `moment ${i + 1}${c.id ? ` (${c.id})` : ""}`;
    if (!label) throw new AppError("BAD_MANIFEST", `${where} has no label`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw new AppError("BAD_MANIFEST", `${where} needs 0 <= start < end`);
    if (durationS != null && end > durationS + 1) throw new AppError("BAD_MANIFEST", `${where} ends after the source video`);
    const score = Number(c.score);
    return {
      start, end, label,
      lyric: typeof c.lyric === "string" && c.lyric.trim() ? c.lyric.trim() : null,
      score: Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : null,
      why: typeof c.why === "string" && c.why.trim() ? c.why.trim() : null,
    };
  });
  moments.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.start - b.start); // best first, like to_app_sql.py
  const title = typeof src.title === "string" && src.title.trim() ? src.title.trim() : "Material nou (AI)";
  const kind = KIND[String(src.type ?? "")] ?? "bts";
  return { title, kind, durationS, moments };
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s); } catch { throw new AppError("BAD_MANIFEST", "The file is not valid JSON"); }
}

export async function importAiManifest(db: Db, i: AiImportInput) {
  const p = parseManifest(i.manifest);
  if (!i.videoUrl?.trim()) throw new AppError("BAD_REQUEST", "videoUrl is required (the source video the AI cut from)");
  const orientation = i.orientation ?? "landscape";
  if (orientation !== "landscape" && orientation !== "portrait") throw new AppError("BAD_REQUEST", "orientation must be landscape or portrait");
  const songId = i.songId ?? (await db.one<{ id: number }>("select id from songs where artist_id=$1 order by id limit 1", [i.artistId]))?.id;
  if (!songId) throw new AppError("BAD_REQUEST", "The artist has no song");
  const hashtag = i.hashtag?.trim() ? `#${i.hashtag.trim().replace(/^#+/, "")}` : null;
  return db.tx(async (t) => {
    // The same manifest twice (a double click on stage) would give two identical kits: refuse, name the one that exists.
    const dup = await t.one<{ id: number; status: string }>(
      "select id, status from kits where artist_id=$1 and source='ai' and title=$2 and video_url=$3 and status<>'rejected' order by id limit 1",
      [i.artistId, p.title, i.videoUrl.trim()],
    );
    if (dup) throw new AppError("ALREADY_IMPORTED", `Already imported as kit #${dup.id} (${dup.status}). To import it again, use another video path.`, 409);
    const kit = await t.one<{ id: number }>(
      `insert into kits (artist_id, song_id, title, hook_label, video_url, status, kind, duration_s, orientation, hashtag, poster_url, source)
       values ($1,$2,$3,$4,$5,'pending',$6,$7,$8,$9,$10,'ai') returning *`,
      [i.artistId, songId, p.title, p.moments[0].label, i.videoUrl.trim(), p.kind, p.durationS, orientation, hashtag, i.posterUrl?.trim() || null],
    );
    for (const [sort, m] of p.moments.entries()) {
      await t.query(
        "insert into kit_moments (kit_id,start_s,end_s,label,lyric,sort,ai_score,ai_why) values ($1,$2,$3,$4,$5,$6,$7,$8)",
        [kit!.id, m.start, m.end, m.label, m.lyric, sort, m.score, m.why],
      );
    }
    return { kit: kit!, moments: p.moments.length };
  });
}
