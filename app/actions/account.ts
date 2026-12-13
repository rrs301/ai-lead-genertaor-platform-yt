"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, users } from "@/db";
import { auth, getSignInMethods } from "@/lib/auth";
import { getDbUser } from "@/lib/businesses";

export type AccountFormState = { error?: string; success?: string } | null;

const MIN_NAME = 2;
const MAX_NAME = 80;
const MIN_PASSWORD = 8;

/** Names the user sees on their own account page. */
export async function updateProfileAction(
  _previous: AccountFormState,
  form: FormData
): Promise<AccountFormState> {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };

  const name = String(form.get("name") ?? "").trim();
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

  try {
    const { error } = await auth.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    if (error) {
      console.error("[account] Password change rejected", error);
      return { error: error.message || "Could not change your password. Please try again." };
    }
  } catch (cause) {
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
    if (error) console.error("[account] Revoke other sessions rejected", error);
  } catch (cause) {
    console.error("[account] Revoke other sessions failed", cause);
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

  const methods = await getSignInMethods();
  const password = String(form.get("password") ?? "");
  if (methods.hasPassword && !password) {
    return { error: "Enter your password to confirm." };
  }

  try {
    const { error } = await auth.deleteUser(methods.hasPassword ? { password } : {});
    if (error) {
      console.error("[account] Account deletion rejected", error);
      return { error: error.message || "Could not delete your account. Please try again." };
    }
  } catch (cause) {
    console.error("[account] Account deletion failed", cause);
    return { error: "Could not delete your account. Please try again." };
  }

  // Cascades to businesses, leads, runs, schedules, notifications and connections.
  await db.delete(users).where(eq(users.id, user.id));
  await auth.signOut().catch(() => {});
  redirect("/sign-in?deleted=1");
}
