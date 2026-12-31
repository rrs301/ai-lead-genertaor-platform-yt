"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export async function signOutAction() {
  try {
    const result = await auth.signOut();
    if (result?.error) {
      console.error("[auth] Sign out rejected", result.error);
      redirect("/settings?signout=failed");
    }
  } catch (cause) {
    console.error("[auth] Sign out failed", cause);
    redirect("/settings?signout=failed");
  }
  redirect("/sign-in");
}
