import { auth } from "@/lib/auth";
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

type PostContext = Parameters<typeof handlers.POST>[1];

export async function POST(request: Request, ctx: PostContext) {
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
