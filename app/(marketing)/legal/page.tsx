/* eslint react/no-unescaped-entities: off */
import type { Metadata } from "next";
import { LegalDocument, LegalSection } from "@/components/app/landing/legal-document";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = createPageMetadata({
  title: "Legal Notice",
  description: "Who operates Flowmuse, how to reach us formally, and where to find our legal documents.",
  path: "/legal",
});

export default function LegalNoticePage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Legal Notice", path: "/legal" }])} />
      <LegalDocument title="Legal Notice" updated="December 19, 2026">
        <p>
          This page identifies the operator of flowmuse.app, gives the addresses for formal legal
          correspondence, and collects links to every legal document that governs use of the
          service.
        </p>

        <LegalSection title="1. Operator">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Trading name:</strong> Flowmuse
            </li>
            <li>
              <strong className="text-foreground">Service:</strong> flowmuse.app and the Flowmuse
              application, an AI-assisted business research and lead-discovery service.
            </li>
            <li>
              <strong className="text-foreground">Country of establishment:</strong> Uganda
            </li>
            <li>
              <strong className="text-foreground">Legal form and registration number:</strong>{" "}
              registration in progress. The legal entity name, registration number, registered
              office, and tax identifiers will be published on this page as soon as they exist. Until
              then, a reference to &ldquo;Flowmuse&rdquo; in any Flowmuse document means the operator
              of the service, and no other entity is implied.
            </li>
            <li>
              <strong className="text-foreground">Registered office:</strong> to be published here
              once registration completes.
            </li>
          </ul>
          <p>
            We have deliberately not published placeholder company details. If you need the operator
            identity for a contract, a data-protection request, or a regulatory filing before those
            details are public, ask and we will provide them.
          </p>
        </LegalSection>

        <LegalSection title="2. How to contact us for legal matters">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">General, support, and legal notices:</strong>{" "}
              <a href="mailto:support@flowmuse.app">support@flowmuse.app</a>
            </li>
            <li>
              <strong className="text-foreground">Privacy and data-protection requests:</strong>{" "}
              <a href="mailto:support@flowmuse.app">support@flowmuse.app</a> with the subject
              &ldquo;Privacy request&rdquo; and enough detail to identify the account or workspace.
            </li>
            <li>
              <strong className="text-foreground">Billing disputes:</strong>{" "}
              <a href="mailto:support@flowmuse.app">support@flowmuse.app</a> with the receipt or
              transaction reference. See <a href="/refunds">Refunds and Cancellations</a>.
            </li>
          </ul>
          <p>
            Email is the official channel for notices under our documents. A notice is treated as
            received on the business day we reply, or on the day it arrives if that is earlier.
            Please do not send passwords, authentication codes, or full payment card details by
            email.
          </p>
        </LegalSection>

        <LegalSection title="3. Documents that govern use of the service">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <a href="/terms">Terms of Service</a> &mdash; the agreement for using Flowmuse.
            </li>
            <li>
              <a href="/privacy">Privacy Policy</a> &mdash; how personal data is handled as a
              controller and processor.
            </li>
            <li>
              <a href="/acceptable-use">Acceptable Use and Outreach Policy</a> &mdash; what you may
              do with research, data, and outreach.
            </li>
            <li>
              <a href="/cookies">Cookie Policy</a> &mdash; cookies, similar storage, and consent
              controls.
            </li>
            <li>
              <a href="/refunds">Refunds and Cancellations</a> &mdash; billing, cancellation, and
              refunds.
            </li>
            <li>
              <a href="/dpa">Data Processing Addendum</a> &mdash; terms applying when Flowmuse
              processes data for a customer.
            </li>
            <li>
              <a href="/subprocessors">Subprocessors and Data Sources</a> &mdash; providers and
              sources used to deliver the service.
            </li>
            <li>
              <a href="/ai-disclosure">AI Use Disclosure</a> &mdash; where AI is used, where a human
              reviews, and what that means for decisions.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="4. Governing law">
          <p>
            Unless a specific document or mandatory consumer law says otherwise, the laws of Uganda
            govern these documents and the courts of Uganda have jurisdiction, subject to any right a
            consumer has to bring proceedings in their home country. Nothing in our documents
            prevents either party from seeking urgent relief from a competent court.
          </p>
        </LegalSection>

        <LegalSection title="5. Status of these documents">
          <p>
            These documents are prepared for legal review and will be confirmed as effective once the
            formal business registration and the remaining compliance items are verified. We update
            them as the service, providers, and law change, and we will post the revised date on the
            document concerned.
          </p>
        </LegalSection>
      </LegalDocument>
    </>
  );
}
