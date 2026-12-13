import { cn } from "@/lib/utils";

/**
 * Brand mark for a connected app.
 *
 * Assets live in `/public/brands` as authentic SVG files, so nothing is fetched
 * from a third-party host at runtime and the marks keep their brand colours on
 * the dark surface. The mark is decorative: the connector name is always shown
 * next to it, so screen readers skip the image.
 */
export function ConnectorLogo({
  src,
  name,
  className,
}: {
  src: string;
  name: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid size-12 shrink-0 place-items-center rounded-xl border border-border bg-surface-raised",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={26}
        height={26}
        loading="lazy"
        decoding="async"
        className="size-[26px] object-contain"
        title={`${name} logo`}
      />
    </span>
  );
}
