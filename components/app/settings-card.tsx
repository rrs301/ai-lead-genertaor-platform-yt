import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Compact section card shared by the settings tabs and billing surfaces. */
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
        "overflow-hidden rounded-xl border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]",
        danger ? "border-destructive/30" : "border-border",
        className,
      )}
    >
      <header className={cn("flex items-start gap-3.5 px-5 py-4", danger && "bg-destructive/[0.04]")}>
        <span
          aria-hidden="true"
          className={cn(
            "mt-px grid size-8 shrink-0 place-items-center rounded-lg border",
            danger
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-border bg-surface-raised text-muted-foreground",
          )}
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={cn(
                "text-[14px] font-semibold tracking-[-0.01em]",
                danger && "text-destructive",
              )}
            >
              {title}
            </h2>
            {headerExtra}
          </div>
          {description && (
            <p className="mt-1 max-w-prose text-[12.5px] leading-[1.55] text-muted-foreground">
              {description}
            </p>
          )}
        </div>
      </header>
      <div
        className={cn(
          "border-t px-5 py-4",
          danger ? "border-destructive/20" : "border-border",
          bodyClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}
