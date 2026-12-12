import type { Db } from "../db";
import { AppError } from "./errors";
import { getNum, getStr } from "./settings";
import { hasActiveTier } from "./tiers";
import type { Artist, Fan } from "./types";

export async function artistBySlug(db: Db, slug: string): Promise<Artist> {
  const a = await db.one<Artist>("select * from artists where slug=$1", [slug]);
  if (!a) throw new AppError("NOT_FOUND", "Artist not found", 404);
  return a;
}

export async function createFan(
  db: Db,
  f: { phone: string; name: string; city?: string | null; age?: number | null; tiktokHandle?: string | null; isSeed?: boolean },
): Promise<Fan> {
  return (await db.one<Fan>(
    `insert into fans (phone, name, city, age, tiktok_handle, is_seed) values ($1,$2,$3,$4,$5,$6) returning *`,
    [f.phone, f.name, f.city ?? null, f.age ?? null, f.tiktokHandle ?? null, !!f.isSeed],
  ))!;
}

/**
 * One spelling per Romanian number, so "0722 333 444", "+40 722-333-444" and "0040722333444" are the same fan.
 * Separators go; 00 becomes +; a 10-digit number starting with 0, or 40 + 9 digits, gets +40. Anything else is
 * kept as typed (minus separators), so a foreign number still works.
 */
export function normalizePhone(raw: string): string {
  let p = (raw ?? "").trim().replace(/[\s\-.()/]/g, "");
  if (p.startsWith("00")) p = "+" + p.slice(2);
  if (/^0\d{9}$/.test(p)) p = "+40" + p.slice(1);
  else if (/^40\d{9}$/.test(p)) p = "+" + p;
  return p;
}

/** The fan for a typed phone: the normalized spelling first, then the old spaces-only spelling saved before it. */
export async function fanByPhone(db: Db, raw: string): Promise<Fan | null> {
  const legacy = (raw ?? "").replace(/\s+/g, "");
  return db.one<Fan>("select * from fans where phone in ($1, $2) order by (phone = $1) desc limit 1", [normalizePhone(raw), legacy]);
}

/** Stand-in login: the code comes from settings; creates the fan if new. */
export async function loginFan(
  db: Db,
  i: { phone: string; code: string; name?: string; city?: string; age?: number },
): Promise<{ fan: Fan; created: boolean }> {
  const phone = normalizePhone(i.phone);
  if (!phone) throw new AppError("BAD_REQUEST", "phone is required");
  if (String(i.code) !== (await getStr(db, "login_code"))) throw new AppError("INVALID_CODE", "Wrong code", 401);
  const existing = await fanByPhone(db, i.phone);
  if (existing) return { fan: existing, created: false };
  // An age that is not a plausible whole number is left empty rather than failing the insert.
  const age = Number.isInteger(i.age) && i.age! > 0 && i.age! < 120 ? i.age : null;
  // phone is unique: two first logins at once create one fan; the other request gets that fan back.
  const fan = await db.one<Fan>(
    `insert into fans (phone, name, city, age) values ($1,$2,$3,$4) on conflict (phone) do nothing returning *`,
    [phone, i.name?.trim() || "Fan", i.city?.trim() || null, age],
  );
  if (fan) return { fan, created: true };
  return { fan: (await db.one<Fan>("select * from fans where phone=$1", [phone]))!, created: false };
}

export async function requireMember(db: Db, fanId: number, artistId: number) {
  const m = await db.one("select 1 from memberships where fan_id=$1 and artist_id=$2", [fanId, artistId]);
  if (!m) throw new AppError("NOT_MEMBER", "Join the room first", 403);
}

/** Following an artist: free, awards nothing. (Paying for the room is payTier.) */
export async function joinArtist(db: Db, fanId: number, artistId: number) {
  const ins = await db.query(
    "insert into memberships (fan_id, artist_id) values ($1,$2) on conflict do nothing returning fan_id",
    [fanId, artistId],
  );
  return { joined: ins.length > 0, awarded: false, record: null };
}

