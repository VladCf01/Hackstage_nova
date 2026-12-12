export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { fastForward } from "@/lib/points";
import { getStr } from "@/lib/settings";
import { AppError } from "@/lib/errors";

/** Body { stage, fanId? }: without fanId every fan's pending records of that stage, with it only that fan's. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const stage = Number(b.stage);
  const stages = (await getStr(db, "view_release_stages")).split(",").map(Number);
  if (!stages.includes(stage)) throw new AppError("BAD_REQUEST", `stage must be one of ${stages.join(", ")}`);
  const fanId = b.fanId === undefined || b.fanId === null || b.fanId === "" ? undefined : Number(b.fanId);
  if (fanId !== undefined && !Number.isInteger(fanId)) throw new AppError("BAD_REQUEST", "fanId must be an integer");
  return { stage, fanId: fanId ?? null, confirmed: await fastForward(db, stage, fanId) };
});
