export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { body, COOKIE, handler } from "@/lib/http";
import { loginFan } from "@/lib/fans";

export const POST = handler(async (req, _ctx, db) => {
  const b = await body(req);
  const { fan, created } = await loginFan(db, {
    phone: String(b.phone ?? ""), code: String(b.code ?? ""), name: b.name, city: b.city, age: b.age ? Number(b.age) : undefined,
  });
  (await cookies()).set(COOKIE, String(fan.id), { httpOnly: true, sameSite: "lax", path: "/" });
  return { fan, created };
});
