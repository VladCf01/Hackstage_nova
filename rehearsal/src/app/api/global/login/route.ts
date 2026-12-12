export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { body, handler } from "@/lib/http";
import { loginStaff } from "@/lib/staffAuth";
import { signStaff, STAFF_COOKIE, STAFF_TTL_S } from "@/lib/staffSession";

/** Body { username, password }. Sets the signed staff session cookie. */
export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const user = await loginStaff(db, String(b.username ?? ""), String(b.password ?? ""));
  (await cookies()).set(STAFF_COOKIE, await signStaff(user.id), { httpOnly: true, sameSite: "lax", path: "/", maxAge: STAFF_TTL_S });
  return { user };
});
