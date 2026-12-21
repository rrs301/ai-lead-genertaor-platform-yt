/* eslint react/no-unescaped-entities: off */
import type { Metadata } from "next";
import { LegalDocument, LegalSection } from "@/components/app/landing/legal-document";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = createPageMetadata({
  title: "AI Use Disclosure",
  description: "Where Flowmuse uses AI, what it does not do, and how outputs are reviewed before you act on them.",
  path: "/ai-disclosure",
});

export default function AiDisclosurePage() {
  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "AI Use Disclosure", path: "/ai-disclosure" },
        ])}
      />
      <LegalDocument title="AI Use Disclosure" updated="December 19, 2026">
        <p>
          Flowmuse is an AI-assisted product. This page explains where artificial intelligence is
          used, where a person stays in the loop, and what you should and should not rely on. It
          supplements, and does not replace, section 6 of our{" "}
          <a href="/terms">Terms of Service</a> and sections 3 and 4 of our{" "}
          <a href="/privacy">Privacy Policy</a>.
        </p>

        <LegalSection title="1. Where we use AI">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Understanding a business:</strong> summarising a
              company's website and public description into a structured brief used to aim later
              searches.
            </li>
            <li>
              <strong className="text-foreground">Finding and reading public sources:</strong>{" "}
              retrieving posts, comments, pages, and profiles from configured public sources and
              extracting the parts relevant to a possible buyer.
            </li>
            <li>
              <strong className="text-foreground">Scoring and explaining fit:</strong> estimating how
              likely a conversation is to represent genuine buyer intent, and writing the short
              explanation and source citations shown next to each result.
            </li>
            <li>
              <strong className="text-foreground">Drafting outreach:</strong> producing reply
              comments, direct messages, and cold-email drafts in a tone you choose, based on the
              source evidence and your business brief.
            </li>
            <li>
              <strong className="text-foreground">Classifying and routing:</strong> labelling
              pipeline stages, tagging notifications, and deciding which alerts are worth sending.
            </li>
          </ul>
          <p>
            AI requests are sent to the model and routing providers needed to perform the feature you
            used. Which providers are involved is listed in{" "}
            <a href="/subprocessors">Subprocessors and Data Sources</a>.
          </p>
        </LegalSection>

        <LegalSection title="2. Where a person stays in control">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Nothing is sent for you.</strong> Flowmuse does not
              send prospect messages automatically. Every draft is shown to you first, and you send
              or save it yourself. The Gmail integration creates a draft in your account and does not
              send it.
            </li>
            <li>
              <strong className="text-foreground">You choose the sources and the schedule.</strong>{" "}
              Searches run against the sources you configure, on the schedule you set, and can be
              stopped.
            </li>
            <li>
              <strong className="text-foreground">You can correct the inputs.</strong> Scores and
              drafts depend on the business brief and targeting rules you provide; fixing those
              changes the output far more than any prompt trick would.
            </li>
            <li>
              <strong className="text-foreground">No high-impact automated decisions.</strong> We do
              not use AI to make decisions about credit, employment, housing, insurance, education,
              or any other purpose with a similarly significant effect on a person.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="3. Limits of AI output">
          <p>
            AI-generated matches, scores, summaries, and drafts may be wrong, incomplete, outdated,
            or biased. They are suggestions produced from text that a model read, not verified facts
            and not a recommendation that a particular person wants to be contacted. A confident
            sentence is not evidence.
          </p>
          <p>Before you act on any result you should:</p>
          <ul className="list-disc space-y-2 pl-6">
            <li>open the cited source and confirm it says what the summary claims;</li>
            <li>check that the person, role, and company are current and correctly matched;</li>
            <li>satisfy yourself that contacting them is lawful, fair, and expected where they live
              and that the platform allows it;</li>
            <li>read and edit the draft so it is accurate and genuinely about them;</li>
            <li>honour objections, opt-outs, and do-not-contact requests.</li>
          </ul>
          <p>
            You remain responsible for decisions and communications made using outputs, as set out in
            the <a href="/acceptable-use">Acceptable Use and Outreach Policy</a>.
          </p>
        </LegalSection>

        <LegalSection title="4. Your data and model providers">
          <p>
            We do not use customer workspace content to train Flowmuse's own foundation model. Your
            content is sent to the providers needed to perform the feature you requested, and their
            retention and model-use terms apply to those requests. Do not put secrets, passwords, or
            sensitive personal data into search prompts or business descriptions. Our{" "}
            <a href="/privacy">Privacy Policy</a> explains the transfer safeguards and the legal
            bases that apply.
          </p>
        </LegalSection>

        <LegalSection title="5. Feedback, corrections, and complaints">
          <p>
            If an output is wrong in a way that matters, tell us at{" "}
            <a href="mailto:support@flowmuse.app">support@flowmuse.app</a> with the result and the
            source URL. That is the fastest route to a correction and it helps us tune the scoring.
            You can also use the in-app feedback form. If you believe an AI-generated statement about
            you is inaccurate, contact us and we will review it and correct or remove it where
            justified.
          </p>
        </LegalSection>

        <LegalSection title="6. Changes and legal status">
          <p>
            Models, routing, and features change over time. We will update this page when the way we
            use AI changes materially and will refresh the date above. Where a jurisdiction requires
            specific disclosure about interacting with an AI system, this page is intended to satisfy
            that requirement for the Flowmuse product; it is not a certification under any AI
            regulation. This document is being finalised alongside our formal business registration,
            and its effective date will be confirmed once those details are verified.
          </p>
        </LegalSection>
      </LegalDocument>
    </>
  );
}
