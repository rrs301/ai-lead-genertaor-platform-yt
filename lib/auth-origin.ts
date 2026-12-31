/**
 * Origin guard for the `/api/auth` proxy.
 *
 * Neon Auth validates the `Origin` header this proxy forwards against its own
 * trusted-origin allowlist, which only contains the production domain — so
 * every state-changing auth request from a preview deployment failed upstream
 * with `INVALID_ORIGIN`, while GETs were never checked. The proxy is the real
 * trust boundary: it rejects cross-origin browser requests itself, then
 * identifies itself upstream with the origin Neon Auth trusts. Production
 * traffic already carries that origin, so its behavior is unchanged.
 */

/** Origin Neon Auth trusts for this project (Neon Console → project → Auth). */
export const UPSTREAM_ORIGIN = "https://flowmuse.app";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** The origin a browser claims: `Origin`, else the referer's origin, else null. */
function claimedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (origin) return origin;
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Validate a browser request and rebuild it so Neon Auth sees the trusted
 * origin upstream.
 *
 * - Safe methods pass through untouched; Neon Auth only origin-checks
 *   state-changing requests.
 * - Unsafe methods must be same-origin with this deployment. An absent origin
 *   means a non-browser client, which has no ambient session for CSRF to ride.
 * - `Origin: "null"` (sandboxed iframe) never matches the deployment and is
 *   rejected like any other foreign origin.
 */
export async function guardAuthRequest(request: Request): Promise<Request | Response> {
  if (SAFE_METHODS.has(request.method)) return request;

  const claimed = claimedOrigin(request);
  if (claimed !== null && claimed !== new URL(request.url).origin) {
    return Response.json({ message: "Invalid origin", code: "INVALID_ORIGIN" }, { status: 403 });
  }

  const headers = new Headers(request.headers);
  headers.set("Origin", UPSTREAM_ORIGIN);
  // The body is re-serialized below, so any inbound length no longer applies.
  headers.delete("content-length");
  return new Request(request.url, {
    method: request.method,
    headers,
    body: await request.text(),
    signal: request.signal,
  });
}
