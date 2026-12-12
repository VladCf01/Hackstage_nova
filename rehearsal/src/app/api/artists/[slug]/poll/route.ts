export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, requireFan, type Ctx } from "@/lib/http";
import { requireMember } from "@/lib/fans";
import { roomPoll } from "@/lib/polls";

/** The poll the room shows (newest open, else newest closed), or { poll: null }. */
export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  const artist = await artistFromCtx(db, ctx);
  await requireMember(db, fan.id, artist.id);
  return { poll: await roomPoll(db, fan.id, artist.id) };
});
