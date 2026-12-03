"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  changePasswordAction,
  deleteAccountAction,
  updateProfileAction,
  type AccountFormState,
} from "@/app/actions/account";

function Feedback({ state }: { state: AccountFormState }) {
  if (!state) return null;
  const text = state.error ?? state.success;
  if (!text) return null;
  return (
    <p
      role={state.error ? "alert" : "status"}
      className={
        state.error
          ? "text-sm text-destructive"
          : "text-sm text-emerald-700 dark:text-emerald-300"
      }
    >
      {text}
    </p>
  );
}

const fieldClass = "grid gap-2";
const helpClass = "text-xs leading-5 text-muted-foreground";

export function ProfileForm({ name, email }: { name: string | null; email: string }) {
  const [state, action, pending] = useActionState(updateProfileAction, null);

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className={fieldClass}>
          <Label htmlFor="account-name">Name</Label>
          <Input
            id="account-name"
            name="name"
            defaultValue={name ?? ""}
            autoComplete="name"
            maxLength={80}
            placeholder="How your name appears in Flowmuse"
          />
        </div>
        <div className={fieldClass}>
          <Label htmlFor="account-email">Email</Label>
          <p
            id="account-email"
            className="flex h-9 items-center text-sm text-foreground/90 [overflow-wrap:anywhere]"
          >
            {email}
          </p>
          <p className={helpClass}>
            Your sign-in address is managed by your account provider and cannot be edited here.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Feedback state={state} />
        <Button type="submit" disabled={pending} className="ml-auto">
          {pending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}

export function PasswordForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(changePasswordAction, null);

  if (!enabled) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        This account signs in with Google, so there is no password here. Manage it from your Google
        account settings.
      </p>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <div className={fieldClass}>
        <Label htmlFor="current-password">Current password</Label>
        <Input
          id="current-password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className={fieldClass}>
          <Label htmlFor="new-password">New password</Label>
          <Input
            id="new-password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <p className={helpClass}>At least 8 characters.</p>
        </div>
        <div className={fieldClass}>
          <Label htmlFor="confirm-password">Confirm new password</Label>
          <Input
            id="confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className={helpClass}>Changing your password signs out every other device.</p>
        <Button type="submit" disabled={pending} className="ml-auto">
          {pending ? "Updating…" : "Update password"}
        </Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function DeleteAccountForm({ email, needsPassword }: { email: string; needsPassword: boolean }) {
  const [state, action, pending] = useActionState(deleteAccountAction, null);

  return (
    <form action={action} className="space-y-5">
      <p className="max-w-prose text-sm leading-6 text-muted-foreground">
        Deleting your account removes your businesses, leads, search history, schedules and
        notifications. This cannot be undone.
      </p>
      <div className="max-w-sm space-y-2">
        <Label htmlFor="delete-email">Type your email address to confirm</Label>
        <Input id="delete-email" name="email" autoComplete="off" placeholder={email} required />
        <p className={helpClass}>
          Must match <span className="font-mono text-foreground">{email}</span> exactly.
        </p>
      </div>
      {needsPassword && (
        <div className="max-w-sm space-y-2">
          <Label htmlFor="delete-password">Password</Label>
          <Input
            id="delete-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Feedback state={state} />
        <Button type="submit" variant="destructive" disabled={pending} className="ml-auto">
          {pending ? "Deleting…" : "Delete my account"}
        </Button>
      </div>
    </form>
  );
}
