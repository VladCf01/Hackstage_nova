import type { Db } from "../db";
import { leaderboard } from "./points";
import { getNum } from "./settings";

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

/** What the rewards shelf is worth against what it really costs the label (cost ranges are estimates). */
export async function rewardEconomy(db: Db, artistId: number) {
  const pointsPerLeu = await getNum(db, "points_per_leu");
  const rows = await db.query<{
    id: number; title: string; shelf: string; kind: string; face_lei: number; cost_points: number; cost_low_lei: number;
    cost_high_lei: number; cost_note: string | null; stock_total: number | null; stock_left: number | null;
    redeemed: number; points_burned: number; cost_low_total: number; cost_high_total: number; face_total: number;
  }>(
    `select r.id, r.title, r.shelf, r.kind, r.face_lei, r.cost_points, r.cost_low_lei, r.cost_high_lei, r.cost_note,
            r.stock_total, r.stock_left,
            coalesce(d.n,0)::int as redeemed, coalesce(d.burned,0)::int as points_burned,
            (coalesce(d.n,0) * r.cost_low_lei)::int as cost_low_total,
            (coalesce(d.n,0) * r.cost_high_lei)::int as cost_high_total,
            (coalesce(d.n,0) * r.face_lei)::int as face_total
       from rewards r
       left join (select reward_id, count(*) as n, sum(points_spent) as burned from redemptions group by reward_id) d on d.reward_id=r.id
      where r.artist_id=$1
      order by case r.shelf when 'label' then 0 when 'artist' then 1 when 'show' then 2 when 'top' then 3 else 4 end, r.cost_points, r.id`,
    [artistId],
  );
  const pts = (await db.one<{ issued: number; outstanding: number }>(
    `select coalesce(sum(delta) filter (where delta > 0),0)::int as issued, coalesce(sum(delta),0)::int as outstanding
       from points_records where artist_id=$1 and status <> 'reversed'`,
    [artistId],
  ))!;
  const views = (await db.one<{ views: number }>(
    `select coalesce(sum(lv.total_views),0)::int as views
       from clips c
       left join lateral (select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1) lv on true
      where c.artist_id=$1 and c.status='approved'`,
    [artistId],
  ))!.views;
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const pointsBurned = sum((r) => r.points_burned);
  const faceRedeemedLei = sum((r) => r.face_total);
  const costLowLei = sum((r) => r.cost_low_total);
  const costHighLei = sum((r) => r.cost_high_total);
  const ratioLow = ratio(costLowLei, faceRedeemedLei);
  const ratioHigh = ratio(costHighLei, faceRedeemedLei);
  const shelfPer1000Views = pointsPerLeu > 0 && views > 0 ? (pts.issued / pointsPerLeu / views) * 1000 : null;
  const per1000 = (r: number | null) => (r === null || shelfPer1000Views === null ? null : shelfPer1000Views * r);
  return {
    rows,
    totals: {
      pointsIssued: pts.issued, pointsBurned, pointsOutstanding: pts.outstanding, faceRedeemedLei, costLowLei, costHighLei,
      ratioLow, ratioHigh, views, shelfPer1000Views,
      costPer1000ViewsLow: per1000(ratioLow), costPer1000ViewsHigh: per1000(ratioHigh), pointsPerLeu,
    },
  };
}

export async function buildDashboard(db: Db, artistId: number) {
  const topN = await getNum(db, "dashboard_top_n");
  const fansByCity = await db.query(
    `select coalesce(f.city,'?') as city, count(*)::int as fans
       from memberships m join fans f on f.id=m.fan_id where m.artist_id=$1
      group by 1 order by fans desc, city`,
    [artistId],
  );
  const pools = await db.query(
    `select id, name, sponsor_name, status, budget_points, issued_points,
            (budget_points - issued_points) as left_points
       from pools where artist_id=$1 order by id`,
    [artistId],
  );
  const pts = await db.one(
    `select coalesce(sum(delta) filter (where status='confirmed'),0)::int as confirmed,
            coalesce(sum(delta) filter (where status='pending'),0)::int as pending
       from points_records where artist_id=$1`,
    [artistId],
  );
  const tiers = await db.one(
    `select count(*) filter (where route='paid')::int as paid,
            count(*) filter (where route='reward')::int as reward
       from tiers_held where artist_id=$1`,
    [artistId],
  );
  const money = await db.one(
    `select coalesce(sum(amount_lei),0)::int as total_lei, count(*)::int as payments
       from payments where artist_id=$1 and mocked=true and status='paid'`,
    [artistId],
  );
  const redemptions = await db.query(
    `select r.id as reward_id, r.title, r.cost_points, r.stock_total, r.stock_left,
            (select count(*)::int from redemptions d where d.reward_id=r.id) as redeemed
       from rewards r where r.artist_id=$1 order by r.id`,
    [artistId],
  );
  const kits = await db.query(
    `select k.id as kit_id, k.title, k.status,
            count(c.id) filter (where c.status='approved')::int as clips,
            coalesce(sum(lv.total_views) filter (where c.status='approved'),0)::int as views
       from kits k
       left join clips c on c.kit_id=k.id
       left join lateral (select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1) lv on true
      where k.artist_id=$1 group by k.id order by k.id`,
    [artistId],
  );
  const captions = await db.query(
    `select c.kit_id, coalesce(c.caption,'(none)') as caption, count(*)::int as clips,
            coalesce(sum(lv.total_views),0)::int as views
       from clips c
       left join lateral (select total_views from view_readings v where v.clip_id=c.id order by v.id desc limit 1) lv on true
      where c.artist_id=$1 and c.status='approved' group by c.kit_id, 2 order by c.kit_id, views desc`,
    [artistId],
  );
  return {
    fansByCity,
    topFans: await leaderboard(db, artistId, topN),
    pools,
    points: pts,
    tiers: { ...tiers, mockedMoneyLei: money!.total_lei, mockedPayments: money!.payments, mocked: true },
    redemptionsByReward: redemptions,
    rewardEconomy: await rewardEconomy(db, artistId),
    kits: (kits as { kit_id: number }[]).map((k) => ({
      ...k,
      captions: (captions as { kit_id: number }[]).filter((c) => c.kit_id === k.kit_id),
    })),
  };
}
