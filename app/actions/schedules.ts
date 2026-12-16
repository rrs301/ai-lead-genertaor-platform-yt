"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSuspendedUser } from "@/lib/auth";
import { getDbUser } from "@/lib/businesses";
import { createSchedule, deleteSchedule, runScheduledSearch, ScheduleError, toggleSchedule, updateSchedule } from "@/lib/jobs/scheduler";
import { scheduleSchema } from "@/lib/schedule-schema";
import { getWorkspaceOwnerId } from "@/lib/workspaces";

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create"), schedule: scheduleSchema }),
  z.object({ type: z.literal("edit"), id: z.uuid(), schedule: scheduleSchema }),
  z.object({ type: z.literal("toggle"), id: z.uuid(), enabled: z.boolean() }),
  z.object({ type: z.literal("delete"), id: z.uuid() }),
  z.object({ type: z.literal("run"), id: z.uuid() }),
]);

export async function scheduleAction(payload: unknown) {
  const user = await getDbUser();
  if (!user) return { error: "Please sign in again." };
  const ownerId = await getWorkspaceOwnerId(user.id);
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your schedule details." };

  const change = parsed.data;
  // Creating/editing/running schedules spends the workspace owner's credits;
  // a suspended actor may still disable/delete (remediation) but not spend.
  if (isSuspendedUser(user) && (change.type === "create" || change.type === "edit" || change.type === "run")) {
    return { error: "Your account is suspended. Contact support." };
  }
  try {
    switch (change.type) {
      case "create":
        await createSchedule(ownerId, change.schedule);
        break;
      case "edit":
        await updateSchedule(ownerId, change.id, change.schedule);
        break;
      case "toggle":
        await toggleSchedule(ownerId, change.id, change.enabled);
        break;
      case "delete":
        await deleteSchedule(ownerId, change.id);
        break;
      case "run": {
        const result = await runScheduledSearch(change.id, { source: "manual", userId: ownerId });
        revalidatePath("/schedules");
        if (result.status === "ignored") return { error: "Schedule not found." };
        return result.status === "started" ? { runId: result.runId } : { error: result.message ?? "The search could not start." };
      }
    }
    revalidatePath("/schedules");
    return { ok: true };
  } catch (error) {
    if (error instanceof ScheduleError) return { error: error.message };
    console.error("[schedules] Schedule action failed", error);
    return { error: "Could not save the schedule change. Please try again." };
  }
}
