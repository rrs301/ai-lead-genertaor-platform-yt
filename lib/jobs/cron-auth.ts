import { timingSafeEqual } from "node:crypto";
import { verifyCloudhikeSignature } from "@/lib/jobs/runner";

/** Shared authorization check for scheduled job endpoints. */
export function isAuthorizedCron(request: Request, rawBody: string): boolean {
  if (verifyCloudhikeSignature(rawBody, request.headers.get("x-cloudhike-signature"))) {
    return true;
  }
  const secret = process.env.CRON_SECRET?.trim();
  const auth = request.headers.get("authorization");
  if (!secret || !auth?.startsWith("Bearer ")) return false;
  const token = auth.slice(7).trim();
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
