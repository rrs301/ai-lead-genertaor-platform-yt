"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { BusinessOnboardingWizard } from "@/components/app/business-onboarding-wizard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type { BusinessDetails } from "@/lib/analyze-business";
import { cn } from "@/lib/utils";

export function AddBusinessDialog({
  onAdd,
  open: openProp,
  onOpenChange,
  showTrigger = true,
}: {
  onAdd?: (business: BusinessDetails) => void;
  /** Optional controlled mode — lets other UI (e.g. the sidebar switcher) open the dialog. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
}) {
  const [openState, setOpenState] = useState(false);
  const [step, setStep] = useState<number>(0);
  const [wizardKey, setWizardKey] = useState(0);
  const open = openProp ?? openState;

  const close = () => {
    setOpenState(false);
    onOpenChange?.(false);
    setStep(0);
    setWizardKey((k) => k + 1);
  };

  const handleOpenChange = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
    if (!next) {
      setStep(0);
      setWizardKey((k) => k + 1);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {showTrigger && (
        <DialogTrigger render={<Button className="gap-2" />}>
          <Plus /> Add business
        </DialogTrigger>
      )}
      <DialogContent
        aria-label="Add business onboarding"
        className={cn(step === 4 ? "sm:max-w-3xl" : "sm:max-w-2xl")}
      >
        <BusinessOnboardingWizard
          key={wizardKey}
          variant="dialog"
          onStepChange={setStep}
          onCancel={close}
          onComplete={(business) => {
            onAdd?.(business);
            close();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
