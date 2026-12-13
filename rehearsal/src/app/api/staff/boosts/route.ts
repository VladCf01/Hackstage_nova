export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { listBoosts, setBoost } from "@/lib/boosts";

/** Points bonus per artist (Global team). GET: every artist with its bonus. POST {artistIds, multiplier, until?}. */
export const GET = handler(async (_req, _ctx, db) => ({ artists: await listBoosts(db) }));

export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  return { artists: await setBoost(db, b.artistIds, b.multiplier, b.until ?? null) };
});
