import type { Db } from "../db";
import { AppError } from "./errors";
import { activeMultiplier } from "./boosts";
import { checkCaption, detectPlatform, tiktokHandle } from "./material";
import { getNum } from "./settings";
import { maxClipS } from "./clipLength";

export interface SubmitClipInput {
  fanId: number;
  kitId: number;
  caption?: string | null;
  lyricLine?: string | null;
  platform?: string; // ignored: the platform comes from the link
  postUrl: string;
  code: string; // the personal caption code issued for this fan and kit
  startS: number;
  endS: number;
  momentId?: number | null;
  overlayText?: string | null;
  lyricsOn?: boolean;
  /** styled-captions id, e.g. "01-karaoke" (validated by shape; unknown ids are dropped) */
  captionStyle?: string | null;
  disclosed?: boolean;
  poolId?: number; // default: the artist's first open pool
}

export async function submitClip(db: Db, i: SubmitClipInput) {
  const clip = await db.tx(async (t) => {
    if (!i.postUrl || !i.postUrl.trim()) throw new AppError("BAD_REQUEST", "postUrl is required");
    const postUrl = i.postUrl.trim();
    const platform = detectPlatform(postUrl);
    const kit = await t.one<{ id: number; artist_id: number; status: string; duration_s: number | null; kind: string }>("select * from kits where id=$1", [i.kitId]);
    if (!kit) throw new AppError("NOT_FOUND", "Kit not found", 404);
    if (kit.status !== "approved") throw new AppError("KIT_NOT_APPROVED", "This kit is not available", 409);
    const member = await t.one("select 1 from memberships where fan_id=$1 and artist_id=$2", [i.fanId, kit.artist_id]);
    if (!member) throw new AppError("NOT_MEMBER", "Join the room first", 403);

    const pool = i.poolId
      ? await t.one<{ id: number; status: string; artist_id: number }>("select * from pools where id=$1", [i.poolId])
      : await t.one<{ id: number; status: string; artist_id: number }>(
          "select * from pools where artist_id=$1 and status='open' order by id limit 1",
          [kit.artist_id],
        );
    if (!pool || pool.artist_id !== kit.artist_id || pool.status !== "open") {
      throw new AppError("POOL_CLOSED", "The points pool is closed, no new clips can be submitted", 409);
    }

    const code = String(i.code ?? "").trim().toUpperCase();
    const cc = code
      ? await t.one<{ fan_id: number; kit_id: number; clip_id: number | null }>("select * from caption_codes where code=$1 for update", [code])
      : null;
    if (!cc || cc.fan_id !== i.fanId || cc.kit_id !== kit.id || cc.clip_id !== null) {
      throw new AppError("CODE_INVALID", "This caption code is not valid for you and this kit, or was already used", 409);
    }
    const account = await t.one<{ handle: string }>("select handle from fan_accounts where fan_id=$1 and platform=$2", [i.fanId, platform]);
    if (!account) throw new AppError("ACCOUNT_NOT_CONNECTED", `Connect your ${platform} account first`, 409);
    const postHandle = platform === "tiktok" ? tiktokHandle(postUrl) : null;
    if (postHandle && postHandle !== account.handle) {
      throw new AppError("ACCOUNT_MISMATCH", "This post is not on the account you connected", 409);
    }

    const startS = Number(i.startS), endS = Number(i.endS);
    const minS = await getNum(t, "clip_min_s"), maxS = maxClipS(kit.kind, await getNum(t, "clip_max_s"));
    if (!Number.isFinite(startS) || !Number.isFinite(endS) || startS < 0 || endS <= startS
      || (kit.duration_s != null && endS > kit.duration_s) || endS - startS < minS || endS - startS > maxS) {
      throw new AppError("BAD_RANGE", `Pick a range of ${minS} to ${maxS} seconds inside the material`, 400);
    }
    let momentId: number | null = null;
    if (i.momentId != null) {
      const m = await t.one("select 1 from kit_moments where id=$1 and kit_id=$2", [i.momentId, kit.id]);
      if (!m) throw new AppError("BAD_REQUEST", "Unknown moment for this kit");
      momentId = Number(i.momentId);
    }

    const dup = await t.one("select 1 from clips where post_url=$1", [postUrl]);
    if (dup) throw new AppError("DUPLICATE_POST", "This post link was already submitted", 409);

    // post_url is unique: two identical submissions at once give one clip and one DUPLICATE_POST, not a 500.
    const clip = await t.one(
      `insert into clips (kit_id, fan_id, artist_id, pool_id, caption, lyric_line, platform, post_url, disclosed, status,
                          start_s, end_s, moment_id, overlay_text, lyrics_on, caption_code, account_handle, caption_style, views_multiplier)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'submitted',$10,$11,$12,$13,$14,$15,$16,$17,$18) on conflict (post_url) do nothing returning *`,
      [i.kitId, i.fanId, kit.artist_id, pool.id, i.caption ?? null, i.lyricLine ?? null, platform, postUrl, !!i.disclosed,
        startS, endS, momentId, i.overlayText?.trim() || null, !!i.lyricsOn, code, account.handle,
        typeof i.captionStyle === "string" && /^\d\d-[a-z-]{2,30}$/.test(i.captionStyle) ? i.captionStyle : null,
        await activeMultiplier(t, kit.artist_id)], // the artist's points bonus right now stays with this clip
    ) as { id: number } | null;
    if (!clip) throw new AppError("DUPLICATE_POST", "This post link was already submitted", 409);
    await t.query("update caption_codes set clip_id=$2 where code=$1", [code, clip.id]);
    return clip;
  });
  // outside the transaction: a slow or failing check never blocks or undoes the submission
  await checkCaption(db, clip.id);
  return db.one("select * from clips where id=$1", [clip.id]);
}

