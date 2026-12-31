"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Mail, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  AuthAlert,
  AuthField,
  AuthHeading,
  AuthShell,
  authButtonClass,
  authInputClass,
} from "@/components/app/auth-shell";
import { VerificationCode } from "@/components/app/verification-code";
import { authClient } from "@/lib/auth-client";
import { isValidEmail, normalizeEmail, verificationCallbackURL } from "@/lib/email-verification";

type Stage = "address" | "code" | "link";

/**
 * Standalone recovery route for users who need to verify an address outside
 * the sign-up form — a dead link, a second browser, or a code that never
 * arrived. Starts at the address step so a URL alone cannot trigger a send.
 */
export function VerifyEmailScreen({ continueTo, initialEmail = "" }: { continueTo: string; initialEmail?: string }) {
  const [email, setEmail] = useState(() => normalizeEmail(initialEmail));
  const [stage, setStage] = useState<Stage>("address");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  function addressProblem(): string | null {
    const normalized = normalizeEmail(email);
    if (!normalized) return "Please enter your email address.";
    if (!isValidEmail(normalized)) return "Enter a valid email address.";
    return null;
  }

  /** Validate, remember the address, and hand off to the code step. */
  function startCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = addressProblem();
    if (problem) {
      setFieldError(problem);
      return;
    }
    setFieldError(null);
    setError(null);
    setNotice(null);
    setEmail(normalizeEmail(email));
    setStage("code");
  }

  async function sendLink() {
    if (pending) return;
    const problem = addressProblem();
    if (problem) {
      setStage("address");
      setFieldError(problem);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { error: authError } = await authClient.sendVerificationEmail({
        email: normalizeEmail(email),
        callbackURL: verificationCallbackURL(continueTo),
      });
      if (authError) throw new Error(authError.message || "We couldn't send a link. Try again shortly.");
      setEmail(normalizeEmail(email));
      setNotice("Check your inbox for a verification link before continuing.");
      setStage("link");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send a link. Try again shortly.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell>
      {stage === "code" ? (
        <AuthHeading
          title="Enter your code"
          description={
            <>
              We sent a 6-digit code to <span className="font-medium text-white/80">{email}</span>. Enter it below to
              finish verifying.
            </>
          }
        />
      ) : stage === "link" ? (
        <AuthHeading
          title="Check your inbox"
          description={
            <>
              We sent a verification link to <span className="font-medium text-white/80">{email}</span>. Open it to
              finish verifying.
            </>
          }
        />
      ) : (
        <AuthHeading
          title="Verify your email"
          description="Enter your address and we’ll send a 6-digit code to confirm it’s yours."
        />
      )}

      <div className="mt-7">
        {stage === "code" ? (
          <VerificationCode
            key={email}
            email={email}
            continueTo={continueTo}
            onUseLink={() => {
              setNotice("Check your inbox for a verification link before continuing.");
              setError(null);
              setStage("link");
            }}
            onBack={() => {
              setNotice(null);
              setError(null);
              setStage("address");
            }}
            backLabel="Use a different email"
          />
        ) : stage === "link" ? (
          <div className="space-y-4">
            <div className="flex size-12 items-center justify-center rounded-2xl border border-[#C3F432]/20 bg-[#C3F432]/[0.08]">
              <MailCheck className="size-5 text-[#C3F432]" aria-hidden="true" />
            </div>

            {notice && <AuthAlert tone="success">{notice}</AuthAlert>}
            {error && <AuthAlert tone="error">{error}</AuthAlert>}

            <Button type="button" onClick={() => void sendLink()} disabled={pending} className={authButtonClass}>
              {pending ? <Spinner /> : <Mail className="size-4" aria-hidden="true" />}
              {pending ? "Sending…" : "Resend verification link"}
            </Button>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setStage("code");
              }}
              className="w-full cursor-pointer rounded-lg py-2 text-center text-[13px] text-white/55 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              Use a code instead
            </button>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setFieldError(null);
                setStage("address");
              }}
              className="w-full cursor-pointer rounded-lg py-2 text-center text-[13px] text-white/40 transition-colors hover:text-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              Use a different email
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={startCode} noValidate className="space-y-4">
              <AuthField id="email" label="Email" icon={Mail} error={fieldError}>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@company.com"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                  aria-invalid={fieldError ? true : undefined}
                  aria-describedby={fieldError ? "email-error" : undefined}
                  className={authInputClass}
                />
              </AuthField>

              {error && <AuthAlert tone="error">{error}</AuthAlert>}

              <Button type="submit" className={authButtonClass}>
                Send code
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Button>
            </form>

            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => void sendLink()}
                disabled={pending}
                className="rounded text-[13.5px] font-medium text-white/55 underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-60"
              >
                {pending ? "Sending…" : "Use a link instead"}
              </button>
            </div>
          </>
        )}
      </div>
    </AuthShell>
  );
}
