export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler, requireFan } from "@/lib/http";
import { submitClip } from "@/lib/clips";

export const POST = handler(async (req, _ctx, db) => {
  const fan = await requireFan(db);
  const b = await body(req);
  const clip = await submitClip(db, {
    fanId: fan.id, kitId: Number(b.kitId), caption: b.caption, lyricLine: b.lyricLine,
    postUrl: String(b.postUrl ?? ""), disclosed: !!b.disclosed, code: String(b.code ?? ""),
    startS: Number(b.startS), endS: Number(b.endS), momentId: b.momentId == null ? null : Number(b.momentId),
    overlayText: b.overlayText == null ? null : String(b.overlayText), lyricsOn: !!b.lyricsOn,
    captionStyle: b.captionStyle == null ? null : String(b.captionStyle),
  });
  return { clip };
});
