export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { cookies } from "next/headers";
import { COOKIE, handler } from "@/lib/http";

export const POST = handler(async () => {
  (await cookies()).delete(COOKIE);
  return { ok: true };
});
