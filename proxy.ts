import { auth } from "@/lib/auth";
import { getTunnelPath } from "@sentry/core";

// The managed tunnel uses a same-origin path derived from the Sentry DSN, so it must be public too.
const sentryTunnelPath = process.env.NEXT_PUBLIC_SENTRY_DSN
  ? getTunnelPath(process.env.NEXT_PUBLIC_SENTRY_DSN)
  : undefined;

export default auth.middleware({
  loginUrl: "/sign-in",
  publicRoutes: [
    "/",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/api/webhooks",
    "/api/jobs",
    "/api/health",
    ...(sentryTunnelPath ? [sentryTunnelPath] : []),
  ],
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};