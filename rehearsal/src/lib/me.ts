import type { Db } from "../db";
import { listAccounts } from "./material";
import { balance, pendingPoints } from "./points";
import { activeTiers } from "./tiers";

export async function buildMe(db: Db, fanId: number) {
  const fan = await db.one("select id, phone, name, city, age, tiktok_handle, is_seed from fans where id=$1", [fanId]);
  const arts = await db.query<{ id: number; slug: string; name: string; joined_at: Date }>(
    `select a.id, a.slug, a.name, m.joined_at from memberships m join artists a on a.id=m.artist_id
      where m.fan_id=$1 order by m.joined_at`,
    [fanId],
  );
  const memberships = [];
  for (const a of arts) {
    memberships.push({
      artist: { id: a.id, slug: a.slug, name: a.name },
      joinedAt: a.joined_at,
      balance: await balance(db, fanId, a.id),
      pending: await pendingPoints(db, fanId, a.id),
    });
  }
  const tickets = await db.query(
    "select t.code, t.event_name, t.artist_id, c.claimed_at, to_char(t.event_date, 'YYYY-MM-DD') as event_date from ticket_claims c join tickets t on t.code = c.code where c.fan_id=$1 order by c.claimed_at",
    [fanId],
  );
  const alerts = await db.query(
    "select id, drop_id, body, created_at from alerts where fan_id=$1 and read=false order by id desc",
    [fanId],
  );
  return {
    fan,
    balance: await balance(db, fanId),
    pending: await pendingPoints(db, fanId),
    memberships,
    activeTiers: await activeTiers(db, fanId),
    tickets,
    accounts: await listAccounts(db, fanId),
    unreadAlerts: alerts,
  };
}
