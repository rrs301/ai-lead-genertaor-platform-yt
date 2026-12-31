"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Lock, Mail, MailCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { PasswordInput } from "@/components/app/password-input";
import {
  AuthAlert,
  AuthField,
  AuthHeading,
  AuthLoadState,
  AuthShell,
  authButtonClass,
  authInputClass,
} from "@/components/app/auth-shell";
import { authClient } from "@/lib/auth-client";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function BackToSignIn() {
  return (
    <Link
      href="/sign-in"
      className="mb-6 inline-flex items-center gap-1.5 rounded-lg text-[13px] text-white/45 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
    >
      <ArrowLeft className="size-3.5" aria-hidden="true" />
      Back to sign in
    </Link>
  );
}

export function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setFieldError("Please enter your email address.");
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    setFieldError(null);
    setPending(true);
    try {
      const { error: authError } = await authClient.requestPasswordReset({
        email: trimmed,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (authError) throw new Error(authError.message || "Could not request a reset link.");
      // Keep the response generic so this page does not reveal whether an account exists.
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request a reset link.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell>
      <BackToSignIn />
      <AuthHeading
        title={sent ? "Check your inbox" : "Reset your password"}
        description={
          sent
            ? "If an account uses that address, a reset link is on its way."
            : "Enter your account email and we’ll send a password reset link."
        }
      />

      <div className="mt-7">
        {sent ? (
          <div className="space-y-4">
            <div className="flex size-12 items-center justify-center rounded-2xl border border-[#C3F432]/20 bg-[#C3F432]/[0.08]">
              <MailCheck className="size-5 text-[#C3F432]" aria-hidden="true" />
            </div>
            <AuthAlert tone="success">
              If an account uses that address, a reset link is on its way. Check your inbox and spam folder.
            </AuthAlert>
            <Link href="/sign-in" className={`${authButtonClass} inline-flex items-center justify-center`}>
              Back to sign in
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setSent(false);
                setError(null);
              }}
              className="w-full cursor-pointer rounded-lg py-2 text-center text-[13px] text-white/45 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              Use a different email
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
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

            <Button type="submit" disabled={pending} aria-busy={pending || undefined} className={authButtonClass}>
              {pending ? <Spinner /> : null}
              {pending ? "Sending…" : "Send reset link"}
              {!pending && <ArrowRight className="size-4" aria-hidden="true" />}
            </Button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}

export function ResetPasswordScreen() {
  return (
    <Suspense
      fallback={
        <AuthShell>
          <BackToSignIn />
          <AuthHeading title="Choose a new password" description="Checking your secure reset link." />
          <div className="mt-7">
            <AuthLoadState>Loading your secure reset link…</AuthLoadState>
          </div>
        </AuthShell>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirmPassword?: string }>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");

    const nextErrors: { password?: string; confirmPassword?: string } = {};
    if (!password) nextErrors.password = "Enter a new password.";
    else if (password.length < 8) nextErrors.password = "Password must be at least 8 characters.";
    if (!confirmPassword) nextErrors.confirmPassword = "Confirm your new password.";
    else if (password && password !== confirmPassword) nextErrors.confirmPassword = "Passwords do not match.";
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

    if (!token) {
      setError("This reset link is invalid or has expired. Request a new one.");
      return;
    }

    setPending(true);
    try {
      const { error: authError } = await authClient.resetPassword({ newPassword: password, token });
      if (authError) throw new Error(authError.message || "This reset link is invalid or has expired.");
      setComplete(true);
      setTimeout(() => router.replace("/sign-in"), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell>
      <BackToSignIn />
      <AuthHeading title="Choose a new password" description="Use at least 8 characters for your new password." />

      <div className="mt-7">
        {complete ? (
          <div className="space-y-4">
            <div className="flex size-12 items-center justify-center rounded-2xl border border-[#C3F432]/20 bg-[#C3F432]/[0.08]">
              <ShieldCheck className="size-5 text-[#C3F432]" aria-hidden="true" />
            </div>
            <AuthAlert tone="success">Password updated. Taking you to sign in…</AuthAlert>
            <Link href="/sign-in" className={`${authButtonClass} inline-flex items-center justify-center`}>
              Continue to sign in
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        ) : !token ? (
          <div className="space-y-4">
            <AuthAlert tone="error">This reset link is invalid or has expired. Request a new one.</AuthAlert>
            <Link href="/forgot-password" className={`${authButtonClass} inline-flex items-center justify-center`}>
              Request another link
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
            <AuthField id="password" label="New password" icon={Lock} hint="At least 8 characters" error={fieldErrors.password}>
              <PasswordInput
                id="password"
                name="password"
                placeholder="New password"
                autoComplete="new-password"
                minLength={8}
                invalid={Boolean(fieldErrors.password)}
                describedBy={fieldErrors.password ? "password-error" : undefined}
                className={authInputClass}
              />
            </AuthField>

            <AuthField id="confirmPassword" label="Confirm password" icon={Lock} error={fieldErrors.confirmPassword}>
              <PasswordInput
                id="confirmPassword"
                name="confirmPassword"
                placeholder="Repeat your new password"
                autoComplete="new-password"
                minLength={8}
                invalid={Boolean(fieldErrors.confirmPassword)}
                describedBy={fieldErrors.confirmPassword ? "confirmPassword-error" : undefined}
                className={authInputClass}
              />
            </AuthField>

            {error && <AuthAlert tone="error">{error}</AuthAlert>}

            <Button type="submit" disabled={pending} aria-busy={pending || undefined} className={authButtonClass}>
              {pending ? <Spinner /> : null}
              {pending ? "Updating password…" : "Update password"}
              {!pending && <ArrowRight className="size-4" aria-hidden="true" />}
            </Button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
