import { auth } from "@/lib/auth";
import { checkRateLimit, clientIp, rateLimitResponse } from "@/lib/rate-limit";
import { SIGNUPS_PAUSED_MESSAGE, signupsEnabled } from "@/lib/site-gate";

const handlers = auth.handler();

function blockDirectDeleteUser(request: Request) {
  // Account deletion must go through deleteAccountAction (typed-email
  // confirmation, cancel-subscription gate, local cascade). The raw handler
  // would delete only the Neon account and orphan the local tenant.
  if (new URL(request.url).pathname.endsWith("/delete-user")) {
    return Response.json(
      { error: "Use Settings to delete your account." },
      { status: 403 }
    );
  }
  return null;
}

function isSignupRequest(request: Request): boolean {
  if (request.method !== "POST") return false;
  return new URL(request.url).pathname.includes("/sign-up");
}

/**
 * Throttle credential attempts twice: a generous per-IP budget for all POSTs,
 * and a tight per IP + account budget when the body names an email. The second
 * bucket is what actually slows password guessing, because one attacker can
 * spread attempts over many addresses while aiming at a single account.
 *
 * The body is read from a clone so Neon Auth still receives the original
 * stream untouched. Non-JSON bodies (OAuth handshakes, multipart) simply fall
 * back to the IP bucket.
 */
async function throttleAuthAttempt(request: Request): Promise<Response | null> {
  const ipBucket = await checkRateLimit("auth", [clientIp(request)]);
  if (!ipBucket.ok) return rateLimitResponse(ipBucket);

  if (request.method !== "POST") return null;
  try {
    const body = (await request.clone().json()) as { email?: unknown };
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
    if (!email) return null;
    const accountBucket = await checkRateLimit("authAccount", [clientIp(request), email]);
    return accountBucket.ok ? null : rateLimitResponse(accountBucket);
  } catch {
    return null;
  }
}

type PostContext = Parameters<typeof handlers.POST>[1];

export async function POST(request: Request, ctx: PostContext) {
  const throttled = await throttleAuthAttempt(request);
  if (throttled) return throttled;
  const blocked = blockDirectDeleteUser(request);
  if (blocked) return blocked;
  if (!signupsEnabled() && isSignupRequest(request)) {
    return Response.json(
      { error: SIGNUPS_PAUSED_MESSAGE, code: "SIGNUPS_PAUSED" },
      { status: 403 }
    );
  }
  return handlers.POST(request, ctx);
}

export function GET(...args: Parameters<typeof handlers.GET>) {
  return handlers.GET(...args);
}

export function PUT(...args: Parameters<typeof handlers.PUT>) {
  return handlers.PUT(...args);
}

export function DELETE(...args: Parameters<typeof handlers.DELETE>) {
  return handlers.DELETE(...args);
}

export function PATCH(...args: Parameters<typeof handlers.PATCH>) {
  return handlers.PATCH(...args);
}
