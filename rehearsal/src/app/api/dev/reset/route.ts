export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // a remote seed is many round trips
import { body, handler } from "@/lib/http";
import { resetDb } from "@/db";

/** Body { keepFans: true }: the real fans stay (same ids, same rooms, joining points again). */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  return { ok: true, ...(await resetDb(db, { keepFans: b.keepFans === true })) };
});
