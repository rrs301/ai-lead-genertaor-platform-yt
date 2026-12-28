"use client";

import { DatabuddyProvider } from "@databuddy/sdk/react";
import { useSyncExternalStore, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { getConsentSnapshot, subscribeConsent } from "@/lib/consent";

/**
 * Mounts Databuddy once in the root layout.
 *
 * Pageviews, Web Vitals, error and outgoing-link autocapture are cookieless
 * and anonymous, so they run for every visitor. Attaching the signed-in user
 * to the visitor's profile is different: it links activity to a real person,
 * so it waits for the analytics consent choice — the same flag that already
 * gates Sentry session replay. `null` while consent is missing or nobody is
 * signed in; the provider then keeps the profile cleared.
 *
 * The session comes from Neon Auth's React client and consent from the shared
 * cookie store, so a sign-in, a sign-out and a consent change each re-identify
 * without a page reload.
 */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = authClient.useSession();
  // `undefined` until the client store hydrates; the server render agrees with
  // the hydrated render, so nothing about identity can flash during SSR.
  const stored = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => undefined);

  const user = session?.user;
  const identified = stored?.analytics === true && user != null;

  return (
    <DatabuddyProvider
      clientId={process.env.NEXT_PUBLIC_DATABUDDY_CLIENT_ID}
      autocapture={{ webVitals: true, errors: true, outgoingLinks: true }}
      skipPaths={["/admin/**"]}
      user={identified && user ? { id: user.id, traits: { email: user.email, name: user.name } } : null}
      userPending={isPending}
    >
      {children}
    </DatabuddyProvider>
  );
}
