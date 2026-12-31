import type { PaymentBrandLogo } from "@/lib/payment-methods";
import { cn } from "@/lib/utils";

/**
 * Authentic brand marks from /public/payments on a white tile, so each mark
 * keeps its real brand colours against the dark theme and card and mobile
 * money rows read as one system.
 */
const LOGO_HEIGHTS: Record<string, string> = {
  "/payments/visa.svg": "h-[13px]",
  "/payments/mastercard.svg": "h-[19px]",
  "/payments/amex.svg": "h-[17px]",
  "/payments/mpesa.svg": "h-[15px]",
  "/payments/mtn-momo.svg": "h-[21px]",
  "/payments/airtel-money.svg": "h-[15px]",
  "/payments/orange-money.svg": "h-[19px]",
};

export function PaymentLogos({
  logos,
  ariaLabel,
  className,
  size = "md",
}: {
  logos: PaymentBrandLogo[];
  ariaLabel: string;
  className?: string;
  size?: "sm" | "md";
}) {
  if (logos.length === 0) return null;
  return (
    <ul
      aria-label={ariaLabel}
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {logos.map((logo) => (
        <li
          key={logo.src}
          className={cn(
            "grid shrink-0 place-items-center rounded-md border border-border/70 bg-white",
            size === "sm" ? "h-6 w-9 px-1" : "h-7 w-11 px-1.5"
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- brand marks are static SVG assets */}
          <img
            src={logo.src}
            alt={logo.alt}
            className={cn("w-auto object-contain", LOGO_HEIGHTS[logo.src] ?? "h-[17px]")}
          />
        </li>
      ))}
    </ul>
  );
}
