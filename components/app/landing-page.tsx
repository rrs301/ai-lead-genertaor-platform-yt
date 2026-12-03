import {
  CapabilitiesSection,
  FaqSection,
  FinalCtaSection,
  HeroSection,
  HowItWorksSection,
  LandingFooter,
  LandingNavbar,
  PricingSection,
  ProblemComparison,
  ProductShowcaseSection,
  SourceStrip,
} from "@/components/app/landing/landing-sections";
import { MotionRoot } from "@/components/app/landing/motion-system";

export function LandingPage({ signedIn }: { signedIn: boolean }) {
  const primaryHref = signedIn ? "/dashboard" : "/sign-up";
  const primaryLabel = signedIn ? "Open dashboard" : "Start finding leads";

  return (
    <MotionRoot>
      <div className="min-h-[100dvh] overflow-x-clip bg-background text-foreground">
        <LandingNavbar signedIn={signedIn} primaryHref={primaryHref} />

        <main>
          <HeroSection signedIn={signedIn} primaryHref={primaryHref} primaryLabel={primaryLabel} />
          <SourceStrip />
          <ProblemComparison />
          <HowItWorksSection />
          <ProductShowcaseSection />
          <CapabilitiesSection />
          <PricingSection signedIn={signedIn} primaryHref={primaryHref} primaryLabel={primaryLabel} />
          <FaqSection />
          <FinalCtaSection signedIn={signedIn} primaryHref={primaryHref} primaryLabel={primaryLabel} />
        </main>

        <LandingFooter signedIn={signedIn} />
      </div>
    </MotionRoot>
  );
}
