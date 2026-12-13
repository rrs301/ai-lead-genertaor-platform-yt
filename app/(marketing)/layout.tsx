import { LandingFooter, LandingNavbar } from "@/components/app/landing/landing-sections";
import { getSignedIn } from "@/lib/auth";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await getSignedIn();
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <LandingNavbar signedIn={signedIn} primaryHref={signedIn ? "/dashboard" : "/sign-up"} />
      <main>{children}</main>
      <LandingFooter signedIn={signedIn} />
    </div>
  );
}
