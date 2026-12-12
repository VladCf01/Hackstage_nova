export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { artistFromCtx, body, handler, requireFan, type Ctx } from "@/lib/http";
import { listMessages, postFanMessage } from "@/lib/fans";

export const GET = handler<Ctx<"slug">>(async (req, ctx, db) => {
  const fan = await requireFan(db);
  const artist = await artistFromCtx(db, ctx);
  const after = new URL(req.url).searchParams.get("after");
  return { messages: await listMessages(db, fan.id, artist.id, after ? Number(after) : undefined) };
});

export const POST = handler<Ctx<"slug">>(async (req, ctx, db) => {
  const fan = await requireFan(db);
  const artist = await artistFromCtx(db, ctx);
  return { message: await postFanMessage(db, fan.id, artist.id, String((await body(req)).body ?? "")) };
});
