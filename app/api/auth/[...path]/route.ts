import { auth } from "@/lib/auth";
import { guardAuthRequest } from "@/lib/auth-origin";
import { checkRateLimit, clientIp, rateLimitResponse } from "@/lib/rate-limit";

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

type RequestContext = Parameters<typeof handlers.POST>[1];

export async function POST(request: Request, ctx: RequestContext) {
  // Same-origin check and upstream origin rewrite land before any throttling
  // or feature gates; rejected requests never consume rate-limit budget.
  const guarded = await guardAuthRequest(request);
  if (guarded instanceof Response) return guarded;
  const throttled = await throttleAuthAttempt(guarded);
  if (throttled) return throttled;
  const blocked = blockDirectDeleteUser(guarded);
  if (blocked) return blocked;
  return handlers.POST(guarded, ctx);
}

// GETs are read-only and never origin-checked upstream, so they pass through
// exactly as the browser sent them.
export function GET(...args: Parameters<typeof handlers.GET>) {
  return handlers.GET(...args);
}

export async function PUT(request: Request, ctx: RequestContext) {
  const guarded = await guardAuthRequest(request);
  if (guarded instanceof Response) return guarded;
  return handlers.PUT(guarded, ctx);
}

export async function DELETE(request: Request, ctx: RequestContext) {
  const guarded = await guardAuthRequest(request);
  if (guarded instanceof Response) return guarded;
  return handlers.DELETE(guarded, ctx);
}

export async function PATCH(request: Request, ctx: RequestContext) {
  const guarded = await guardAuthRequest(request);
  if (guarded instanceof Response) return guarded;
  return handlers.PATCH(guarded, ctx);
}
