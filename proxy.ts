import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { checkProxyRateLimit } from "@/lib/proxy-rate-limit";
import { signupsEnabled } from "@/lib/site-gate";

// Page protection lives in app/(app)/layout.tsx. That layout wraps the whole
// app folder, so every page added under it needs a session by default. Pages
// outside that folder are public, and an unknown URL reaches Next's 404 page
// instead of being redirected to sign-in.
//
// Page requests still pass through Neon Auth so a signed-in user's session
// cookies refresh on a normal page load. Only the refreshed (allow) response is
// kept. A redirect means "no session" (or an unknown URL), so the request falls
// through: the app layout sends signed-out users to sign-in, and Next renders
// the 404 page for unknown URLs.
//
// A layout cannot cover route handlers, so the proxy guards /api by default.
// Only the routes listed below authenticate themselves.
const PUBLIC_API_PREFIXES = [
  "/api/auth",
  "/api/webhooks",
  "/api/jobs",
  "/api/health",
  "/api/v1",
];

const withPrefix = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

const authMiddleware = auth.middleware({ loginUrl: "/sign-in" });

/** Keep the refreshed session cookies, but never redirect a page request. */
async function refreshPageSession(request: NextRequest) {
  try {
    const response = await authMiddleware(request);
    return response.headers.has("location") ? NextResponse.next() : response;
  } catch (error) {
    // Neon Auth is unreachable. Keep public pages and the 404 page working.
    console.error("[proxy] Session refresh failed", error);
    return NextResponse.next();
  }
}

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Signup pause: /sign-up bounces to sign-in; the API route and getDbUser
  // enforce the same gate for direct/provider signups (see lib/site-gate.ts).
  if (pathname === "/sign-up" && !signupsEnabled()) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  // Coarse per-IP flood guard, applied before any route boots. It covers the
  // whole API surface plus mutating page requests, because server actions are
  // POSTs to page paths rather than to /api. The precise per-user budgets live
  // in each handler. Health is excluded so deployment smoke checks and uptime
  // polling never trip it.
  const mutating =
    request.method === "POST" ||
    request.method === "PUT" ||
    request.method === "PATCH" ||
    request.method === "DELETE";
  const isApi = withPrefix(pathname, "/api");
  if ((isApi && !withPrefix(pathname, "/api/health")) || (!isApi && mutating)) {
    const throttle = checkProxyRateLimit(
      request.headers.get("x-vercel-forwarded-for") ||
        request.headers.get("x-real-ip") ||
        request.headers.get("x-forwarded-for") ||
        "",
    );
    if (!throttle.ok) {
      return NextResponse.json(
        { error: "Too many requests. Please try again shortly.", code: "RATE_LIMITED" },
        {
          status: 429,
          headers: {
            "Retry-After": String(throttle.retryAfterSeconds),
            "Cache-Control": "no-store",
          },
        },
      );
    }
  }

  if (!isApi) return refreshPageSession(request);
  if (PUBLIC_API_PREFIXES.some((prefix) => withPrefix(pathname, prefix))) {
    return NextResponse.next();
  }
  return authMiddleware(request);
}

export const config = {
  // Skip build assets and files. Page requests need the session refresh, so
  // this matcher covers them too.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
