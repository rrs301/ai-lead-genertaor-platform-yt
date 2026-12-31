"use client";

import { useActionState } from "react";
import { changePlanAction } from "@/app/actions/plan";
import { Button } from "@/components/ui/button";
import { PLAN_CATALOG, type PublicPlanSlug } from "@/lib/plans-config";

export function PlanChangeForm({ plan }: { plan: PublicPlanSlug }) {
  const [error, action, pending] = useActionState(changePlanAction, null);
  const label = PLAN_CATALOG[plan].name;

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="plan" value={plan} />
      <Button
        type="submit"
        size="sm"
        variant={plan === "growth" ? "default" : "outline"}
        className="w-full"
        disabled={pending}
      >
        {pending ? "Updating…" : `Dev switch to ${label}`}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
