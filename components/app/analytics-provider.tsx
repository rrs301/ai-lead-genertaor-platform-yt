"use client";

import { DatabuddyProvider, group } from "@databuddy/sdk/react";
import { useEffect, useSyncExternalStore, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { getConsentSnapshot, subscribeConsent } from "@/lib/consent";

/** What /api/workspace/context returns; nulls while signed out. */
type WorkspaceContext = {
  workspace: { id: string; name: string } | null;
  signature: string | null;
};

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
 *
 * Session replay rides the same store: `replay` flips with the analytics
 * consent choice (the flag that already starts Sentry replay), and the SDK
 * re-runs its init when `replay` changes, so Accept starts the recorder and
 * Reject stops it without a reload. Recording keeps the SDK's defaults —
 * page text masked, typed input always masked — and `maskPaths` hides the
 * invite token that sits in the /invite/[token] path of recorded URLs.
 *
 * Accounts: the active workspace id sits behind an httpOnly cookie, so it is
 * fetched (consent-gated, with the user) from /api/workspace/context. Until
 * it resolves, `groups` stays `undefined` — not `null` — so the tracker does
 * not clear a membership it simply has not seen yet. The account is named
 * from the browser with group(); billing traits come from the server.
 */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = authClient.useSession();
  // `undefined` until the client store hydrates; the server render agrees with
  // the hydrated render, so nothing about identity can flash during SSR.
  const stored = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => undefined);

  const user = session?.user;
  const userId = user?.id;
  const identified = stored?.analytics === true && user != null;

  // Keyed by user id so a sign-out or an account switch can never reuse the
  // previous context: a mismatch counts as "not loaded yet". All writes happen
  // in fetch callbacks, never synchronously in the effect body.
  const [entry, setEntry] = useState<{ userId: string; data: WorkspaceContext | null } | null>(null);
  useEffect(() => {
    if (!identified || !userId) return;
    let cancelled = false;
    fetch("/api/workspace/context")
      .then((response) => (response.ok ? (response.json() as Promise<WorkspaceContext>) : null))
      .then((data) => {
        if (!cancelled) setEntry({ userId, data });
      })
      .catch(() => {
        if (!cancelled) setEntry({ userId, data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [identified, userId]);

  // A context counts only for the user it was fetched for: a sign-out or an
  // account switch falls back to "not loaded yet" without any render-time
  // setState. A failed fetch lands as `data: null` — identify then runs
  // unsigned and groups clear, the same as being signed out.
  const freshEntry = entry && user && entry.userId === user.id ? entry : null;
  const context = freshEntry?.data ?? null;
  const contextPending = identified && freshEntry == null;

  // Name the account once the workspace is known. group() applies consent
  // internally, but the effect is gated anyway so nothing is queued pre-consent.
  const workspaceId = context?.workspace?.id;
  const workspaceName = context?.workspace?.name;
  useEffect(() => {
    if (!identified || !workspaceId) return;
    group("workspace", workspaceId, workspaceName ? { name: workspaceName } : undefined);
  }, [identified, workspaceId, workspaceName]);

  // Hold identify until the context (and with it the verified-identify
  // signature) has arrived, so a signed-in user is never identified unsigned.
  const userPending = isPending || (identified && contextPending);
  const signature = context?.signature;

  return (
    <DatabuddyProvider
      clientId={process.env.NEXT_PUBLIC_DATABUDDY_CLIENT_ID}
      autocapture={{ webVitals: true, errors: true, outgoingLinks: true }}
      skipPaths={["/admin/**"]}
      maskPaths={["/invite/*"]}
      replay={stored?.analytics === true}
      user={
        identified && user
          ? {
              id: user.id,
              traits: { email: user.email, name: user.name },
              ...(signature ? { signature } : {}),
            }
          : null
      }
      userPending={userPending}
      groups={{
        workspace: identified ? (contextPending ? undefined : (workspaceId ?? null)) : null,
      }}
    >
      {children}
    </DatabuddyProvider>
  );
}