/**
 * An event code (BP26, GALAXIA26…) is shared by everyone who was at that event; each fan claims it once.
 * Case, spaces and dashes are ignored. A stamp only: no points (what a ticket gives is still undecided by the owner).
 */
export async function claimTicket(db: Db, fanId: number, code: string) {
  return db.tx(async (t) => {
    const ticket = await t.one<{ code: string; artist_id: number; event_name: string }>(
      "select code, artist_id, event_name from tickets where code=$1",
      [(code ?? "").replace(/[\s-]/g, "").toUpperCase()],
    );
    if (!ticket) throw new AppError("TICKET_NOT_FOUND", "Unknown ticket code", 404);
    await requireMember(t, fanId, ticket.artist_id);
    const ins = await t.query(
      "insert into ticket_claims (code, fan_id) values ($1,$2) on conflict do nothing returning code",
      [ticket.code, fanId],
    );
    return { code: ticket.code, event: ticket.event_name, awarded: false, record: null, newlyClaimed: ins.length > 0 };
  });
}

export async function nextParty(db: Db, artistId: number) {
  const win = await getNum(db, "party_window_min");
  return db.one(
    `select p.*, s.title as song_title, s.length_s as song_length_s from listening_parties p join songs s on s.id = p.song_id
      where p.artist_id=$1 and p.starts_at > now() - ($2::text || ' minutes')::interval
      order by p.id desc limit 1`,
    [artistId, String(win)],
  );
}

/** Staff: a NEW party for the artist's song, starting in `inSeconds` (a new row each time; each party records a fan's join once). */
export async function startParty(db: Db, artistId: number, inSeconds = 30) {
  if (!Number.isFinite(inSeconds) || inSeconds < 0) throw new AppError("BAD_REQUEST", "inSeconds must be 0 or more");
  const song = await db.one<{ id: number }>("select id from songs where artist_id=$1 order by id limit 1", [artistId]);
  if (!song) throw new AppError("NOT_FOUND", "This artist has no song", 404);
  return db.one(
    `insert into listening_parties (artist_id, song_id, starts_at)
     values ($1,$2, now() + ($3::text || ' seconds')::interval) returning *`,
    [artistId, song.id, String(Math.round(inSeconds))],
  );
}

/** Recorded once per party per fan; awards no points. */
export async function joinParty(db: Db, fanId: number, artistId: number) {
  await requireMember(db, fanId, artistId);
  const party = await nextParty(db, artistId);
  if (!party) throw new AppError("NO_PARTY", "No listening party right now", 404);
  const r = await db.query(
    "insert into party_joins (party_id, fan_id) values ($1,$2) on conflict do nothing returning fan_id",
    [party.id, fanId],
  );
  return { partyId: party.id as number, awarded: false, joined: r.length > 0 };
}

// ---- messages ------------------------------------------------------------------------------

export async function postFanMessage(db: Db, fanId: number, artistId: number, body: string) {
  await requireMember(db, fanId, artistId);
  if (!(await hasActiveTier(db, fanId, artistId))) throw new AppError("TIER_ONLY", "Chat is for members", 403);
  if (!body?.trim()) throw new AppError("BAD_REQUEST", "body is required");
  return db.one(
    "insert into messages (artist_id, fan_id, author_type, body, tier_only) values ($1,$2,'fan',$3,false) returning *",
    [artistId, fanId, body.trim()],
  );
}

