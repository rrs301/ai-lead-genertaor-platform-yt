import { auth } from "@/lib/auth";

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

export function GET(...args: Parameters<typeof handlers.GET>) {
  return handlers.GET(...args);
}

export function POST(...args: Parameters<typeof handlers.POST>) {
  return blockDirectDeleteUser(args[0]) ?? handlers.POST(...args);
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
