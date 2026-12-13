"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { useTheme } from "next-themes";
import { useLeadRun } from "@/components/app/lead-run-provider";

type FeedbackDialog = Awaited<
  ReturnType<NonNullable<ReturnType<typeof Sentry.getFeedback>>["createForm"]>
>;

// Auto-prompt timing. Ask once after a minute of use, then stay quiet for a while so
// the form never turns into a nag. The run-completion prompt shares the same markers,
// so the two triggers never ask twice.
const PROMPT_DELAY_MS = 60_000;
const PROMPT_RETRY_MS = 20_000;
const PROMPT_COOLDOWN_MS = 90 * 24 * 60 * 60 * 1000;
const SUBMITTED_COOLDOWN_MS = 365 * 24 * 60 * 60 * 1000;
const PROMPTED_AT_KEY = "flowmuse.feedback.promptedAt";
const SUBMITTED_AT_KEY = "flowmuse.feedback.submittedAt";

// After a successful run, give the "Done" summary a moment before asking.
const RUN_PROMPT_DELAY_MS = 5_000;
const RUN_PROMPT_RETRY_MS = 3_000;
const RUN_PROMPT_GIVE_UP_MS = 120_000;

let dialog: FeedbackDialog | null = null;
let creating: Promise<FeedbackDialog> | null = null;
let prompting = false;

function readTimestamp(key: string): number {
  try {
    return Number(window.localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string, value: number) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Storage can be blocked; the prompt then just behaves as if never shown.
  }
}

/** True when nothing has been asked recently and nobody has answered yet. */
function dueForPrompt(): boolean {
  const now = Date.now();
  if (now - readTimestamp(SUBMITTED_AT_KEY) < SUBMITTED_COOLDOWN_MS) return false;
  return now - readTimestamp(PROMPTED_AT_KEY) >= PROMPT_COOLDOWN_MS;
}

/** Avoid interrupting: hidden tab, typing, or any app modal already open. */
function promptBlocked(): boolean {
  if (document.visibilityState !== "visible") return true;
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    if (active.isContentEditable) return true;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return true;
  }
  // The Sentry dialog lives in a shadow root, so this only sees app modals.
  return Boolean(
    document.querySelector('dialog[open], [data-slot="dialog-content"][data-open], [role="dialog"][data-open]')
  );
}

/**
 * Opens Sentry's feedback form. The dialog is created once and reused, so
 * repeated clicks reuse the same shadow-DOM host.
 *
 * Returns `false` when Sentry monitoring is not configured, which lets callers
 * stay silent instead of opening an empty dialog.
 */
export async function openFeedback(): Promise<boolean> {
  const feedback = Sentry.getFeedback();
  if (!feedback) return false;

  try {
    if (!dialog) {
      creating ??= feedback.createForm({
        // An answered form should not be asked again for a long time.
        onFormSubmitted: () => writeTimestamp(SUBMITTED_AT_KEY, Date.now()),
      });
      const created = await creating;
      created.appendToDom();
      dialog = created;
    }
    dialog.open();
    return true;
  } catch (cause) {
    console.error("[feedback] Could not open the Sentry feedback form", cause);
    return false;
  } finally {
    creating = null;
  }
}

/**
 * Shows the form only while it is due and the page is free, then records that we
 * asked. Both triggers go through here so they can never both pop the form.
 */
async function tryPrompt(): Promise<boolean> {
  if (prompting || !dueForPrompt() || promptBlocked()) return false;
  prompting = true;
  try {
    const opened = await openFeedback();
    if (opened) writeTimestamp(PROMPTED_AT_KEY, Date.now());
    return opened;
  } finally {
    prompting = false;
  }
}

/**
 * Keeps the Sentry feedback form's light/dark theme in sync with the app theme.
 * Renders nothing.
 */
export function SentryFeedbackProvider() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    Sentry.getFeedback()?.setTheme(resolvedTheme);
  }, [resolvedTheme]);

  return null;
}

/**
 * Opens the feedback form on a timer instead of waiting for someone to find the
 * Feedback button. It waits a minute, never interrupts typing or another modal,
 * and records when it last asked so it stays out of the way afterwards.
 * Renders nothing.
 */
export function FeedbackAutoPrompt({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;

    const attempt = async () => {
      if (cancelled || !dueForPrompt()) return;
      if (!(await tryPrompt())) timer = setTimeout(attempt, PROMPT_RETRY_MS);
    };

    timer = setTimeout(attempt, PROMPT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled]);

  return null;
}

/**
 * Asks for feedback right after a lead run succeeds — the moment the product has
 * just done its main job. Waits for the run summary to land, retries while the
 * page is busy, and shares the cooldown with the timed prompt.
 * Renders nothing.
 */
export function FeedbackRunPrompt({ enabled }: { enabled: boolean }) {
  const { lastCompletedRun } = useLeadRun();
  const runId = lastCompletedRun?.id ?? null;

  useEffect(() => {
    if (!enabled || !runId) return;

    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const giveUpAt = Date.now() + RUN_PROMPT_GIVE_UP_MS;

    const attempt = async () => {
      if (cancelled || !dueForPrompt()) return;
      if (Date.now() > giveUpAt) return;
      if (!(await tryPrompt())) timer = setTimeout(attempt, RUN_PROMPT_RETRY_MS);
    };

    timer = setTimeout(attempt, RUN_PROMPT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, runId]);

  return null;
}