export const MESSAGE_KINDS = ["text", "voice", "video", "photo"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** An artist post: text, or a voice note / video / photo with an optional file and a length in seconds (voice and video need one). */
export async function postArtistMessage(
  db: Db, artistId: number, body: string, tierOnly: boolean,
  media: { kind?: string; mediaUrl?: string | null; durationS?: number | null } = {},
) {
  if (!body?.trim()) throw new AppError("BAD_REQUEST", "body is required");
  const kind = (media.kind ?? "text") as MessageKind;
  if (!MESSAGE_KINDS.includes(kind)) throw new AppError("BAD_REQUEST", "kind must be text, voice, video or photo");
  let duration: number | null = null;
  if (kind === "voice" || kind === "video") {
    duration = Number(media.durationS);
    if (!Number.isInteger(duration) || duration < 1 || duration > 3600) {
      throw new AppError("BAD_REQUEST", "durationS must be a whole number of seconds (1-3600)");
    }
  }
  const url = kind === "text" ? null : media.mediaUrl?.trim() || null;
  return db.one(
    `insert into messages (artist_id, fan_id, author_type, body, tier_only, kind, media_url, duration_s)
     values ($1,null,'artist',$2,$3,$4,$5,$6) returning *`,
    [artistId, body.trim(), tierOnly, kind, url, duration],
  );
}

/** Newest first from the DB, returned oldest first. `after` = only ids greater than it. */
export async function listMessages(db: Db, fanId: number, artistId: number, after?: number) {
  await requireMember(db, fanId, artistId);
  const limit = await getNum(db, "messages_page_size");
  const tier = await hasActiveTier(db, fanId, artistId);
  const rows = await db.query<{
    id: number; author_type: string; body: string; tier_only: boolean; created_at: Date; fan_name: string | null; artist_name: string;
    kind: MessageKind; media_url: string | null; duration_s: number | null;
  }>(
    `select * from (
       select m.*, f.name as fan_name, a.name as artist_name from messages m left join fans f on f.id = m.fan_id join artists a on a.id = m.artist_id
        where m.artist_id=$1 and ($2::int is null or m.id > $2) and ($4::boolean or m.author_type = 'artist')
        order by m.id desc limit $3
     ) x order by id`,
    [artistId, after ?? null, limit, tier],
  );
  return rows.map((m) => {
    const locked = m.tier_only && !tier;
    return {
      id: m.id,
      authorType: m.author_type,
      author: m.author_type === "artist" ? m.artist_name : m.fan_name,
      body: locked ? null : m.body,
      locked,
      tierOnly: m.tier_only,
      kind: m.kind,
      mediaUrl: locked ? null : m.media_url,
      durationS: m.duration_s,
      createdAt: m.created_at,
    };
  });
}

// ---- drops ---------------------------------------------------------------------------------

export async function notifyMe(db: Db, fanId: number, dropId: number) {
  const drop = await db.one("select id from drops where id=$1", [dropId]);
  if (!drop) throw new AppError("NOT_FOUND", "Drop not found", 404);
  const r = await db.query(
    "insert into notify_requests (drop_id, fan_id) values ($1,$2) on conflict do nothing returning fan_id",
    [dropId, fanId],
  );
  return { dropId, subscribed: true, new: r.length > 0 };
}

/** Switches the request off again. Idempotent; alerts already delivered stay. */
export async function unnotifyMe(db: Db, fanId: number, dropId: number) {
  const drop = await db.one("select id from drops where id=$1", [dropId]);
  if (!drop) throw new AppError("NOT_FOUND", "Drop not found", 404);
  const r = await db.query("delete from notify_requests where drop_id=$1 and fan_id=$2 returning fan_id", [dropId, fanId]);
  return { dropId, subscribed: false, removed: r.length > 0 };
}

/** In-app alert for every fan who asked, tier holders first. Safe to repeat. */
export async function sendDropAlerts(db: Db, dropId: number) {
  return db.tx(async (t) => {
    const drop = await t.one<{ id: number; artist_id: number; title: string }>("select * from drops where id=$1", [dropId]);
    if (!drop) throw new AppError("NOT_FOUND", "Drop not found", 404);
    const fans = await t.query<{ fan_id: number }>(
      `select n.fan_id from notify_requests n
        where n.drop_id=$1
        order by exists (select 1 from tiers_held h where h.fan_id=n.fan_id and h.artist_id=$2
                          and h.starts_at <= now() and h.ends_at > now()) desc, n.fan_id`,
      [dropId, drop.artist_id],
    );
    let sent = 0;
    for (const f of fans) {
      const r = await t.query(
        `insert into alerts (fan_id, drop_id, body) values ($1,$2,$3) on conflict (drop_id, fan_id) do nothing returning id`,
        [f.fan_id, dropId, `Acum live: ${drop.title}`],
      );
      sent += r.length;
    }
    return { dropId, requested: fans.length, sent };
  });
}
