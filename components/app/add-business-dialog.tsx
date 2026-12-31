"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { BusinessOnboardingWizard } from "@/components/app/business-onboarding-wizard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type { BusinessDetails } from "@/lib/analyze-business";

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
  const [wizardKey, setWizardKey] = useState(0);
  const open = openProp ?? openState;

  const close = () => {
    setOpenState(false);
    onOpenChange?.(false);
    setWizardKey((key) => key + 1);
  };

  const handleOpenChange = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
    if (!next) setWizardKey((key) => key + 1);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {showTrigger && (
        <DialogTrigger render={<Button className="gap-2" />}>
          <Plus /> Add business
        </DialogTrigger>
      )}
      <DialogContent
        showCloseButton={false}
        aria-label="Add business onboarding"
        className="flex h-[min(820px,calc(100dvh-1rem))] w-[calc(100%-1rem)] max-w-[1080px] flex-col gap-0 overflow-hidden rounded-[24px] border border-white/10 bg-black p-0 text-white shadow-[0_32px_100px_-20px_rgba(0,0,0,0.9)] ring-0 sm:max-w-[1080px]"
      >
        <BusinessOnboardingWizard
          key={wizardKey}
          variant="dialog"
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
