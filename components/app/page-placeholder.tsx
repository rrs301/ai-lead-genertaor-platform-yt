import { cn } from "@/lib/utils";
import { NotificationBell } from "@/components/app/notification-bell";

/** Page title row with optional actions on the right. */
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[14.5px] leading-6 text-muted-foreground">{description}</p>}
      </div>
      <div className="flex items-center gap-2">
        <NotificationBell />
        {children}
      </div>
    </div>
  );
}

/** Bordered section with a title and an empty body. */
export function Section({
  title,
  className,
  children,
}: {
  title?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-xl border bg-card", className)}>
      {title && <h2 className="border-b px-4 py-3 text-sm font-medium">{title}</h2>}
      {children}
    </section>
  );
}

/** Muted "nothing here yet" message used inside sections. */
export function EmptyState({ message, className }: { message: string; className?: string }) {
  return (
    <div className={cn("grid min-h-40 place-items-center p-6 text-sm text-muted-foreground", className)}>
      {message}
    </div>
  );
}

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="content-enter mx-auto w-full max-w-[1380px] space-y-6 px-5 py-6 sm:px-7 lg:space-y-7 lg:px-10 lg:py-8">
      {children}
    </div>
  );
}
