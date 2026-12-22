import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * A quick turn-away only: it looks for a session cookie, not whether it is valid. Pages,
 * actions and /login check the session in the database. It never redirects away from /login,
 * so an expired cookie cannot loop.
 */
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/login" || getSessionCookie(request)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // /api/auth answers for itself.
  matcher: [
    "/((?!api/auth/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
