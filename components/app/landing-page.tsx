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
  const primaryLabel = signedIn ? "Open dashboard" : "Start free";

  return (
    <MotionRoot>
      <div className="landing-premium min-h-[100dvh] overflow-x-clip bg-background text-foreground selection:bg-primary/35 selection:text-foreground">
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
        </main>

        <div className="aurora-footer">
          <FinalCtaSection signedIn={signedIn} primaryHref={primaryHref} primaryLabel={primaryLabel} />
          <LandingFooter signedIn={signedIn} />
        </div>
      </div>
    </MotionRoot>
  );
}
