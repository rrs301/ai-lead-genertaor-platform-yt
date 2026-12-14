import { auth } from "@/lib/auth";
import { SIGNUPS_PAUSED_MESSAGE, signupsEnabled } from "@/lib/site-gate";

const handlers = auth.handler();

function isSignupRequest(request: Request): boolean {
  if (request.method !== "POST") return false;
  return new URL(request.url).pathname.includes("/sign-up");
}

type PostContext = Parameters<typeof handlers.POST>[1];

export async function POST(request: Request, ctx: PostContext) {
  if (!signupsEnabled() && isSignupRequest(request)) {
    return Response.json(
      { error: SIGNUPS_PAUSED_MESSAGE, code: "SIGNUPS_PAUSED" },
      { status: 403 }
    );
  }
  return handlers.POST(request, ctx);
}

export const { GET, PUT, DELETE, PATCH } = handlers;
