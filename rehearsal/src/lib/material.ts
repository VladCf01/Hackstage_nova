import { randomInt } from "node:crypto";
import type { Db } from "../db";
import { AppError } from "./errors";
import { fastForward } from "./points";
import { getNum, getStr } from "./settings";
import { applyViewReading } from "./views";

export type Platform = "tiktok" | "instagram" | "youtube";
export const PLATFORMS: Platform[] = ["tiktok", "instagram", "youtube"];
export const KIT_KINDS = ["concert", "studio", "bts", "song"] as const;

/* ------------------------------------------------------------------ material (kits) and moments */

export interface Moment {
  id: number; kit_id: number; start_s: number; end_s: number; label: string; lyric: string | null; sort: number;
  ai_score: number | null; ai_why: string | null; // set only on moments imported from the AI clipper
}

const asMoment = (m: Moment): Moment => ({ ...m, start_s: Number(m.start_s), end_s: Number(m.end_s), ai_score: m.ai_score == null ? null : Number(m.ai_score) });

/** Kits with their moments (ordered by sort, then start). Fans: approved only. Staff: every status. */
export async function listKits(db: Db, artistId: number, opts: { all?: boolean } = {}) {
  const kits = await db.query<{ id: number }>(
    `select * from kits where artist_id=$1 ${opts.all ? "" : "and status='approved'"} order by id`,
    [artistId],
  );
  const moments = await db.query<Moment>(
    `select m.* from kit_moments m join kits k on k.id=m.kit_id where k.artist_id=$1 order by m.sort, m.start_s, m.id`,
    [artistId],
  );
  return kits.map((k) => ({ ...k, moments: moments.filter((m) => m.kit_id === k.id).map(asMoment) }));
}

export interface NewKitInput {
  artistId: number;
  title: string;
  kind: string;
  videoUrl: string;
  durationS?: number | null;
  orientation?: string;
  soundUrl?: string | null;
  hashtag?: string | null;
  posterUrl?: string | null;
  songId?: number | null; // default: the artist's song
}

export async function createKit(db: Db, i: NewKitInput) {
  if (!i.title?.trim()) throw new AppError("BAD_REQUEST", "title is required");
  if (!i.videoUrl?.trim()) throw new AppError("BAD_REQUEST", "videoUrl is required");
  if (!(KIT_KINDS as readonly string[]).includes(i.kind)) throw new AppError("BAD_REQUEST", `kind must be one of ${KIT_KINDS.join(", ")}`);
  const orientation = i.orientation ?? "landscape";
  if (orientation !== "landscape" && orientation !== "portrait") throw new AppError("BAD_REQUEST", "orientation must be landscape or portrait");
  if (i.durationS != null && !(Number.isInteger(i.durationS) && i.durationS > 0)) throw new AppError("BAD_REQUEST", "durationS must be a positive integer");
  const songId = i.songId ?? (await db.one<{ id: number }>("select id from songs where artist_id=$1 order by id limit 1", [i.artistId]))?.id;
  if (!songId) throw new AppError("BAD_REQUEST", "The artist has no song");
  const hashtag = i.hashtag?.trim() ? `#${i.hashtag.trim().replace(/^#+/, "")}` : null;
  return db.one(
    `insert into kits (artist_id, song_id, title, hook_label, video_url, status, kind, duration_s, orientation, sound_url, hashtag, poster_url)
     values ($1,$2,$3,$4,$5,'approved',$6,$7,$8,$9,$10,$11) returning *`,
    [i.artistId, songId, i.title.trim(), i.title.trim(), i.videoUrl.trim(), i.kind, i.durationS ?? null, orientation,
      i.soundUrl?.trim() || null, hashtag, i.posterUrl?.trim() || null],
  );
}

export async function addMoment(db: Db, kitId: number, m: { startS: number; endS: number; label: string; lyric?: string | null; sort?: number }) {
  const kit = await db.one<{ duration_s: number | null }>("select duration_s from kits where id=$1", [kitId]);
  if (!kit) throw new AppError("NOT_FOUND", "Kit not found", 404);
  if (!m.label?.trim()) throw new AppError("BAD_REQUEST", "label is required");
  if (!Number.isFinite(m.startS) || !Number.isFinite(m.endS) || m.startS < 0 || m.endS <= m.startS) {
    throw new AppError("BAD_RANGE", "Moment needs 0 <= start < end");
  }
  if (kit.duration_s != null && m.endS > kit.duration_s) throw new AppError("BAD_RANGE", "Moment ends after the material does");
  const sort = m.sort ?? ((await db.one<{ n: number }>("select coalesce(max(sort),0)::int + 1 as n from kit_moments where kit_id=$1", [kitId]))!.n);
  const row = await db.one<Moment>(
    "insert into kit_moments (kit_id,start_s,end_s,label,lyric,sort) values ($1,$2,$3,$4,$5,$6) returning *",
    [kitId, m.startS, m.endS, m.label.trim(), m.lyric?.trim() || null, sort],
  );
  return asMoment(row!);
}

