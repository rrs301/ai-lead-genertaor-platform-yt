// Server-only module: uses next/headers and must never be imported from client components.
import { cache } from "react";
import { createNeonAuth } from "@neon/auth/next/server";
import { db, users, type User } from "@/db";

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
});

export type AuthUser = { id: string; email: string; name?: string | null; image?: string | null; emailVerified?: boolean };

/** Insert the user on first sign-in, refresh their profile on later ones. */
export async function syncUser(authUser: AuthUser, provider: "email" | "google" = "email"): Promise<User> {
  const now = new Date();
  const [row] = await db
    .insert(users)
    .values({
      authId: authUser.id,
      email: authUser.email,
      name: authUser.name ?? null,
      image: authUser.image ?? null,
      provider,
      lastSignInAt: now,
    })
    .onConflictDoUpdate({
      target: users.authId,
      set: {
        email: authUser.email,
        name: authUser.name ?? null,
        image: authUser.image ?? null,
        lastSignInAt: now,
      },
    })
    .returning();
  return row;
}

/**
 * Which sign-in methods this account actually has linked. Our `users.provider`
 * column cannot tell a Google-only account from an email/password one, so the
 * account page asks the auth provider instead. Cached per request.
 */
export const getSignInMethods = cache(async (): Promise<{ hasPassword: boolean; hasGoogle: boolean }> => {
  try {
    const { data } = await auth.listAccounts();
    const accounts = (Array.isArray(data) ? data : []) as Array<{ providerId?: string; provider?: string }>;
    const providers = accounts.map((account) => account.providerId ?? account.provider ?? "");
    if (providers.length === 0) return { hasPassword: true, hasGoogle: false };
    return { hasPassword: providers.includes("credential"), hasGoogle: providers.includes("google") };
  } catch (cause) {
    console.error("[auth] Could not read linked sign-in methods", cause);
    return { hasPassword: true, hasGoogle: false };
  }
});

/** The signed-in user (validated against Neon Auth), or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  // Keep unverified email/password accounts out of the app even if the Auth
  // provider creates a session before the required-verification setting applies.
  if (!user || user.emailVerified === false) return null;
  return user;
});
