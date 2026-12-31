"use server";

import { revalidatePath } from "next/cache";
import { getDbUser } from "@/lib/businesses";
import { planToggleAllowed, ScheduleError, setUserPlan } from "@/lib/jobs/scheduler";
import { PUBLIC_PLAN_SLUGS, type PublicPlanSlug } from "@/lib/plans-config";

export async function changePlanAction(_previous: string | null, form: FormData) {
  if (!planToggleAllowed()) return "Plan changes are unavailable in this environment.";
  const user = await getDbUser();
  if (!user) return "Please sign in again.";
  const plan = String(form.get("plan") ?? "");
  if (!(PUBLIC_PLAN_SLUGS as readonly string[]).includes(plan)) return "Select a valid plan.";

  try {
    await setUserPlan(user.id, plan as PublicPlanSlug);
    revalidatePath("/", "layout");
    return null;
  } catch (error) {
    if (error instanceof ScheduleError) return error.message;
    console.error("[plans] Plan change failed", error);
    return "Could not change your plan. Please try again.";
  }
}
