import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import type { AuthRole } from "@/types";
import { canAccessRoute, getDefaultRouteForRole } from "@/lib/roles";

const PUBLIC_PATHS = new Set(["/", "/login", "/member-login", "/reset-password", "/menu"]);
const COOKIE_NAME = "poker_club_session";

function authSecret() {
  const value = process.env.AUTH_SECRET || (process.env.NODE_ENV !== "production" ? "local-poker-club-development-secret-change-before-deploying" : "");
  return value ? new TextEncoder().encode(value) : null;
}

function isCookieSecure() {
  const configured = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (configured === "true") return true;
  if (configured === "false") return false;
  return process.env.NODE_ENV === "production";
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/api/") || PUBLIC_PATHS.has(pathname)) return NextResponse.next();
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.redirect(new URL(pathname === "/member-kyc" || pathname.startsWith("/member-dashboard") ? "/member-login" : "/login?tab=staff", request.url));
  const secret = authSecret();
  if (!secret) return NextResponse.redirect(new URL("/login?tab=staff&setup=auth-secret", request.url));
  try {
    const { payload } = await jwtVerify(token, secret);
    const role = payload.role as AuthRole;
    if (typeof payload.sub !== "string" || !role) throw new Error("Invalid session payload.");
    if (!canAccessRoute(role, pathname)) return NextResponse.redirect(new URL(getDefaultRouteForRole(role), request.url));
    return NextResponse.next();
  } catch {
    const response = NextResponse.redirect(new URL("/login?tab=staff&notice=session-expired", request.url));
    response.cookies.set(COOKIE_NAME, "", { httpOnly: true, secure: isCookieSecure(), sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