export async function deleteMoment(db: Db, momentId: number) {
  return db.tx(async (t) => {
    await t.query("update clips set moment_id=null where moment_id=$1", [momentId]);
    const r = await t.one("delete from kit_moments where id=$1 returning id", [momentId]);
    if (!r) throw new AppError("NOT_FOUND", "Moment not found", 404);
    return { deleted: momentId };
  });
}

/* ------------------------------------------------------------------ caption codes */

// no 0/O/1/I: a fan types or reads it off a phone
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => "SU" + Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

/** A fresh personal code for one fan and kit. Earlier unused codes stay valid. */
export async function issueCaptionCode(db: Db, fanId: number, kitId: number) {
  const kit = await db.one<{ id: number; artist_id: number; status: string; hashtag: string | null; caption_options: string[] }>(
    "select * from kits where id=$1", [kitId],
  );
  if (!kit) throw new AppError("NOT_FOUND", "Kit not found", 404);
  if (kit.status !== "approved") throw new AppError("KIT_NOT_APPROVED", "This kit is not available", 409);
  const member = await db.one("select 1 from memberships where fan_id=$1 and artist_id=$2", [fanId, kit.artist_id]);
  if (!member) throw new AppError("NOT_MEMBER", "Join the room first", 403);
  const pool = await db.one("select 1 from pools where artist_id=$1 and status='open' limit 1", [kit.artist_id]);
  if (!pool) throw new AppError("POOL_CLOSED", "The points pool is closed, no new clips can be submitted", 409);
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = newCode();
    const row = await db.one(
      "insert into caption_codes (code, fan_id, kit_id) values ($1,$2,$3) on conflict do nothing returning code", [code, fanId, kitId],
    );
    if (row) return { code, hashtag: kit.hashtag, captionSuggestions: kit.caption_options ?? [] };
  }
  throw new AppError("INTERNAL", "Could not issue a code", 500);
}

/* ------------------------------------------------------------------ fan accounts (mocked connect) */

export interface FanAccount { platform: Platform; handle: string; connected_at: string; mocked: boolean }

export function normaliseHandle(raw: unknown): string {
  const h = String(raw ?? "").trim().replace(/^@+/, "").toLowerCase();
  if (!/^[a-z0-9._]{2,30}$/.test(h)) throw new AppError("BAD_HANDLE", "Handle: 2-30 characters, a-z, 0-9, . and _");
  return h;
}

export function listAccounts(db: Db, fanId: number) {
  return db.query<FanAccount>(
    "select platform, handle, connected_at, mocked from fan_accounts where fan_id=$1 order by id", [fanId],
  );
}

export async function connectAccount(db: Db, fanId: number, platform: string, handle: unknown) {
  if (!(PLATFORMS as string[]).includes(platform)) throw new AppError("BAD_REQUEST", `platform must be one of ${PLATFORMS.join(", ")}`);
  const h = normaliseHandle(handle);
  return db.one<FanAccount>(
    `insert into fan_accounts (fan_id, platform, handle) values ($1,$2,$3)
     on conflict (fan_id, platform) do update set handle=excluded.handle, connected_at=now()
     returning platform, handle, connected_at, mocked`,
    [fanId, platform, h],
  );
}

export async function disconnectAccount(db: Db, fanId: number, platform: string) {
  await db.query("delete from fan_accounts where fan_id=$1 and platform=$2", [fanId, platform]);
  return { platform, accounts: await listAccounts(db, fanId) };
}

/* ------------------------------------------------------------------ post links */

export function detectPlatform(url: string): Platform {
  let u: URL;
  try { u = new URL(url); } catch { throw new AppError("BAD_URL", "That is not a link", 400); }
  const host = u.hostname.toLowerCase().replace(/^(www|m|vm|vt)\./, "");
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
  if (host === "youtu.be") return "youtube";
  if ((host === "youtube.com" || host.endsWith(".youtube.com")) && u.pathname.startsWith("/shorts/")) return "youtube";
  throw new AppError("BAD_URL", "Use a TikTok, Instagram or YouTube Shorts link", 400);
}

