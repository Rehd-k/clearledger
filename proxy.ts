import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth?.user?.id;

  const isAuthRoute =
    pathname.startsWith("/login") || pathname.startsWith("/register");
  const isProtected =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/accounts") ||
    pathname.startsWith("/journals") ||
    pathname.startsWith("/sales") ||
    pathname.startsWith("/purchases") ||
    pathname.startsWith("/banking") ||
    pathname.startsWith("/payroll") ||
    pathname.startsWith("/reports") ||
    pathname.startsWith("/canvas") ||
    pathname.startsWith("/onboarding");

  if (!isLoggedIn && isProtected) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoggedIn && isAuthRoute) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", pathname);

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
});

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/settings/:path*",
    "/accounts/:path*",
    "/journals/:path*",
    "/sales/:path*",
    "/purchases/:path*",
    "/banking/:path*",
    "/payroll/:path*",
    "/reports/:path*",
    "/canvas/:path*",
    "/onboarding/:path*",
    "/login",
    "/register",
  ],
};
