"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  OPEN_CONSENT_EVENT,
  getConsentSnapshot,
  recordConsent,
  subscribeConsent,
  writeConsent,
} from "@/lib/consent";

type ReplayHandle = { start?: () => void; stop?: () => void };

/**
 * Session replay is decided at page load in `instrumentation-client.ts`. When
 * the visitor changes their mind without reloading, the replay integration has
 * to be started or stopped here. A missing export is not an error: the next
 * page load applies the stored choice anyway.
 */
async function applyReplayConsent(analytics: boolean) {
  try {
    const sentry = (await import("@sentry/nextjs")) as unknown as {
      getReplay?: () => ReplayHandle | null;
    };
    const replay = typeof sentry.getReplay === "function" ? sentry.getReplay() : null;
    if (!replay) return;
    if (analytics) replay.start?.();
    else replay.stop?.();
  } catch {
    // Sentry is optional; consent has already been recorded either way.
  }
}

/**
 * Cookie consent card — a floating card in the bottom-right corner.
 *
 * Mounted once in the root layout, so it is present on marketing pages, the
 * sign-in screens and the app alike. Until a choice is recorded the visitor
 * gets no non-essential storage, and Reject sits in the same row, at the same
 * size, as Accept — a consent prompt that only offers a way to say yes is not
 * consent. Customize opens the preferences dialog.
 *
 * Consent itself lives in an external cookie store read through
 * `useSyncExternalStore`, so the server render, the hydrated render and every
 * later change agree without copying the value into component state.
 */
export function CookieConsent() {
  // `undefined` means the client store has not hydrated yet. The server always
  // renders nothing for the banner, so a visitor with a saved choice never sees
  // it flash in and close on every page load.
  const stored = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => undefined);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [draftAnalytics, setDraftAnalytics] = useState(false);

  const hydrated = stored !== undefined;
  const decided = stored !== null && stored !== undefined;
  const analytics = stored?.analytics ?? false;

  useEffect(() => {
    const open = () => {
      setDraftAnalytics(getConsentSnapshot()?.analytics ?? false);
      setPrefsOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  const save = useCallback((nextAnalytics: boolean) => {
    writeConsent(recordConsent(nextAnalytics));
    setPrefsOpen(false);
    void applyReplayConsent(nextAnalytics);
  }, []);

  if (!hydrated) return null;
  if (decided && !prefsOpen) return null;

  return (
    <>
      {!prefsOpen && (
        <div
          role="region"
          aria-label="Cookie consent"
          className="animate-rise fixed right-4 bottom-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-border/70 bg-card p-5 shadow-2xl shadow-black/40"
        >
          <p className="text-sm font-semibold text-foreground">We use cookies</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            We use strictly necessary cookies to keep you signed in and remember your workspace.
            With your permission we also use error monitoring and session replay to catch and fix
            problems. Read our{" "}
            <a
              href="/cookies"
              className="font-semibold text-foreground underline-offset-4 hover:underline"
            >
              Cookie Policy
            </a>
            .
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="h-10 flex-1 border-border-strong"
              onClick={() => {
                setDraftAnalytics(analytics);
                setPrefsOpen(true);
              }}
            >
              Customize
            </Button>
            <Button variant="outline" className="h-10 flex-1 border-border-strong" onClick={() => save(false)}>
              Reject
            </Button>
            <Button className="h-10 flex-1" onClick={() => save(true)}>
              Accept all
            </Button>
          </div>
        </div>
      )}

      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogTitle>Cookie preferences</DialogTitle>
          <DialogDescription>
            Choose which cookies Flowmuse may use. Strictly necessary cookies cannot be switched off
            because the site does not work without them. Your choice is stored for 180 days and can
            be changed at any time from the Cookie settings link in the footer.
          </DialogDescription>

          <div className="space-y-4 py-2">
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 p-4">
              <div className="space-y-1">
                <Label htmlFor="consent-essential" className="text-sm font-medium">
                  Strictly necessary
                </Label>
                <p className="text-sm text-muted-foreground">
                  Sign-in session, active workspace and business, sidebar layout, and your cookie
                  choice itself.
                </p>
              </div>
              <Switch id="consent-essential" checked disabled aria-label="Always on" />
            </div>

            <div className="flex items-start justify-between gap-4 rounded-lg border border-border/60 p-4">
              <div className="space-y-1">
                <Label htmlFor="consent-analytics" className="text-sm font-medium">
                  Error monitoring and session replay
                </Label>
                <p className="text-sm text-muted-foreground">
                  Sentry performance traces, error reports and sampled session replays, used to find
                  and fix failures. Text and inputs are masked in replays.
                </p>
              </div>
              <Switch
                id="consent-analytics"
                checked={draftAnalytics}
                onCheckedChange={setDraftAnalytics}
                aria-label="Error monitoring and session replay"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPrefsOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => save(draftAnalytics)}>Save preferences</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
