// Server-only module: uses next/headers and must never be imported from client components.
import { cache } from "react";
import { headers } from "next/headers";
import { createNeonAuth } from "@neon/auth/next/server";
import { eq } from "drizzle-orm";
import { billingCustomers, db, users, type User } from "@/db";
import { sendBillingEmailOnce } from "@/lib/billing/emails";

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
  await db
    .update(billingCustomers)
    .set({ email: row.email, name: row.name })
    .where(eq(billingCustomers.userId, row.id))
    .catch(() => {});
  void sendBillingEmailOnce({
    userId: row.id,
    dedupeKey: `email:welcome:${row.id}`,
    event: { type: "welcome", name: row.name },
  }).catch(() => {});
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

export type AccountSession = {
  id: string;
  current: boolean;
  browser: string;
  platform: string;
  ipAddress: string | null;
  createdAt: string | null;
};

type RawSession = {
  id?: string | null;
  createdAt?: string | Date | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

/** Human-readable browser and platform from a session user agent. */
function describeUserAgent(userAgent?: string | null) {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Unknown browser";
  const platform = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X|Macintosh/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "Unknown device";
  return { browser, platform };
}

/**
 * Sessions signed in to this account, shaped for display. Session tokens are
 * never read or returned — only device, IP and creation metadata.
 */
export const getAccountSessions = cache(async (): Promise<AccountSession[]> => {
  let current: RawSession | null = null;
  try {
    const result = (await auth.getSession({ query: { disableCookieCache: "true" } })) as { data?: { session?: RawSession } } | null;
    current = result?.data?.session ?? null;
  } catch (cause) {
    console.error("[auth] Could not read the current session", cause);
  }

  let userAgent = current?.userAgent ?? null;
  if (!userAgent) {
    try {
      userAgent = (await headers()).get("user-agent");
    } catch {
      userAgent = null;
    }
  }

  const entries: AccountSession[] = [];
  if (current?.id) {
    const { browser, platform } = describeUserAgent(userAgent);
    entries.push({
      id: current.id,
      current: true,
      browser,
      platform,
      ipAddress: current.ipAddress ?? null,
      createdAt: current.createdAt ? new Date(current.createdAt).toISOString() : null,
    });
  }

  try {
    const listResult = (await auth.listSessions()) as { data?: unknown };
    const list = listResult?.data;
    const rows = (Array.isArray(list) ? list : []) as RawSession[];
    for (const row of rows) {
      if (!row?.id || row.id === current?.id) continue;
      const { browser, platform } = describeUserAgent(row.userAgent);
      entries.push({
        id: row.id,
        current: false,
        browser,
        platform,
        ipAddress: row.ipAddress ?? null,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
      });
    }
  } catch (cause) {
    // Listing every session requires a freshly authenticated session. The current
    // one is still accurate, so show it and keep the sign-out-elsewhere action.
    console.warn(
      "[auth] Other sessions unavailable:",
      cause instanceof Error ? cause.message : cause,
    );
  }

  return entries.sort((a, b) => Number(b.current) - Number(a.current));
});

/** The signed-in user (validated against Neon Auth), or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  // Always re-read the upstream session: the signed session_data cookie cache
  // would otherwise keep a revoked session accepted for up to 5 minutes.
  const { data: session } = await auth.getSession({ query: { disableCookieCache: "true" } });
  const user = session?.user;
  // Keep unverified email/password accounts out of the app even if the Auth
  // provider creates a session before the required-verification setting applies.
  // Fail closed: only an explicitly verified session counts as signed in.
  if (!user || user.emailVerified !== true) return null;
  return user;
});

/** True when the platform has suspended this account (users.suspendedAt set). */
export function isSuspendedUser(user: { suspendedAt?: Date | string | null }): boolean {
  return user.suspendedAt != null;
}

/**
 * The signed-in user for public pages. A failed session read must not take a
 * public page down, so a failure only means "no user". Cached per request.
 */
export const getOptionalUser = cache(async (): Promise<AuthUser | null> => {
  try {
    return await getCurrentUser();
  } catch (cause) {
    console.warn(
      "[auth] Session read failed; treating the visitor as signed out:",
      cause instanceof Error ? cause.message : cause,
    );
    return null;
  }
});

/** Signed-in state for public pages, with the same fallback. Cached per request. */
export const getSignedIn = cache(async (): Promise<boolean> => Boolean(await getOptionalUser()));
