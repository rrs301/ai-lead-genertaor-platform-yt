"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Logo } from "@/components/app/brand";
import { PasswordInput } from "@/components/app/password-input";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { error: authError } = await authClient.requestPasswordReset({
        email: email.trim().toLowerCase(),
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
    <AuthFrame title="Reset your password" description="Enter your account email and we’ll send a password reset link.">
      {sent ? (
        <p role="status" className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-3 text-sm">
          If an account uses that address, a reset link is on its way. Check your inbox and spam folder.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 pl-10 text-sm" />
            </div>
          </div>
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button type="submit" disabled={pending} className="h-11 w-full">
            {pending ? <Spinner /> : null} Send reset link {!pending && <ArrowRight className="size-4" />}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetPasswordScreen() {
  return <Suspense fallback={<AuthFrame title="Choose a new password" description="Loading your secure reset link…"><Spinner /></AuthFrame>}><ResetPasswordForm /></Suspense>;
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirmPassword) return setError("Passwords do not match.");
    if (!token) return setError("This reset link is invalid or has expired. Request a new one.");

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
    <AuthFrame title="Choose a new password" description="Use at least 8 characters for your new password.">
      {complete ? (
        <p role="status" className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-3 text-sm">Password updated. Taking you to sign in…</p>
      ) : !token ? (
        <div className="space-y-4">
          <ErrorMessage>This reset link is invalid or has expired. Request a new one.</ErrorMessage>
          <Link href="/forgot-password" className="flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">Request another link</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <PasswordField id="password" label="New password" />
          <PasswordField id="confirmPassword" label="Confirm password" />
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button type="submit" disabled={pending} className="h-11 w-full">
            {pending ? <Spinner /> : null} Update password {!pending && <ArrowRight className="size-4" />}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}

function PasswordField({ id, label }: { id: string; label: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <PasswordInput id={id} name={id} autoComplete="new-password" minLength={8} className="h-11 pl-10 text-sm" />
      </div>
    </div>
  );
}

function ErrorMessage({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{children}</p>;
}

function AuthFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-[100dvh] flex-col px-4 py-6 sm:px-10">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Flowmuse home"><Logo /></Link>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link href="/sign-in" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><ArrowLeft className="size-4" /> Sign in</Link>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center py-12">
        <section className="w-full max-w-sm space-y-6">
          <div><h1 className="text-3xl font-semibold tracking-tight">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{description}</p></div>
          {children}
        </section>
      </div>
    </main>
  );
}
