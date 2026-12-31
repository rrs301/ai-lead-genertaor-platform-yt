"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Lock, Mail, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { PasswordInput } from "@/components/app/password-input";
import {
  AuthAlert,
  AuthField,
  AuthHeading,
  AuthShell,
  GoogleMark,
  authButtonClass,
  authInputClass,
} from "@/components/app/auth-shell";
import { track } from "@databuddy/sdk";
import { VerificationCode } from "@/components/app/verification-code";
import { authClient } from "@/lib/auth-client";
import { safeContinuePath } from "@/lib/safe-continue";
import { cn } from "@/lib/utils";

const googleErrorMessage = "Google sign-in did not finish. Please try again.";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// A Google sign-up only becomes a real account after the OAuth callback, so
// remember the intent here and report it once the session comes back. Storage
// can be blocked; the analytics event is then simply skipped, never the login.
const SIGNUP_PENDING_KEY = "flowmuse_signup_pending";

function beginPendingSignup() {
  try {
    window.sessionStorage.setItem(SIGNUP_PENDING_KEY, "1");
  } catch {
    // Storage disabled: no signup event for Google, sign-in still works.
  }
}

function consumePendingSignup() {
  try {
    const pending = window.sessionStorage.getItem(SIGNUP_PENDING_KEY);
    if (pending) window.sessionStorage.removeItem(SIGNUP_PENDING_KEY);
    return Boolean(pending);
  } catch {
    return false;
  }
}

type FieldErrors = { name?: string; email?: string; password?: string };

