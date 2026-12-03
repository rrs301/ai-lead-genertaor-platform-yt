"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Plus, SlidersHorizontal } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AddBusinessDialog } from "@/components/app/add-business-dialog";
import { selectBusinessAction } from "@/app/actions/business";
import { cn } from "@/lib/utils";

export type SwitcherBusiness = { id: string; name: string; website: string; favicon: string | null };

function BusinessIcon({ business, className }: { business: SwitcherBusiness; className?: string }) {
  return (
    <Avatar size="sm" className={cn("rounded-md after:rounded-md", className)}>
      {business.favicon && <AvatarImage src={business.favicon} alt="" className="rounded-md bg-white p-0.5" />}
      <AvatarFallback className="rounded-md text-[10px] font-semibold">
        {business.name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function BusinessSwitcher({
  businesses,
  activeId,
  collapsed = false,
}: {
  businesses: SwitcherBusiness[];
  activeId: string | null;
  collapsed?: boolean;
}) {
  const router = useRouter();
  const [addOpen, setAddOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const active = businesses.find((b) => b.id === activeId) ?? null;

  const select = (id: string) => {
    if (id === activeId) return;
    startTransition(async () => {
      await selectBusinessAction(id);
      router.refresh();
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex w-full items-center gap-2.5 rounded-[10px] border border-border bg-card/80 px-2.5 py-2 text-left text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] outline-none transition-colors hover:border-border-strong hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-ring",
            collapsed && "justify-center border-transparent bg-transparent p-2 shadow-none",
            pending && "opacity-60"
          )}
          aria-label={collapsed ? "Switch business" : undefined}
          title={collapsed ? (active?.name ?? "No business yet") : undefined}
        >
          {active ? (
            <>
              <BusinessIcon business={active} />
              {!collapsed && <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{active.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{hostOf(active.website)}</span>
              </span>}
            </>
          ) : (
            collapsed ? <span className="grid size-6 place-items-center rounded-md border text-xs font-medium">+</span> : <span className="flex-1 truncate px-1 text-muted-foreground">No business yet</span>
          )}
          {!collapsed && <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60">
          {businesses.length > 0 && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel>Businesses</DropdownMenuLabel>
                {businesses.map((b) => (
                  <DropdownMenuItem key={b.id} onClick={() => select(b.id)} className="gap-2">
                    <BusinessIcon business={b} />
                    <span className="min-w-0 flex-1 truncate">{b.name}</span>
                    {b.id === activeId && <Check className="size-4 text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          {active && (
            <DropdownMenuItem render={<Link href="/settings/business" />} className="gap-2">
              <span className="grid size-6 place-items-center rounded-md border">
                <SlidersHorizontal className="size-3.5" />
              </span>
              Edit targeting &amp; settings
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setAddOpen(true)} className="gap-2">
            <span className="grid size-6 place-items-center rounded-md border">
              <Plus className="size-3.5" />
            </span>
            Add business
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AddBusinessDialog open={addOpen} onOpenChange={setAddOpen} showTrigger={false} />
    </>
  );
}
