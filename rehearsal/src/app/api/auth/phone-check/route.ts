export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { body, handler } from "@/lib/http";
import { phoneCheck } from "@/lib/fan-extras";

/** Step 1 of the entry flow: validates the code, says if the phone is known. Does not log in. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  return phoneCheck(db, String(b.phone ?? ""), String(b.code ?? ""));
});
