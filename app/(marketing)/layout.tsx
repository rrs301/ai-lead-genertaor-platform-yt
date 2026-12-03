import { LandingFooter, LandingNavbar } from "@/components/app/landing/landing-sections";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <LandingNavbar signedIn={false} primaryHref="/sign-up" />
      <main>{children}</main>
      <LandingFooter signedIn={false} />
    </div>
  );
}
