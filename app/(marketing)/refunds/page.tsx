/* eslint react/no-unescaped-entities: off */
import type { Metadata } from "next";
import { LegalDocument, LegalSection } from "@/components/app/landing/legal-document";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = createPageMetadata({
  title: "Refunds and Cancellations",
  description: "How to cancel a Flowmuse subscription or top-up and when a refund may be issued.",
  path: "/refunds",
});

export default function RefundsPage() {
  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Refunds and Cancellations", path: "/refunds" },
        ])}
      />
      <LegalDocument title="Refunds and Cancellations" updated="December 19, 2026">
        <p>
          This page explains how to cancel a Flowmuse plan or purchase and when a refund may be
          issued. It sits alongside section 8 of our{" "}
          <a href="/terms">Terms of Service</a>, which it does not replace. Prices, included limits,
          and the billing interval shown at checkout are the controlling description of what you are
          buying.
        </p>

        <LegalSection title="1. Cancelling a subscription">
          <p>
            You can cancel at any time from the billing controls in your account, or through the
            payment provider's portal when checkout offers that option. Cancellation stops future
            renewals. You keep access to the paid features through the end of the period you have
            already paid for, unless checkout said otherwise or applicable law gives you an earlier
            right.
          </p>
          <p>
            Cancelling does not delete your account or your workspace data. If you also want your
            data removed, delete the account from settings after the subscription has ended.
          </p>
          <p>
            If you downgrade instead of cancelling, your new plan's limits apply from the next
            billing period. Schedules, integrations, or exports that exceed the new plan may be
            paused rather than deleted, and your historical data stays in the workspace.
          </p>
        </LegalSection>

        <LegalSection title="2. Mobile-money purchases and top-ups">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Mobile-money plans</strong> are prepaid payments for
              a single period. They do not renew automatically, so there is nothing to cancel; the
              period simply ends unless you pay for the next one.
            </li>
            <li>
              <strong className="text-foreground">Credit top-ups</strong> are one-time purchases. They
              do not create or extend a subscription and they do not expire while your account is
              open.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="3. When we refund">
          <p>We will refund or correct a charge when:</p>
          <ul className="list-disc space-y-2 pl-6">
            <li>the same charge was taken twice, or the wrong amount was taken;</li>
            <li>you were charged for a plan or period you did not order;</li>
            <li>a payment completed but the purchase never became available in your account and we
              cannot fix it within a reasonable time;</li>
            <li>applicable law gives you a cooling-off or refund right that applies to your
              purchase.</li>
          </ul>
          <p>
            In those cases, email us with the receipt, the email on the account, and the date of the
            charge. We aim to respond within a few business days and, once a refund is approved, to
            return the money to the original payment method. Your bank or payment provider controls
            how quickly it lands back in your account.
          </p>
        </LegalSection>

        <LegalSection title="4. When we do not refund">
          <p>
            Except where law requires it, purchases are non-refundable once the service has been
            provided. This includes:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>used or partially used subscription periods, including the free trial if it was
              converted to a paid plan and you did not cancel in time;</li>
            <li>credits and AI or search costs that have already been spent on searches, drafts, or
              scheduled runs;</li>
            <li>downgrades and plan changes that take effect at the next billing period;</li>
            <li>cancellation made after a renewal has already been charged, unless you cancel within
              the period required by law;</li>
            <li>accounts suspended or terminated for a material breach of the Terms or the
              Acceptable Use and Outreach Policy.</li>
          </ul>
          <p>
            We would rather fix a problem than keep a charge you are unhappy with. If the service did
            not do what the pricing page promised, tell us and we will look at it on the merits.
          </p>
        </LegalSection>

        <LegalSection title="5. Trials and promotional periods">
          <p>
            If a trial or promotional period is offered, the length and the price that applies
            afterwards are shown where you sign up. Unless you cancel before it ends, the paid plan
            starts automatically at that price. We will send a reminder where the law requires one.
          </p>
        </LegalSection>

        <LegalSection title="6. How to ask for a refund">
          <p>
            Email <a href="mailto:support@flowmuse.app">support@flowmuse.app</a> with the subject
            &ldquo;Refund request&rdquo; and include the account email, the approximate date, the
            amount, the last four digits or the mobile-money transaction reference (never send a full
            card number), and what went wrong. We may ask you to confirm you control the account
            before discussing or issuing a refund.
          </p>
          <p>
            If your payment was taken by a provider's portal, you may also be able to request the
            refund directly from that provider; we will tell you which route applies.
          </p>
        </LegalSection>

        <LegalSection title="7. Changes to this page">
          <p>
            We may update this page when plans, prices, or payment providers change. The date above
            shows when it was last updated. This document is still being finalised alongside our
            formal business registration, and its effective date will be confirmed once those details
            are verified. Nothing here limits a refund or remedy that applicable law does not allow
            us to limit.
          </p>
        </LegalSection>
      </LegalDocument>
    </>
  );
}
