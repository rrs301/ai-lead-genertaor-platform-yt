import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Home } from "lucide-react";
import { Logo } from "@/components/app/brand";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

const LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
  { href: "/contact", label: "Contact" },
];

export default function NotFound() {
  return (
    <main className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden px-4 py-16 text-center">
      <div aria-hidden="true" className="brand-aura pointer-events-none absolute inset-0" />
      <div className="relative flex flex-col items-center">
        <Logo />
        <p className="mt-10 font-mono text-[11px] uppercase tracking-[0.14em] text-brand-ink">Error 404</p>
        <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">
          This page is not here.
        </h1>
        <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
          The link may be old, or the address may have a typo. These pages can help you find your way.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/" className={cn(buttonVariants(), "h-11 rounded-full px-6 text-sm font-semibold")}>
            <Home className="size-4" aria-hidden="true" />
            Go home
          </Link>
          <Link
            href="/pricing"
            className={cn(buttonVariants({ variant: "outline" }), "h-11 rounded-full px-5 text-sm")}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            See pricing
          </Link>
        </div>
        <nav aria-label="Helpful pages" className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
