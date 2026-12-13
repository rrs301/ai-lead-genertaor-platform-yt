import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Compact section card shared by the settings tabs. */
export function SettingsCard({
  icon: Icon,
  title,
  description,
  tone = "default",
  headerExtra,
  className,
  bodyClassName,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  tone?: "default" | "danger";
  headerExtra?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  const danger = tone === "danger";

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border bg-card",
        danger ? "border-destructive/30" : "border-border",
        className,
      )}
    >
      <header className={cn("flex items-start gap-3 px-4 py-3", danger && "bg-destructive/[0.04]")}>
        <span
          aria-hidden="true"
          className={cn(
            "mt-px grid size-7 shrink-0 place-items-center rounded-lg border",
            danger
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-border bg-surface-raised text-muted-foreground",
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={cn(
                "text-[13px] font-semibold tracking-[-0.01em]",
                danger && "text-destructive",
              )}
            >
              {title}
            </h2>
            {headerExtra}
          </div>
          {description && (
            <p className="mt-0.5 max-w-prose text-[12px] leading-[1.45] text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </header>
      <div
        className={cn(
          "border-t px-4 py-3.5",
          danger ? "border-destructive/20" : "border-border",
          bodyClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}
