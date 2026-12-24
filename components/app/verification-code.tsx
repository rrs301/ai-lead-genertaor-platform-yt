"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthAlert } from "@/components/app/auth-shell";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import {
  RESEND_COOLDOWN_SECONDS,
  VERIFICATION_CODE_LENGTH,
  isCompleteCode,
  resendLabel,
  sanitizeCode,
  verificationCallbackURL,
} from "@/lib/email-verification";
import { cn } from "@/lib/utils";

type VerificationCodeProps = {
  email: string;
  /** Same-origin path to land on once the address is verified. */
  continueTo: string;
  /** Hand off to the emailed-link fallback; called only after the link is sent. */
  onUseLink: () => void;
  /** Leave for a different address. */
  onBack: () => void;
  backLabel?: string;
};

/** Boxes sized to the auth form's h-12 rhythm, six across without wrapping. */
const slotClass = cn(
  "relative flex size-11 items-center justify-center border border-white/[0.08] bg-[#141517] dark:bg-[#141517]",
  "rounded-xl first:rounded-l-xl last:rounded-r-xl",
  "text-[19px] font-semibold text-white outline-none transition-[border-color,box-shadow]",
  "data-[active=true]:z-10 data-[active=true]:border-[#C3F432]/70 data-[active=true]:ring-0",
  "data-[active=true]:shadow-[0_0_0_3px_rgba(195,244,50,0.13)]",
  "disabled:opacity-60"
);

const actionClass =
  "rounded px-1 py-1 text-[13.5px] font-medium underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-60";

/**
 * Six-digit code entry for email verification.
 *
 * Sends a code on mount, submits itself once the sixth digit lands, and keeps
 * the emailed-link escape hatch one click away for users whose code never
 * arrives.
 */
export function VerificationCode({
  email,
  continueTo,
  onUseLink,
  onBack,
  backLabel = "Use a different email",
}: VerificationCodeProps) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [linkPending, setLinkPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Guards: React 19 StrictMode re-runs effects, and the sixth digit can fire
  // both onChange and a re-render before the first request resolves.
  const sentFor = useRef<string | null>(null);
  const verifyingRef = useRef(false);

  const sendCode = useCallback(async () => {
    setSending(true);
    setError(null);
    try {
      const { error: authError } = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      if (authError) throw new Error(authError.message || "We couldn't send a code. Try again shortly.");
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send a code. Try again shortly.");
    } finally {
      setSending(false);
    }
  }, [email]);

  useEffect(() => {
    if (sentFor.current === email) return;
    sentFor.current = email;
    void sendCode();
  }, [email, sendCode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1_000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const verify = useCallback(
    async (candidate: string) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setVerifying(true);
      setError(null);
      try {
        const { error: authError } = await authClient.emailOtp.verifyEmail({ email, otp: candidate });
        if (authError) throw new Error(authError.message || "That code isn't right. Check it and try again.");
        // The provider sets the session cookie on success, so the next render is
        // already signed in and emailVerified.
        router.replace(continueTo);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "That code isn't right. Check it and try again.");
        setCode("");
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [continueTo, email, router]
  );

  function handleChange(next: string) {
    const clean = sanitizeCode(next);
    setCode(clean);
    if (error) setError(null);
    if (isCompleteCode(clean)) void verify(clean);
  }

  async function sendLink() {
    setLinkPending(true);
    setError(null);
    try {
      const { error: authError } = await authClient.sendVerificationEmail({
        email,
        callbackURL: verificationCallbackURL(continueTo),
      });
      if (authError) throw new Error(authError.message || "We couldn't send a link. Try again shortly.");
      onUseLink();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send a link. Try again shortly.");
    } finally {
      setLinkPending(false);
    }
  }

  const locked = sending || verifying || linkPending;

  return (
    <div className="space-y-4">
      {error && <AuthAlert tone="error">{error}</AuthAlert>}

      <InputOTP
        maxLength={VERIFICATION_CODE_LENGTH}
        value={code}
        onChange={handleChange}
        disabled={locked}
        aria-invalid={Boolean(error) || undefined}
        autoComplete="one-time-code"
        inputMode="numeric"
        aria-label="6-digit verification code"
        containerClassName="relative justify-center"
        className="focus-visible:outline-none"
      >
        <InputOTPGroup className="gap-2">
          {Array.from({ length: VERIFICATION_CODE_LENGTH }, (_, index) => (
            <InputOTPSlot key={index} index={index} className={cn(slotClass, error && "border-red-400/60")} />
          ))}
        </InputOTPGroup>
      </InputOTP>

      <p className="flex h-5 items-center justify-center gap-2 text-center text-[13px] text-white/45" role="status">
        {sending && (
          <>
            <Spinner className="size-3.5" />
            Sending your code…
          </>
        )}
        {!sending && verifying && "Verifying…"}
        {!sending && !verifying && cooldown > 0 && `You can request another code in ${cooldown}s.`}
      </p>

      <div className="flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={cooldown > 0 || locked}
            className={cn(actionClass, "text-[#C3F432] hover:underline disabled:text-white/35")}
          >
            {resendLabel(cooldown)}
          </button>
          <button
            type="button"
            onClick={() => void sendLink()}
            disabled={locked}
            className={cn(actionClass, "text-white/55 hover:text-white hover:underline")}
          >
            {linkPending ? "Sending…" : "Use a link instead"}
          </button>
        </div>

        <button
          type="button"
          onClick={onBack}
          disabled={locked}
          className={cn(actionClass, "text-[13px] text-white/40 hover:text-white/70")}
        >
          {backLabel}
        </button>
      </div>
    </div>
  );
}
