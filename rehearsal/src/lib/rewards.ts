import { randomBytes } from "node:crypto";
import type { Db } from "../db";
import { AppError } from "./errors";
import { balance } from "./points";
import { getNum } from "./settings";
import { hasActiveTier } from "./tiers";

/** One transaction, all or nothing. Rows are locked so two fans cannot take the last item. */
export async function redeem(db: Db, fanId: number, rewardId: number) {
  return db.tx(async (t) => {
    const fan = await t.one("select id from fans where id=$1 for update", [fanId]);
    if (!fan) throw new AppError("NOT_FOUND", "Fan not found", 404);
    const reward = await t.one<{ id: number; artist_id: number; title: string; cost_points: number; stock_left: number | null; tier_only: boolean; kind: string; per_fan_limit: number | null }>(
      "select * from rewards where id=$1 for update",
      [rewardId],
    );
    if (!reward) throw new AppError("NOT_FOUND", "Reward not found", 404);

    if (reward.tier_only && !(await hasActiveTier(t, fanId, reward.artist_id))) {
      throw new AppError("TIER_ONLY", "This reward is for tier members only", 403);
    }
    // stock_left null = unlimited: no check, no decrement
    if (reward.stock_left !== null && reward.stock_left <= 0) throw new AppError("OUT_OF_STOCK", "This reward is out of stock", 409);
    if (reward.per_fan_limit !== null) {
      const taken = (await t.one<{ n: number }>("select count(*)::int as n from redemptions where fan_id=$1 and reward_id=$2", [fanId, rewardId]))!.n;
      if (taken >= reward.per_fan_limit) throw new AppError("LIMIT_REACHED", "You already took this reward", 409);
    }
    // One balance for the whole app (handoff assumption), not one per artist.
    const bal = await balance(t, fanId);
    if (bal < reward.cost_points) {
      throw new AppError("NOT_ENOUGH_POINTS", `Needs ${reward.cost_points} points, you have ${bal}`, 402);
    }

    if (reward.stock_left !== null) await t.query("update rewards set stock_left = stock_left - 1 where id=$1", [rewardId]);
    const code = randomBytes(3).toString("hex").toUpperCase();
    const redemption = (await t.one<{ id: number }>(
      `insert into redemptions (fan_id, reward_id, points_spent, code, status)
       values ($1,$2,$3,$4,'issued') returning *`,
      [fanId, rewardId, reward.cost_points, code],
    ))!;
    await t.query(
      `insert into points_records (fan_id, artist_id, delta, base_points, multiplier, reason, ref_type, ref_id, status, idem_key)
       values ($1,$2,$3,0,1,'redeem','redemption',$4,'confirmed',$5)`,
      [fanId, reward.artist_id, -reward.cost_points, redemption.id, `redeem:${redemption.id}`],
    );
    let tier: unknown = null;
    if (reward.kind === "room_month") {
      // A month of membership: starts now, or when the fan's latest active tier for this artist ends.
      const months = await getNum(t, "tier_paid_months");
      tier = await t.one(
        `insert into tiers_held (fan_id, artist_id, route, starts_at, ends_at)
         select $1, $2, 'reward', s.at, s.at + ($3::text || ' month')::interval
           from (select coalesce(max(ends_at), now()) as at from tiers_held
                  where fan_id=$1 and artist_id=$2 and ends_at > now()) s
         returning *`,
        [fanId, reward.artist_id, String(months)],
      );
    }
    return {
      redemption,
      reward: { id: reward.id, title: reward.title, kind: reward.kind },
      tier,
      balanceAfter: bal - reward.cost_points,
    };
  });
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Staff: concert tickets for a tour date. Points = face lei x points_per_leu; the cost range is 0 to face value. */
export async function addConcertTickets(
  db: Db,
  input: { dropId: unknown; venue: unknown; eventDate: unknown; faceLei: unknown; stock: unknown },
) {
  const dropId = Number(input.dropId);
  const venue = String(input.venue ?? "").trim();
  const eventDate = String(input.eventDate ?? "");
  const { faceLei, stock } = input;
  if (!Number.isInteger(dropId) || !venue || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !isCount(faceLei) || faceLei < 1 || !isCount(stock) || stock < 1) {
    throw new AppError("BAD_REQUEST", "Needs dropId, venue, eventDate (YYYY-MM-DD), faceLei and stock as positive integers", 400);
  }
  return db.tx(async (t) => {
    const drop = await t.one<{ id: number; artist_id: number; type: string }>("select id, artist_id, type from drops where id=$1", [dropId]);
    if (!drop) throw new AppError("NOT_FOUND", "Drop not found", 404);
    if (drop.type !== "tour") throw new AppError("BAD_REQUEST", "Tickets can only be added to a tour drop", 400);
    const perLeu = await getNum(t, "points_per_leu");
    return t.one(
      `insert into rewards (artist_id,title,description,cost_points,stock_total,stock_left,tier_only,kind,shelf,face_lei,
                            cost_low_lei,cost_high_lei,cost_note,drop_id,event_date,venue)
       values ($1,$2,$3,$4,$5,$5,false,'ticket','show',$6,0,$6,$7,$8,$9::date,$10) returning *`,
      [drop.artist_id, `Bilet la concert: ${venue}`, `Un bilet la concertul din ${venue}`, faceLei * perLeu, stock, faceLei,
        "0 if the show is not sold out, face value if it is", dropId, eventDate, venue],
    );
  });
}

/** Staff: set what is left (null = unlimited), and/or the estimated unit cost range. Stock above the total raises the total. */
export async function updateRewardStaff(db: Db, id: number, input: { stockLeft?: unknown; costLowLei?: unknown; costHighLei?: unknown }) {
  return db.tx(async (t) => {
    const r = await t.one<{ id: number; stock_total: number | null; cost_low_lei: number; cost_high_lei: number }>(
      "select id, stock_total, cost_low_lei, cost_high_lei from rewards where id=$1 for update", [id]);
    if (!r) throw new AppError("NOT_FOUND", "Reward not found", 404);
    const bad = () => new AppError("BAD_REQUEST", "stockLeft must be a non-negative integer or null; costs must be non-negative integers", 400);
    if (input.stockLeft !== undefined) {
      if (input.stockLeft !== null && !isCount(input.stockLeft)) throw bad();
      const left = input.stockLeft as number | null;
      const total = left === null ? null : Math.max(left, r.stock_total ?? 0);
      await t.query("update rewards set stock_left=$2, stock_total=$3 where id=$1", [id, left, left === null ? null : total]);
    }
    if (input.costLowLei !== undefined || input.costHighLei !== undefined) {
      const low = input.costLowLei === undefined ? r.cost_low_lei : input.costLowLei;
      const high = input.costHighLei === undefined ? r.cost_high_lei : input.costHighLei;
      if (!isCount(low) || !isCount(high)) throw bad();
      if (low > high) throw new AppError("BAD_REQUEST", "costLowLei cannot be above costHighLei", 400);
      await t.query("update rewards set cost_low_lei=$2, cost_high_lei=$3 where id=$1", [id, low, high]);
    }
    return t.one("select * from rewards where id=$1", [id]);
  });
}
