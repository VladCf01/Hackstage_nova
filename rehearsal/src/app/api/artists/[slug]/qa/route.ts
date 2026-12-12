export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, handler, requireFan, type Ctx } from "@/lib/http";
import { requireMember } from "@/lib/fans";
import { roomQa } from "@/lib/qa";

/** The live Q&A (else the latest): questions for members, title and count for the rest. { qa: null } when there was none. */
export const GET = handler<Ctx<"slug">>(async (_req, ctx, db) => {
  const fan = await requireFan(db);
  const artist = await artistFromCtx(db, ctx);
  await requireMember(db, fan.id, artist.id);
  return { qa: await roomQa(db, fan.id, artist.id) };
});
