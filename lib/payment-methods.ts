import type { PaymentMethodCorridor } from "@bachs/sdk";
import { MOBILE_MONEY_MARKETS } from "@/lib/plans-config";

/**
 * Payment methods FlowMuse offers before redirecting to Bachs hosted checkout.
 *
 * Bachs restricts a hosted checkout with `payment_method_types`, an array of
 * payment corridors (`USD_CARD`, `MOMO_GHS`, …). That restriction is the only
 * mechanism the SDK exposes: there is no preselection or per-brand parameter,
 * so the finest level we can enforce is one corridor per option below.
 *
 * This module is shared by the client (selection UI) and the server (validation
 * of whatever the client sends). It holds no secrets and no provider pricing —
 * prices always come from `getAuthoritativePlanPrice` on the server.
 */

export type PaymentMethodId = "card" | `MOMO_${string}`;

export type PaymentBrandLogo = { src: string; alt: string };

export type PaymentMethodOption = {
  id: PaymentMethodId;
  category: "card" | "mobile_money";
  /** Bachs `payment_method_types` corridor this option restricts checkout to. */
  corridor: PaymentMethodCorridor;
  /** Short selectable label, e.g. "Card" or "Ghana". */
  label: string;
  /** Human summary: card networks or the mobile money brands in this market. */
  description: string;
  /** Authentic brand marks available as static assets in /public/payments. */
  logos: PaymentBrandLogo[];
  /** Every brand supported here, including those without a distributable mark. */
  brands: string[];
};

/** Card corridor for USD-denominated subscriptions (recurring = card only). */
export const CARD_CORRIDOR: PaymentMethodCorridor = "USD_CARD";

export const CARD_NETWORK_LOGOS: PaymentBrandLogo[] = [
  { src: "/payments/visa.svg", alt: "Visa" },
  { src: "/payments/mastercard.svg", alt: "Mastercard" },
  { src: "/payments/amex.svg", alt: "American Express" },
];

/**
 * Brand marks we hold official assets for. Brands listed in
 * `MOBILE_MONEY_MARKETS` without an asset here are shown as plain text names
 * in the option description — never as a made-up or generated logo.
 */
const MOBILE_MONEY_LOGOS: Record<string, PaymentBrandLogo> = {
  "MTN MoMo": { src: "/payments/mtn-momo.svg", alt: "MTN Mobile Money" },
  "Airtel Money": { src: "/payments/airtel-money.svg", alt: "Airtel Money" },
  "M-Pesa": { src: "/payments/mpesa.svg", alt: "M-Pesa" },
  "Orange Money": { src: "/payments/orange-money.svg", alt: "Orange Money" },
};

export const CARD_PAYMENT_OPTION: PaymentMethodOption = {
  id: "card",
  category: "card",
  corridor: CARD_CORRIDOR,
  label: "Card",
  description: "Visa, Mastercard, American Express · renews automatically",
  logos: CARD_NETWORK_LOGOS,
  brands: ["Visa", "Mastercard", "American Express"],
};

function uniqueLogos(brands: string[]): PaymentBrandLogo[] {
  const seen = new Set<string>();
  const logos: PaymentBrandLogo[] = [];
  for (const brand of brands) {
    const logo = MOBILE_MONEY_LOGOS[brand];
    if (logo && !seen.has(logo.src)) {
      seen.add(logo.src);
      logos.push(logo);
    }
  }
  return logos;
}

/** One option per Bachs mobile money corridor (one per market currency). */
const MOBILE_MONEY_OPTIONS: PaymentMethodOption[] = MOBILE_MONEY_MARKETS.map((market) => {
  const brands = market.method
    .split(",")
    .map((brand) => brand.trim())
    .filter(Boolean);
  return {
    id: `MOMO_${market.currency}` as PaymentMethodId,
    category: "mobile_money" as const,
    corridor: `MOMO_${market.currency}`,
    label: market.country,
    description: market.method,
    logos: uniqueLogos(brands),
    brands,
  };
});

export const PAYMENT_METHOD_OPTIONS: PaymentMethodOption[] = [CARD_PAYMENT_OPTION, ...MOBILE_MONEY_OPTIONS];

const SUPPORTED_IDS: ReadonlySet<string> = new Set(PAYMENT_METHOD_OPTIONS.map((option) => option.id));

/** True only for methods we actually offer; anything else must be rejected. */
export function isSupportedPaymentMethod(value: unknown): value is PaymentMethodId {
  return typeof value === "string" && SUPPORTED_IDS.has(value);
}

/**
 * Validates a client-supplied payment method. An absent value keeps the legacy
 * default (card); an invalid value is rejected — never silently substituted.
 */
export function parsePaymentMethod(value: unknown): PaymentMethodId | null {
  if (value === undefined || value === null) return "card";
  return isSupportedPaymentMethod(value) ? value : null;
}

export function getPaymentMethodOption(id: PaymentMethodId): PaymentMethodOption | undefined {
  return PAYMENT_METHOD_OPTIONS.find((option) => option.id === id);
}

/** The Bachs corridor for an option, or null when the id is not supported. */
export function paymentMethodCorridor(id: unknown): PaymentMethodCorridor | null {
  return isSupportedPaymentMethod(id) ? getPaymentMethodOption(id)?.corridor ?? null : null;
}
