import type { ReactNode } from "react";

/** Page title row shared by the settings tabs so headings and intro spacing match. */
export function SettingsHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] sm:text-[24px]">{title}</h1>
        {description && (
          <p className="mt-1.5 max-w-xl text-[13.5px] leading-[1.55] text-muted-foreground">{description}</p>
        )}
      </div>
      {children ? <div className="flex items-center gap-2">{children}</div> : null}
    </header>
  );
}
