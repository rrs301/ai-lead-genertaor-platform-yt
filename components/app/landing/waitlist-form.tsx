"use client";

import { useRef, useState, type FormEvent } from "react";
import { MailCheck, ShieldCheck } from "lucide-react";
import Link from "next/link";
import styles from "@/components/app/landing/stitch-landing.module.css";

export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const inFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const formElement = event.currentTarget;
    setBusy(true);
    setMessage("");
    setError(false);
    const form = new FormData(event.currentTarget);
    let source: "hero" | "waitlist_section" = "waitlist_section";
    try {
      if (window.sessionStorage.getItem("flowmuse_waitlist_source") === "hero") source = "hero";
      window.sessionStorage.removeItem("flowmuse_waitlist_source");
    } catch { /* Storage can be disabled; retain the default source. */ }
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, consent, website: form.get("website"), source }),
      });
      const result = await response.json();
      setMessage(result.message ?? result.error ?? "Please try again.");
      setError(!response.ok);
      if (response.ok) {
        setSubmitted(true);
        setEmail("");
        setConsent(false);
        formElement.reset();
      }
    } catch {
      setMessage("We could not process your signup right now. Please try again.");
      setError(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <div className={styles.waitlistSuccess} role="status" aria-live="polite">
        <span className={styles.waitlistSuccessIcon}><MailCheck size={21} strokeWidth={1.7} aria-hidden="true" /></span>
        <div>
          <p className={styles.waitlistSuccessEyebrow}>NEXT STEP</p>
          <h3>You&apos;re on the list!</h3>
          <p className={styles.waitlistSuccessCopy}>You&apos;re one step closer to discovering the conversations that could grow your business.</p>
          <p className={styles.waitlistSuccessNext}>Check your inbox for a confirmation link if your address still needs verification. Confirm your email to activate early access. If you&apos;ve already confirmed, you&apos;re all set.</p>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.waitlistForm} onSubmit={submit} aria-busy={busy}>
      <label className={styles.srOnly} htmlFor="waitlist-email">Email address</label>
      <div className={styles.waitlistInputRow}>
        <input id="waitlist-email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="Enter your email address" value={email} aria-invalid={error || undefined} aria-describedby="waitlist-feedback" onChange={(event) => { setEmail(event.target.value); setError(false); setMessage(""); }} />
        <button className={styles.waitlistButton} type="submit" disabled={busy}>{busy ? "Joining…" : <>Get early access <span aria-hidden="true">→</span></>}</button>
      </div>
      <label className={styles.waitlistConsent}>
        <input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        <span>I agree to receive FlowMuse launch announcements and early-access updates.</span>
      </label>
      <label className={styles.waitlistHoneypot} aria-hidden="true">Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <p className={styles.waitlistStatus} id="waitlist-feedback" role={error ? "alert" : "status"} aria-live={error ? "assertive" : "polite"} data-error={error || undefined}>{message}</p>
      <p className={styles.waitlistFootnote}><ShieldCheck size={14} strokeWidth={1.7} aria-hidden="true" /><span>No spam. Just meaningful updates about FlowMuse.</span><span className={styles.waitlistFootnoteDivider} aria-hidden="true">·</span><Link href="/privacy">Privacy policy</Link></p>
    </form>
  );
}
