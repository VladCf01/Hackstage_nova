export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, type Ctx } from "@/lib/http";
import { leaderboard } from "@/lib/points";

export const GET = handler<Ctx<"slug">>(async (req, ctx, db) => {
  const artist = await artistFromCtx(db, ctx);
  const limit = new URL(req.url).searchParams.get("limit");
  return { leaderboard: await leaderboard(db, artist.id, limit ? Number(limit) : undefined) };
});