export async function approveClip(db: Db, clipId: number) {
  return db.tx(async (t) => {
    const clip = await t.one<{ id: number; kit_id: number; fan_id: number; artist_id: number; pool_id: number | null; status: string; code_status: string }>(
      "select * from clips where id=$1 for update",
      [clipId],
    );
    if (!clip) throw new AppError("NOT_FOUND", "Clip not found", 404);
    if (clip.status !== "submitted") throw new AppError("BAD_STATE", `Clip is already ${clip.status}`, 409);
    if (clip.code_status !== "found") throw new AppError("CODE_NOT_FOUND", "The caption code was not found on the post yet", 409);
    const max = await getNum(t, "max_clips_per_kit");
    const c = await t.one<{ n: number }>(
      "select count(*)::int as n from clips where fan_id=$1 and kit_id=$2 and status='approved'",
      [clip.fan_id, clip.kit_id],
    );
    if (c!.n >= max) throw new AppError("MAX_CLIPS_PER_KIT", `This fan already has ${max} approved clips for this kit`, 409);

    const updated = await t.one("update clips set status='approved', reviewed_at=now() where id=$1 returning *", [clipId]);
    // Approving awards nothing: points come from the view threshold (applyViewReading).
    return { clip: updated, record: null };
  });
}

export async function rejectClip(db: Db, clipId: number) {
  const clip = await db.one<{ status: string }>("select status from clips where id=$1", [clipId]);
  if (!clip) throw new AppError("NOT_FOUND", "Clip not found", 404);
  if (clip.status !== "submitted") throw new AppError("BAD_STATE", `Clip is already ${clip.status}`, 409);
  // The status check is repeated in the update itself: an approval that lands in between wins, the reject fails.
  const rejected = await db.one("update clips set status='rejected', reviewed_at=now() where id=$1 and status='submitted' returning *", [clipId]);
  if (!rejected) throw new AppError("BAD_STATE", "Clip is no longer waiting for review", 409);
  return rejected;
}

export async function approveKit(db: Db, kitId: number) {
  const kit = await db.one("update kits set status='approved' where id=$1 returning *", [kitId]);
  if (!kit) throw new AppError("NOT_FOUND", "Kit not found", 404);
  return kit;
}
