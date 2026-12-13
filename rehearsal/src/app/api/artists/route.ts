export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { handler, requireFan } from "@/lib/http";
import { AppError } from "@/lib/errors";
import { boostOf } from "@/lib/boosts";

/** Public: the label's roster, the open room first. `joined` appears only when a fan is logged in. */
export const GET = handler(async (_req, _ctx, db) => {
  const fan = await requireFan(db).catch((e) => {
    if (e instanceof AppError && e.code === "UNAUTHENTICATED") return null;
    throw e;
  });
  const rows = await db.query<{
    slug: string; name: string; tagline: string | null; image_url: string | null; room_open: boolean; fans: number; joined: boolean;
    points_multiplier: number; boost_until: string | null;
  }>(
    `select a.slug, a.name, a.tagline, a.image_url, a.room_open, a.points_multiplier, a.boost_until,
            (select count(*)::int from memberships m where m.artist_id=a.id) as fans,
            exists (select 1 from memberships m where m.artist_id=a.id and m.fan_id=$1) as joined
       from artists a
      order by a.room_open desc, a.id`,
    [fan?.id ?? 0],
  );
  return {
    artists: rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      tagline: r.tagline,
      imageUrl: r.image_url,
      roomOpen: r.room_open,
      fans: r.fans,
      boost: boostOf(r),
      ...(fan ? { joined: r.joined } : {}),
    })),
  };
});
