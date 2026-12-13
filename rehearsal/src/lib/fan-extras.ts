import type { Db } from "../db";
import { AppError } from "./errors";
import { fanByPhone, nextParty, normalizePhone, requireMember } from "./fans";
import { getNum, getStr } from "./settings";
import { boostOf } from "./boosts";

/** Public facts for the fan app: how many fans are in, the earning rules, the party headcount. */
export async function roomInfo(db: Db, artistId: number) {
  const fans = await db.one<{ n: number }>("select count(*)::int as n from memberships where artist_id=$1", [artistId]);
  const rules = await db.query<{ action: string; points: number }>("select action, points from earning_rules order by points desc");
  const bands = await db.query<{ from_views: number; to_views: number | null; points_per_1000: number }>(
    "select from_views, to_views, points_per_1000 from view_bands order by from_views",
  );
  const clipMinViews = await getNum(db, "clip_min_views");
  const stages = (await getStr(db, "view_release_stages")).split(",").map(Number);
  const party = await nextParty(db, artistId);
  const a = await db.one<{ points_multiplier: number; boost_until: string | null }>(
    "select points_multiplier, boost_until from artists where id=$1", [artistId],
  );
  let partyJoined = 0;
  if (party) {
    const r = await db.one<{ n: number }>("select count(*)::int as n from party_joins where party_id=$1", [party.id]);
    partyJoined = r?.n ?? 0;
  }
  return {
    serverNow: new Date().toISOString(),
    fanCount: fans?.n ?? 0,
    rules,
    bands,
    clipMinViews,
    releaseStages: stages,
    partyFans: party ? { partyId: party.id as number, joined: partyJoined } : null,
    boost: a ? boostOf(a) : null, // the Global team's points bonus on this artist, null when off
  };
}

/** What the fan app needs about ONE fan that /api/me does not carry. Read-only. */
export async function fanExtras(db: Db, fanId: number, artistId: number) {
  await requireMember(db, fanId, artistId);
  const rank = await db.one<{ rank: number | null; points: number | null }>(
    `with t as (
       select fan_id, sum(delta)::int as pts from points_records
        where artist_id=$1 and status='confirmed' and delta > 0 group by fan_id
     ), r as (select fan_id, pts, row_number() over (order by pts desc, fan_id) as rk from t)
     select (select rk::int from r where fan_id=$2) as rank, (select pts from r where fan_id=$2) as points`,
    [artistId, fanId],
  );
  const notify = await db.query<{ drop_id: number }>(
    `select n.drop_id from notify_requests n join drops d on d.id=n.drop_id where n.fan_id=$1 and d.artist_id=$2`,
    [fanId, artistId],
  );
  const party = await nextParty(db, artistId);
  let partyJoined = false;
  if (party) {
    partyJoined = !!(await db.one("select 1 from party_joins where party_id=$1 and fan_id=$2", [party.id, fanId]));
  }
  const alerts = await db.query(
    `select a.id, a.drop_id, a.body, a.read, a.created_at from alerts a
      left join drops d on d.id=a.drop_id
      where a.fan_id=$1 and (d.artist_id=$2 or d.id is null) order by a.id desc limit $3`,
    [fanId, artistId, await getNum(db, "messages_page_size")],
  );
  const card = await memberCard(db, fanId, artistId);
  const tickets = await db.query(
    `select t.code, t.event_name, t.artist_id, c.claimed_at, to_char(t.event_date, 'YYYY-MM-DD') as event_date
       from ticket_claims c join tickets t on t.code = c.code
      where c.fan_id=$1 and t.artist_id=$2 order by t.event_date desc nulls last, c.claimed_at`,
    [fanId, artistId],
  );
  return {
    rank: rank?.rank ?? null, confirmedEarned: rank?.points ?? 0, notifyDropIds: notify.map((n) => n.drop_id), partyJoined, alerts,
    ...card, tickets,
  };
}

/**
 * The member card numbers. Number = place by the start of the fan's FIRST tier row among every fan who ever held a tier
 * for this artist (ties by row id), 1-based. Months = distinct calendar months with an active tier, up to now.
 * All null for a fan who never held one.
 */
export async function memberCard(db: Db, fanId: number, artistId: number) {
  const r = await db.one<{ number: number | null; since: Date | null }>(
    `with firsts as (select fan_id, min(starts_at) as s, min(id) as i from tiers_held where artist_id=$1 group by fan_id)
     select (select count(*)::int + 1 from firsts f, firsts me
              where me.fan_id=$2 and (f.s < me.s or (f.s = me.s and f.i < me.i))) as number,
            (select s from firsts where fan_id=$2) as since`,
    [artistId, fanId],
  );
  if (!r?.since) return { memberNumber: null, memberSince: null, memberMonths: null };
  const m = await db.one<{ n: number }>(
    `select count(distinct mo)::int as n
       from tiers_held h,
            lateral generate_series(date_trunc('month', h.starts_at),
                                    date_trunc('month', least(h.ends_at - interval '1 second', now())), interval '1 month') mo
      where h.fan_id=$1 and h.artist_id=$2 and h.starts_at <= now()`,
    [fanId, artistId],
  );
  return { memberNumber: r.number, memberSince: r.since, memberMonths: m?.n ?? 0 };
}

export async function markAlertsRead(db: Db, fanId: number) {
  const rows = await db.query("update alerts set read=true where fan_id=$1 and read=false returning id", [fanId]);
  return { marked: rows.length };
}

/** Checks the stand-in login code and says whether the phone is already a fan. Logs nobody in. */
export async function phoneCheck(db: Db, phone: string, code: string) {
  if (!normalizePhone(phone)) throw new AppError("BAD_REQUEST", "phone is required");
  if (String(code) !== (await getStr(db, "login_code"))) throw new AppError("INVALID_CODE", "Wrong code", 401);
  return { exists: !!(await fanByPhone(db, phone)) };
}
