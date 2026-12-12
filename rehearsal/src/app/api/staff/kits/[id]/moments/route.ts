export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, idParam, type Ctx } from "@/lib/http";
import { addMoment } from "@/lib/material";

/** Body { startS, endS, label, lyric?, sort? }. */
export const POST = handler<Ctx<"id">>(async (req, ctx, db) => {
  const b = await body(req);
  const moment = await addMoment(db, await idParam(ctx), {
    startS: Number(b.startS), endS: Number(b.endS), label: String(b.label ?? ""), lyric: b.lyric,
    sort: b.sort === undefined || b.sort === "" ? undefined : Number(b.sort),
  });
  return { moment };
});
