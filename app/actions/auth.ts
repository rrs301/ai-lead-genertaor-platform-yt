"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export async function signOutAction() {
  await auth.signOut().catch(() => {});
  redirect("/sign-in");
}
