"use client";

import { useActionState, useState } from "react";
import { ShieldAlert, Trash2 } from "lucide-react";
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

export function ProfileForm({ name }: { name: string | null }) {
  const [state, action, pending] = useActionState(updateProfileAction, null);

  return (
    <form action={action} className="space-y-3">
      <div className="max-w-sm">
        <div className={fieldClass}>
          <Label htmlFor="account-name">Display name</Label>
          <Input
            id="account-name"
            name="name"
            defaultValue={name ?? ""}
            autoComplete="name"
            maxLength={80}
            placeholder="How your name appears in Flowmuse"
          />
          <p className={helpClass}>Shown across your workspace, notifications and outreach drafts.</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Feedback state={state} />
        <Button type="submit" size="sm" disabled={pending} className="ml-auto">
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

export function PasswordForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(changePasswordAction, null);

  if (!enabled) return null;

  return (
    <form action={action} className="space-y-4">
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
      <div className="grid gap-3 sm:grid-cols-2">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3.5">
        <p className={helpClass}>Changing your password signs out every other device.</p>
        <Button type="submit" size="sm" disabled={pending} className="ml-auto">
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
    <form action={action} className="space-y-4">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5">
        <Feedback state={state} />
        <Button type="submit" variant="destructive" size="sm" disabled={pending} className="ml-auto">
          {pending ? "Deleting…" : "Delete my account"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteAccountDisclosure({
  email,
  needsPassword,
}: {
  email: string;
  needsPassword: boolean;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-[12px] leading-5 text-muted-foreground">
          This removes your businesses, leads, search history, schedules and connected apps. This cannot
          be undone.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
          Delete account
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-1.5 text-[12px] leading-5 text-muted-foreground">
        <li className="flex gap-2">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-destructive" />
          Businesses, leads, search history, schedules and notifications are erased.
        </li>
        <li className="flex gap-2">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-destructive" />
          Connected apps are disconnected and stored credentials are revoked.
        </li>
      </ul>
      <DeleteAccountForm email={email} needsPassword={needsPassword} />
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="text-[12px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        Keep my account
      </button>
    </div>
  );
}
