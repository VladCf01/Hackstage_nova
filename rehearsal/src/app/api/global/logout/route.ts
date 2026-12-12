export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { handler } from "@/lib/http";
import { STAFF_COOKIE } from "@/lib/staffSession";

export const POST = handler(async () => {
  (await cookies()).delete(STAFF_COOKIE);
  return { ok: true };
});
