"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Lock, Mail, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { PasswordInput } from "@/components/app/password-input";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { Logo } from "@/components/app/brand";
import { authClient } from "@/lib/auth-client";

const inputClass = "h-11 pl-10 text-sm";
const googleErrorMessage = "Google sign-in did not finish. Please try again.";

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
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const safeContinueTo = continueTo.startsWith("/") && !continueTo.startsWith("//") ? continueTo : "/dashboard";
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
    setError(null);
    setNotice(null);
    const formData = new FormData(e.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    if (isSignUp && !name) {
      setError("Please enter your name.");
      return;
    }
    if (!email || !password) {
      setError("Please enter your email and password.");
      return;
    }
    if (isSignUp && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setPending(true);
    try {
      const result = isSignUp
        ? await authClient.signUp.email({ name, email, password, callbackURL: callbackUrl() })
        : await authClient.signIn.email({ email, password, callbackURL: callbackUrl() });

      if (result.error) {
        setError(result.error.message || (isSignUp ? "Could not create your account." : "Could not sign you in."));
        return;
      }

      if (result.data?.user && !result.data.user.emailVerified) {
        if (!isSignUp) await authClient.signOut().catch(() => {});
        setVerificationEmail(email);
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
    if (!verificationEmail) return;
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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
      setGooglePending(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-background">
      {/* Form column */}
      <div className="relative flex min-h-[100dvh] flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="Flowmuse home"><Logo /></Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Link href="/" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <ArrowLeft className="size-4" /> Home
            </Link>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm animate-rise">
            <h1 className="text-3xl font-semibold tracking-tight">
              {isSignUp ? "Create your account" : "Welcome back"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {isSignUp
                ? "Start finding people who already need what you sell. Free plan, no card required."
                : "Sign in to see what Flowmuse found for you."}
            </p>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={pending || googlePending}
              className="group relative mt-8 flex h-12 w-full cursor-pointer items-center justify-center rounded-full border border-[#18191c] bg-[#18191c] px-12 text-[15px] font-medium tracking-[-0.01em] text-white shadow-[0_2px_8px_rgba(0,0,0,0.14)] transition-[background-color,border-color,box-shadow,transform] duration-150 select-none hover:border-[#24262b] hover:bg-[#24262b] hover:shadow-[0_4px_14px_rgba(0,0,0,0.2)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 dark:border-white/25 dark:bg-[#1c1d21] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_2px_10px_rgba(0,0,0,0.45)] dark:hover:border-white/40 dark:hover:bg-[#26282e]"
            >
              <span
                aria-hidden="true"
                className="absolute left-[3px] top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-xs transition-transform duration-150 group-hover:scale-[1.02]"
              >
                {googlePending ? (
                  <Spinner className="size-5 text-[#18191c]" />
                ) : (
                  <GoogleMark className="size-5" />
                )}
              </span>
              <span>Sign in with Google</span>
            </button>

            <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> or with email <span className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignUp && (
                <Field id="name" label="Full name" icon={User}>
                  <Input id="name" name="name" placeholder="Ada Lovelace" autoComplete="name" required className={inputClass} />
                </Field>
              )}
              <Field id="email" label="Email" icon={Mail}>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@company.com"
                  autoComplete="email"
                  required
                  className={inputClass}
                />
              </Field>
              <Field id="password" label="Password" icon={Lock} hint={isSignUp ? "At least 8 characters" : undefined}>
                <PasswordInput
                  id="password"
                  name="password"
                  placeholder={isSignUp ? "Create a password" : "Your password"}
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  minLength={isSignUp ? 8 : undefined}
                  className={inputClass}
                />
              </Field>

              {!isSignUp && (
                <div className="-mt-1 text-right">
                  <Link href="/forgot-password" className="text-xs text-primary underline-offset-4 hover:underline">Forgot password?</Link>
                </div>
              )}

              {error && (
                <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  {error}
                </p>
              )}

              {notice && (
                <div role="status" className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm">
                  <p>{notice}</p>
                  {verificationEmail && (
                    <button type="button" onClick={resendVerification} disabled={resendPending} className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60">
                      {resendPending ? "Sending…" : "Resend verification link"}
                    </button>
                  )}
                </div>
              )}

              <Button type="submit" className="group h-11 w-full text-sm" disabled={pending || googlePending}>
                {pending ? <Spinner /> : null}
                {isSignUp ? "Create account" : "Sign in"}
                {!pending && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
              </Button>
            </form>

            <p className="mt-8 text-center text-sm text-muted-foreground">
              {isSignUp ? "Already have an account? " : "New to Flowmuse? "}
              <Link
                href={isSignUp ? "/sign-in" : "/sign-up"}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {isSignUp ? "Sign in" : "Create an account"}
              </Link>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          Public data only. Flowmuse never posts or messages on your behalf.
        </p>
      </div>

    </div>
  );
}

function Field({
  id,
  label,
  icon: Icon,
  hint,
  children,
}: {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        {children}
      </div>
    </div>
  );
}

/** Official 4-color Google "G" SVG mark for crisp rendering at any DPI. */
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}
