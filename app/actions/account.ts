"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { adminAuditLogs, db, leadSchedules, notificationPreferences, userIntegrations, users } from "@/db";
import { auth, getSignInMethods } from "@/lib/auth";
import { revokeAllUserApiKeys } from "@/lib/api-keys";
import { getDbUser } from "@/lib/businesses";
import { isAdminUser } from "@/lib/entitlements";
import { enforceActionRateLimit } from "@/lib/rate-limit";
import { cleanSingleLine } from "@/lib/sanitize";

export type AccountFormState = { error?: string; success?: string } | null;

const MIN_NAME = 2;
const MAX_NAME = 80;
const MIN_PASSWORD = 8;

// Best-effort per-account password-verification throttle (in-memory; a warm
// instance enforces it, cold instances fall back to provider throttling).
const PASSWORD_ATTEMPT_LIMIT = 5;
const PASSWORD_ATTEMPT_WINDOW_MS = 15 * 60_000;
const passwordAttempts = new Map<number, { count: number; until: number }>();

function passwordAttemptsBlocked(userId: number): boolean {
  const entry = passwordAttempts.get(userId);
  return Boolean(entry && entry.until > Date.now() && entry.count >= PASSWORD_ATTEMPT_LIMIT);
}

function recordPasswordFailure(userId: number) {
  const now = Date.now();
  const entry = passwordAttempts.get(userId);
  if (!entry || entry.until <= now) {
    passwordAttempts.set(userId, { count: 1, until: now + PASSWORD_ATTEMPT_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

/** Names the user sees on their own account page. */
export async function updateProfileAction(
  _previous: AccountFormState,
  form: FormData
): Promise<AccountFormState> {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };

  const name = cleanSingleLine(form.get("name"), MAX_NAME * 4);
  if (name.length < MIN_NAME) return { error: "Enter a name with at least 2 characters." };
  if (name.length > MAX_NAME) return { error: `Keep your name under ${MAX_NAME} characters.` };
  if (name === (user.name ?? "")) return { success: "Your profile is already up to date." };

  try {
    const { error } = await auth.updateUser({ name });
    if (error) {
      console.error("[account] Profile update rejected", error);
      return { error: error.message || "Could not update your profile. Please try again." };
    }
  } catch (cause) {
    console.error("[account] Profile update failed", cause);
    return { error: "Could not update your profile. Please try again." };
  }

  await db.update(users).set({ name }).where(eq(users.id, user.id));
  revalidatePath("/settings");
  revalidatePath("/", "layout");
  return { success: "Profile updated." };
}

/** Change the password of an email/password account. */
export async function changePasswordAction(
  _previous: AccountFormState,
  form: FormData
): Promise<AccountFormState> {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  const methods = await getSignInMethods();
  if (!methods.hasPassword) {
    return { error: "This account signs in with Google, so it has no password to change." };
  }

  // Password changes are the main password-guessing target.
  if (!(await enforceActionRateLimit("authAccount", [user.id, "password-change"]))) {
    return { error: "Too many attempts. Please wait a moment and try again." };
  }

  const currentPassword = String(form.get("currentPassword") ?? "");
  const newPassword = String(form.get("newPassword") ?? "");
  const confirmPassword = String(form.get("confirmPassword") ?? "");

  if (!currentPassword) return { error: "Enter your current password." };
  if (newPassword.length < MIN_PASSWORD) {
    return { error: `Use at least ${MIN_PASSWORD} characters for the new password.` };
  }
  if (newPassword !== confirmPassword) return { error: "The new passwords do not match." };
  if (newPassword === currentPassword) {
    return { error: "Choose a password you have not used on this account before." };
  }

  if (passwordAttemptsBlocked(user.id)) {
    return { error: "Too many failed password attempts. Please wait a few minutes and try again." };
  }

  try {
    const { error } = await auth.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    if (error) {
      recordPasswordFailure(user.id);
      console.error("[account] Password change rejected", error);
      return { error: error.message || "Could not change your password. Please try again." };
    }
    passwordAttempts.delete(user.id);
  } catch (cause) {
    recordPasswordFailure(user.id);
    console.error("[account] Password change failed", cause);
    return { error: "Could not change your password. Please try again." };
  }

  revalidatePath("/settings");
  return { success: "Password updated. Every other device was signed out." };
}

/** Sign out every session except this browser. */
export async function signOutOtherSessionsAction() {
  try {
    const { error } = await auth.revokeOtherSessions();
    if (error) {
      console.error("[account] Revoke other sessions rejected", error);
      redirect("/settings?sessions=failed");
    }
  } catch (cause) {
    console.error("[account] Revoke other sessions failed", cause);
    redirect("/settings?sessions=failed");
  }
  redirect("/settings?sessions=cleared");
}

/** Delete the account and everything that belongs to it. */
export async function deleteAccountAction(
  _previous: AccountFormState,
  form: FormData
): Promise<AccountFormState> {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };

  // Account deletion is irreversible; make repeated attempts expensive.
  if (!(await enforceActionRateLimit("authAccount", [user.id, "delete-account"]))) {
    return { error: "Too many attempts. Please wait a moment and try again." };
  }

  const confirmation = String(form.get("email") ?? "").trim().toLowerCase();
  if (confirmation !== user.email.toLowerCase()) {
    return { error: "Type your account email exactly to confirm." };
  }

  // Never delete an account that is still paying: the subscription has to be
  // cancelled first, otherwise Bachs would keep charging a deleted customer.
  const status = user.bachsSubscriptionStatus ?? "";
  if (
    (["active", "trialing", "past_due", "unpaid"].includes(status) ||
      ["active", "past_due", "payment_failed"].includes(user.subscriptionState)) &&
    !user.bachsCancelAtPeriodEnd
  ) {
    return {
      error: "Cancel your active subscription in Billing settings first, then delete your account.",
    };
  }

  // Administrator audit rows cascade-delete with the user row (FK), which
  // would erase the record of their cross-tenant actions. Route admins to
  // support until the FK retains anonymised rows.
  const [auditRow] = await db
    .select({ id: adminAuditLogs.id })
    .from(adminAuditLogs)
    .where(eq(adminAuditLogs.adminUserId, user.id))
    .limit(1)
    .catch(() => [] as Array<{ id: string }>);
  if (isAdminUser(user) || auditRow) {
    return { error: "Administrator accounts cannot be deleted here because their audit log must be retained. Contact support." };
  }

  const methods = await getSignInMethods();
  const password = String(form.get("password") ?? "");
  if (methods.hasPassword && !password) {
    return { error: "Enter your password to confirm." };
  }
  if (passwordAttemptsBlocked(user.id)) {
    return { error: "Too many failed password attempts. Please wait a few minutes and try again." };
  }

  // Revoke API keys first: if the later DB delete fails, no orphan key can
  // keep reading this tenant after the auth account is gone.
  await revokeAllUserApiKeys(user.id).catch((cause) => {
    console.error("[account] API key revocation before deletion failed", cause);
  });

  // Best-effort external revocation before local rows cascade away: remote
  // disconnects, schedule registrations, digest schedule and cloud computer.
  try {
    const { disconnectUserIntegration } = await import("@/lib/integrations/composio");
    const integrations = await db
      .select({ provider: userIntegrations.provider })
      .from(userIntegrations)
      .where(eq(userIntegrations.userId, user.id));
    for (const row of integrations) {
      await disconnectUserIntegration(user.id, row.provider as never).catch((cause) => {
        console.error("[account] Integration disconnect before deletion failed", cause);
      });
    }
  } catch (cause) {
    console.error("[account] Integration cleanup before deletion failed", cause);
  }
  try {
    const { deleteSchedule } = await import("@/lib/jobs/scheduler");
    const schedules = await db
      .select({ id: leadSchedules.id })
      .from(leadSchedules)
      .where(eq(leadSchedules.userId, user.id));
    for (const row of schedules) {
      await deleteSchedule(user.id, row.id).catch((cause) => {
        console.error("[account] Schedule deletion before account deletion failed", cause);
      });
    }
  } catch (cause) {
    console.error("[account] Schedule cleanup before deletion failed", cause);
  }
  try {
    const { syncDigestSchedule } = await import("@/lib/notification-settings");
    const [prefs] = await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, user.id));
    if (prefs?.digestScheduleId) {
      await syncDigestSchedule(
        user.id,
        { emailEnabled: false, emailFrequency: prefs.emailFrequency, digestTime: prefs.digestTime, timezone: prefs.timezone },
        prefs.digestScheduleId
      ).catch((cause) => console.error("[account] Digest schedule deletion failed", cause));
    }
  } catch (cause) {
    console.error("[account] Digest cleanup before deletion failed", cause);
  }
  try {
    const { stopUserComputer } = await import("@/lib/computer/store");
    await stopUserComputer(user.id).catch((cause) => {
      console.error("[account] Computer stop before deletion failed", cause);
    });
  } catch (cause) {
    console.error("[account] Computer cleanup before deletion failed", cause);
  }

  try {
    const { error } = await auth.deleteUser(methods.hasPassword ? { password } : {});
    if (error) {
      recordPasswordFailure(user.id);
      console.error("[account] Account deletion rejected", error);
      return { error: error.message || "Could not delete your account. Please try again." };
    }
    passwordAttempts.delete(user.id);
  } catch (cause) {
    recordPasswordFailure(user.id);
    console.error("[account] Account deletion failed", cause);
    return { error: "Could not delete your account. Please try again." };
  }

  // Cascades to businesses, leads, runs, schedules, notifications and connections.
  try {
    await db.delete(users).where(eq(users.id, user.id));
  } catch (cause) {
    console.error("[account] Local account deletion failed after auth deletion", cause);
    return { error: "Your sign-in account was deleted but local cleanup failed. Contact support to finish deleting your data." };
  }
  await auth.signOut().catch(() => {});
  redirect("/sign-in?deleted=1");
}
