import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, staffAuthEnabled, verifyStaff } from "@/lib/staffSession";

/**
 * The Global staff zone (/global, /label, /staff and their APIs) needs a signed-in staff account.
 * Pages redirect to /global/login; APIs answer 401. The video upload route is NOT matched here (proxy buffers request
 * bodies, capped at 10 MB): it checks the session itself (requireStaff).
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (!staffAuthEnabled()) return NextResponse.next(); // no secret configured: staff zone open, as before the sign-in existed
  if (pathname === "/global/login") return NextResponse.next();
  const id = await verifyStaff(req.cookies.get(STAFF_COOKIE)?.value);
  if (id) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { code: "STAFF_LOGIN_REQUIRED", message: "Autentifică-te în zona Global" } }, { status: 401 });
  }
  const to = new URL("/global/login", req.url);
  to.searchParams.set("next", pathname + search);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: [
    "/global/:path*",
    "/label/:path*",
    "/staff/:path*",
    "/api/staff/:path*",
    "/api/dev/:path*",
    "/api/label/material",
    "/api/label/material/:id/retry",
  ],
};