function getAppOrigin() {
  if (typeof window === "undefined") return "";
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

export function AuthScreen({ mode, continueTo = "/dashboard" }: { mode: "sign-in" | "sign-up"; continueTo?: string }) {
  const isSignUp = mode === "sign-up";
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  // "code" is the default path; "link" is the escape hatch for users whose code
  // never arrives, and it reuses the inbox state this screen already had.
  const [verifyMethod, setVerifyMethod] = useState<"code" | "link">("code");
  const [pending, setPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const safeContinueTo = safeContinuePath(continueTo);
  const callbackUrl = () => `${getAppOrigin()}${safeContinueTo}`;

  // Use one canonical origin for OAuth. Neon Auth trusts localhost in dev, but
  // 127.0.0.1 is a different origin and can be rejected during the callback.
  useEffect(() => {
    const appOrigin = getAppOrigin();
    if (!appOrigin || window.location.origin === appOrigin) return;
    const nextUrl = new URL(`${window.location.pathname}${window.location.search}${window.location.hash}`, appOrigin);
    window.location.replace(nextUrl.toString());
  }, []);

  // A social sign-in returns here with `neon_auth_session_verifier` in the URL.
  // The verifier must be exchanged for a session by calling getSession(); without
  // this the browser stays signed out and the verifier is never consumed.
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const returning = params.has("neon_auth_session_verifier");

    const clearVerifier = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("neon_auth_session_verifier");
      window.history.replaceState(window.history.state, "", url.toString());
    };

    const checkSession = async () => {
      try {
        // One retry covers a cold Neon Auth instance that times out on first wake.
        let result = await authClient.getSession();
        if (!result?.data?.user && returning) {
          await new Promise((resolve) => setTimeout(resolve, 1_200));
          result = await authClient.getSession();
        }
        if (cancelled) return;
        if (result?.data?.user) {
          // The OAuth callback is the moment a Google sign-up completes.
          if (consumePendingSignup()) track("signup_completed", { method: "google" });
          router.replace(safeContinueTo);
          router.refresh();
          return;
        }
        if (returning) {
          setError(googleErrorMessage);
          clearVerifier();
        }
      } catch (err) {
        if (cancelled) return;
        if (returning) {
          // Raw HTTP status text is not useful to the user; use the plain message.
          const message = err instanceof Error ? err.message : "";
          setError(!message || /^HTTP \d{3}/.test(message) ? googleErrorMessage : message);
          clearVerifier();
        }
      }
    };

    void checkSession();
    return () => {
      cancelled = true;
    };
  }, [router, safeContinueTo]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || googlePending) return;
    setError(null);
    setNotice(null);
    const formData = new FormData(e.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    const nextErrors: FieldErrors = {};
    if (isSignUp && !name) nextErrors.name = "Please enter your name.";
    if (!email) nextErrors.email = "Please enter your email address.";
    else if (!EMAIL_PATTERN.test(email)) nextErrors.email = "Enter a valid email address.";
    if (!password) nextErrors.password = isSignUp ? "Please create a password." : "Please enter your password.";
    else if (isSignUp && password.length < 8) nextErrors.password = "Password must be at least 8 characters.";
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

    setPending(true);
    try {
      const result = isSignUp
        ? await authClient.signUp.email({ name, email, password, callbackURL: callbackUrl() })
        : await authClient.signIn.email({ email, password, callbackURL: callbackUrl() });

      if (result.error) {
        setError(result.error.message || (isSignUp ? "Could not create your account." : "Could not sign you in."));
        return;
      }

      // The account exists from this point, verified or not.
      if (isSignUp && result.data?.user) track("signup_completed", { method: "email" });

      if (result.data?.user && !result.data.user.emailVerified) {
        if (!isSignUp) await authClient.signOut().catch(() => {});
        setVerificationEmail(email);
        setVerifyMethod("code");
        setNotice("Check your inbox for a verification link before continuing.");
        return;
      }

      router.replace(safeContinueTo);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setPending(false);
    }
  }

  async function resendVerification() {
    if (!verificationEmail || resendPending) return;
    setResendPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await authClient.sendVerificationEmail({
        email: verificationEmail,
        callbackURL: callbackUrl(),
      });
      if (result.error) throw new Error(result.error.message || "Could not resend the verification email.");
      setNotice("A new verification link has been sent. Check your inbox.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend the verification email.");
    } finally {
      setResendPending(false);
    }
  }

  async function handleGoogleSignIn() {
    if (pending || googlePending) return;
    const appOrigin = getAppOrigin();
    if (appOrigin && window.location.origin !== appOrigin) {
      window.location.replace(new URL(`${window.location.pathname}${window.location.search}${window.location.hash}`, appOrigin).toString());
      return;
    }
    setError(null);
    setGooglePending(true);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        // Return to the sign-in page so it can exchange the session verifier,
        // then continue to the original page.
        callbackURL: `${appOrigin || getAppOrigin()}/sign-in?next=${encodeURIComponent(safeContinueTo)}`,
      });
      if (result?.error) {
        setError(result.error.message || "Google sign-in failed.");
        setGooglePending(false);
      } else if (isSignUp) {
        // The browser is about to leave for Google; report the signup when
        // the callback brings the new session back.
        beginPendingSignup();
      } else {
        // Signing in instead: drop any signup intent left by an abandoned
        // attempt so this session is not later reported as a signup.
        consumePendingSignup();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
      setGooglePending(false);
    }
  }

  const isVerifying = Boolean(verificationEmail);
  const modeHref = (target: "sign-in" | "sign-up") =>
    safeContinueTo === "/dashboard" ? `/${target}` : `/${target}?next=${encodeURIComponent(safeContinueTo)}`;

  const tabClass = (active: boolean) =>
    cn(
      "rounded-full px-4 py-2 text-center text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50",
      active
        ? "bg-[#C3F432] font-semibold text-black shadow-[0_4px_16px_-8px_rgba(195,244,50,0.75)]"
        : "font-medium text-white/55 hover:text-white"
    );

  return (
    <AuthShell>
      <nav
        aria-label="Authentication mode"
        className="mb-7 grid w-full max-w-[280px] grid-cols-2 rounded-full bg-white/[0.045] p-1"
      >
        <Link href={modeHref("sign-in")} aria-current={!isSignUp ? "page" : undefined} className={tabClass(!isSignUp)}>
          Sign in
        </Link>
        <Link href={modeHref("sign-up")} aria-current={isSignUp ? "page" : undefined} className={tabClass(isSignUp)}>
          Create account
        </Link>
      </nav>

      {verificationEmail && verifyMethod === "code" ? (
        <AuthHeading
          title="Enter your code"
          description={
            <>
              We sent a 6-digit code to <span className="font-medium text-white/80">{verificationEmail}</span>. Enter it
              below to finish signing in.
            </>
          }
        />
      ) : isVerifying ? (
        <AuthHeading
          title="Check your inbox"
          description={
            <>
              We sent a verification link to <span className="font-medium text-white/80">{verificationEmail}</span>. Open it to finish signing in.
            </>
          }
        />
      ) : (
        <AuthHeading
          title={isSignUp ? "Create your account" : "Welcome back"}
          description={
            isSignUp
              ? "Start finding people who already need what you sell. Free plan, no card required."
              : "Sign in to see what Flowmuse found for you."
          }
        />
      )}

      {verificationEmail && verifyMethod === "code" ? (
        <div className="mt-7" key="verifying-code">
          <VerificationCode
            key={verificationEmail}
            email={verificationEmail}
            continueTo={safeContinueTo}
            onUseLink={() => {
              setVerifyMethod("link");
              setNotice("Check your inbox for a verification link before continuing.");
              setError(null);
            }}
            onBack={() => {
              setVerificationEmail(null);
              setNotice(null);
              setError(null);
              setVerifyMethod("code");
            }}
          />
        </div>
      ) : isVerifying ? (
        <div className="mt-7 space-y-4" key="verifying">
          <div className="flex size-12 items-center justify-center rounded-2xl border border-[#C3F432]/20 bg-[#C3F432]/[0.08]">
            <Mail className="size-5 text-[#C3F432]" aria-hidden="true" />
          </div>

          {notice && <AuthAlert tone="success">{notice}</AuthAlert>}
          {error && <AuthAlert tone="error">{error}</AuthAlert>}

          <Button type="button" onClick={resendVerification} disabled={resendPending} className={authButtonClass}>
            {resendPending ? <Spinner /> : <Mail className="size-4" aria-hidden="true" />}
            {resendPending ? "Sending…" : "Resend verification link"}
          </Button>

          <button
            type="button"
            onClick={() => {
              setVerifyMethod("code");
              setNotice(null);
              setError(null);
            }}
            className="w-full cursor-pointer rounded-lg py-2 text-center text-[13px] text-white/55 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
          >
            Use a code instead
          </button>

          <button
            type="button"
            onClick={() => {
              setVerificationEmail(null);
              setNotice(null);
              setError(null);
            }}
            className="w-full cursor-pointer rounded-lg py-2 text-center text-[13px] text-white/45 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
          >
            Use a different email
          </button>

          <p className="text-center text-[13.5px]">
            <Link
              href="/sign-in"
              className="inline-flex items-center gap-1.5 rounded font-medium text-[#C3F432] underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to sign in
            </Link>
          </p>
        </div>
      ) : (
        <div className="mt-7" key={mode}>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={pending || googlePending}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-white/[0.12] bg-white/[0.02] px-5 text-[15px] font-medium text-white transition-colors hover:border-white/25 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50 disabled:pointer-events-none disabled:opacity-60"
          >
            {googlePending ? <Spinner className="size-5 text-white/70" /> : <GoogleMark className="size-5" />}
            <span>{googlePending ? "Connecting to Google…" : "Continue with Google"}</span>
          </button>

          <div className="my-6 flex items-center gap-3 text-[12.5px] text-white/40">
            <span className="h-px flex-1 bg-white/[0.08]" aria-hidden="true" />
            or continue with email
            <span className="h-px flex-1 bg-white/[0.08]" aria-hidden="true" />
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {isSignUp && (
              <AuthField id="name" label="Full name" icon={User} error={fieldErrors.name}>
                <Input
                  id="name"
                  name="name"
                  placeholder="Ada Lovelace"
                  autoComplete="name"
                  aria-invalid={fieldErrors.name ? true : undefined}
                  aria-describedby={fieldErrors.name ? "name-error" : undefined}
                  className={authInputClass}
                />
              </AuthField>
            )}

            <AuthField id="email" label="Email" icon={Mail} error={fieldErrors.email}>
              <Input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                placeholder="you@company.com"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={fieldErrors.email ? "email-error" : undefined}
                className={authInputClass}
              />
            </AuthField>

            <AuthField
              id="password"
              label="Password"
              icon={Lock}
              hint={isSignUp ? "At least 8 characters" : undefined}
              error={fieldErrors.password}
            >
              <PasswordInput
                id="password"
                name="password"
                placeholder={isSignUp ? "Create a password" : "Your password"}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                minLength={isSignUp ? 8 : undefined}
                invalid={Boolean(fieldErrors.password)}
                describedBy={fieldErrors.password ? "password-error" : undefined}
                className={authInputClass}
              />
            </AuthField>

            {!isSignUp && (
              <div className="-mt-1 flex justify-end">
                <Link
                  href="/forgot-password"
                  className="rounded text-[13px] font-medium text-[#C3F432] underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
                >
                  Forgot password?
                </Link>
              </div>
            )}

            {error && <AuthAlert tone="error">{error}</AuthAlert>}

            <Button type="submit" disabled={pending || googlePending} aria-busy={pending || undefined} className={authButtonClass}>
              {pending ? <Spinner /> : null}
              {pending ? (isSignUp ? "Creating account…" : "Signing in…") : isSignUp ? "Create account" : "Sign in"}
              {!pending && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
            </Button>
          </form>

          <p className="mt-7 text-center text-[13.5px] text-white/45">
            {isSignUp ? "Already have a Flowmuse account? " : "New to Flowmuse? "}
            <Link
              href={modeHref(isSignUp ? "sign-in" : "sign-up")}
              className="rounded font-medium text-[#C3F432] underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C3F432]/50"
            >
              {isSignUp ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