/** The @handle of a tiktok.com/@handle/video/... link; null for short links and other shapes. */
export function tiktokHandle(url: string): string | null {
  const m = /tiktok\.com\/@([^/?#]+)\/video\//i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

/* ------------------------------------------------------------------ caption check */

/**
 * Looks for the clip's code in the post's caption. Never throws. demo: found (mocked). oembed: TikTok and YouTube
 * public oEmbed with a 4 s timeout; Instagram and any failure leave it pending.
 */
export async function checkCaption(db: Db, clipId: number) {
  try {
    const clip = await db.one<{ id: number; caption_code: string | null; post_url: string; platform: string }>(
      "select id, caption_code, post_url, platform from clips where id=$1", [clipId],
    );
    if (!clip || !clip.caption_code) return;
    const mode = await getStr(db, "caption_check");
    if (mode === "demo") {
      await db.query("update clips set code_status='found', code_checked_mocked=true where id=$1", [clipId]);
      return;
    }
    if (mode !== "oembed" || clip.platform === "instagram") return;
    const endpoint = clip.platform === "tiktok"
      ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(clip.post_url)}`
      : `https://www.youtube.com/oembed?url=${encodeURIComponent(clip.post_url)}&format=json`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return;
    const j = (await res.json()) as { title?: string };
    const found = (j.title ?? "").toUpperCase().includes(clip.caption_code.toUpperCase());
    await db.query("update clips set code_status=$2, code_checked_mocked=false where id=$1", [clipId, found ? "found" : "missing"]);
  } catch {
    // a failed check stays pending: staff can decide by hand
  }
}

export async function setCodeStatus(db: Db, clipId: number, status: string) {
  if (status !== "found" && status !== "missing") throw new AppError("BAD_REQUEST", "status must be found or missing");
  const c = await db.one("update clips set code_status=$2, code_checked_mocked=false where id=$1 returning *", [clipId, status]);
  if (!c) throw new AppError("NOT_FOUND", "Clip not found", 404);
  return c;
}

/* ------------------------------------------------------------------ view simulation (demo) */

/** Eventual total views of a clip, deterministic from its id: ~10% stay under 1,000, most 2k-60k, ~5% pass 100k. */
export function potentialViews(clipId: number): number {
  let h = Math.imul(clipId ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  const u = (h >>> 0) / 4294967296;
  const b = Math.floor(u * 20);
  const f = ((h >>> 8) & 0xffff) / 65536;
  if (b < 2) return Math.round(200 + f * 700);
  if (b === 19) return Math.round(110000 + f * 150000);
  return Math.round(2000 + f * f * 58000);
}

/** Demo: staff pick how far a clip goes (e.g. the presenter's clip goes viral). null goes back to the derived value. */
export async function setSimPotential(db: Db, clipId: number, views: unknown) {
  const v = views === null || views === undefined || views === "" ? null : Number(views);
  if (v !== null && !(Number.isInteger(v) && v >= 0 && v <= 100_000_000)) throw new AppError("BAD_REQUEST", "views must be a whole number or null");
  const c = await db.one("update clips set sim_potential=$2 where id=$1 returning id, sim_potential", [clipId, v]);
  if (!c) throw new AppError("NOT_FOUND", "Clip not found", 404);
  return c;
}

export const viewsAt =(potential: number, days: number) => Math.round(potential * (1 - Math.exp(-days / 2.5)));
const SATURATED_DAYS = 30; // by then the curve is flat: a clip this old is not read again

export async function simulateViews(db: Db, days: number) {
  if (!(Number.isFinite(days) && days > 0 && days <= 365)) throw new AppError("BAD_REQUEST", "days must be between 0 and 365");
  const oldDay = await getNum(db, "sim_day");
  const newDay = oldDay + days;
  const clips = await db.query<{ id: number; sim_days: string; sim_potential: number | null; latest: number }>(
    `select c.id, c.sim_days, c.sim_potential,
            coalesce((select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1),0)::int as latest
       from clips c where c.status='approved' order by c.id`,
  );
  const out: { clipId: number; views: number; newPoints: number }[] = [];
  for (const c of clips) {
    const was = Number(c.sim_days);
    if (was >= SATURATED_DAYS) continue;
    const t = was + days;
    await db.query("update clips set sim_days=$2 where id=$1", [c.id, t]);
    const views = viewsAt(c.sim_potential ?? potentialViews(c.id), t);
    if (views <= c.latest) continue;
    const r = await applyViewReading(db, c.id, views, "simulated");
    out.push({ clipId: c.id, views, newPoints: r.newBase + (r.bonus?.delta ?? 0) });
  }
  await db.query("update settings set value=$1 where key='sim_day'", [String(newDay)]);
  const stages = (await getStr(db, "view_release_stages")).split(",").map(Number).filter((s) => s <= newDay).sort((a, b) => a - b);
  const confirmedStages: { stage: number; confirmed: number }[] = [];
  for (const stage of stages) confirmedStages.push({ stage, confirmed: await fastForward(db, stage) });
  return { simDay: newDay, clips: out, confirmedStages: confirmedStages.filter((s) => s.confirmed > 0) };
}
