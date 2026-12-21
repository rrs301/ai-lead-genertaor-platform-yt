/* eslint react/no-unescaped-entities: off */
import type { Metadata } from "next";
import { LegalDocument, LegalSection } from "@/components/app/landing/legal-document";
import { createPageMetadata } from "@/lib/seo/metadata";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = createPageMetadata({
  title: "Cookie Policy",
  description: "The cookies and similar storage Flowmuse uses, why, and how to change your choice.",
  path: "/cookies",
});

export default function CookiesPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Cookie Policy", path: "/cookies" }])} />
      <LegalDocument title="Cookie Policy" updated="December 19, 2026">
        <p>
          This policy explains what cookies and similar browser storage Flowmuse uses, what each one
          is for, and how to change your choice. It should be read together with our{" "}
          <a href="/privacy">Privacy Policy</a>, which explains how we handle personal data more
          generally.
        </p>

        <LegalSection title="1. What cookies are">
          <p>
            A cookie is a small text file a website asks your browser to store. Similar technologies
            include local storage and session storage, which keep key/value pairs in your browser
            rather than in a cookie. Cookies can be &ldquo;first-party&rdquo; (set by flowmuse.app) or
            &ldquo;third-party&rdquo; (set by another service embedded in the page), and can be
            session cookies (deleted when you close the browser) or persistent cookies (deleted at a
            set date or when you clear them).
          </p>
        </LegalSection>

        <LegalSection title="2. Our approach">
          <p>
            Flowmuse does not use advertising cookies, does not sell personal information, and does
            not run third-party advertising or marketing pixels on this site. We keep two categories
            apart:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Strictly necessary</strong> cookies make sign-in,
              workspace selection, security, and your cookie choice work. The site does not function
              without them, so they are always on.
            </li>
            <li>
              <strong className="text-foreground">Optional</strong> storage covers error monitoring
              and session replay, which helps us find and fix failures. This is off until you accept
              it, and you can withdraw the choice at any time with the same effort it took to give it.
            </li>
          </ul>
          <p>
            Until you make a choice, only strictly necessary storage is used. Declining optional
            storage does not limit your access to any feature other than the diagnostics described
            below.
          </p>
        </LegalSection>

        <LegalSection title="3. Strictly necessary cookies we set">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Sign-in session</strong> &mdash; set by our
              authentication provider (Neon Auth) as HttpOnly cookies so you stay signed in and so we
              can tell an authenticated request from an anonymous one. Cleared when you sign out or
              the session expires. These cookies are not readable by scripts.
            </li>
            <li>
              <strong className="text-foreground">flowmuse_workspace</strong> &mdash; remembers which
              workspace you selected so the app opens in the right place. HttpOnly, SameSite=Lax,
              one year.
            </li>
            <li>
              <strong className="text-foreground">flowmuse_business</strong> &mdash; remembers which
              business is active in the switcher. HttpOnly, SameSite=Lax, one year.
            </li>
            <li>
              <strong className="text-foreground">sidebar_state</strong> &mdash; remembers whether
              the navigation sidebar is open or closed. Expires after 7 days.
            </li>
            <li>
              <strong className="text-foreground">flowmuse_consent</strong> &mdash; stores the choice
              you make in the consent banner, together with the version of this notice and the date
              of your decision, so we can honour it and demonstrate that a choice was made. Expires
              after 180 days, then we ask again.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="4. Optional storage, only with your consent">
          <p>
            <strong className="text-foreground">Error monitoring and session replay (Sentry).</strong>{" "}
            When you accept, we send performance traces, error reports, and a sampled record of
            sessions (about 1 in 10 sessions, and any session in which an error occurs) to Sentry so
            we can diagnose failures. Session replay masks text and input values by default, and we
            strip credential-like tokens from recorded addresses. This storage is set to zero and
            never starts while your choice is &ldquo;not accepted&rdquo;; if you turn it off later,
            replay stops immediately and the next page load runs without it.
          </p>
          <p>
            With your consent, Sentry may also store a small amount of state in your browser (session
            and local storage rather than advertising cookies) to buffer the replay and associate
            errors with a session.
          </p>
        </LegalSection>

        <LegalSection title="5. Third-party cookies and storage">
          <p>
            Some pages hand you off to another provider, which then sets its own cookies under its
            own policy. We do not control those:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Bachs</strong> &mdash; the payment provider used
              for checkout, subscriptions, and mobile-money payments. Its checkout page may set
              cookies needed to complete and secure the payment.
            </li>
            <li>
              <strong className="text-foreground">Google and Reddit sign-in</strong> &mdash; when you
              choose to sign in with an identity provider, that provider's own cookies apply during
              the hand-off.
            </li>
            <li>
              <strong className="text-foreground">Connected apps</strong> &mdash; when you connect
              Gmail, HubSpot, Google Sheets, Notion, Slack, or another app, that provider's terms and
              cookies apply inside its own authorization flow.
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="6. Local storage we use">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <strong className="text-foreground">Theme preference</strong> &mdash; whether you chose
              light or dark mode.
            </li>
            <li>
              <strong className="text-foreground">Feedback prompt state</strong> &mdash; when the
              feedback form was last shown or submitted, so we do not ask repeatedly.
            </li>
            <li>
              <strong className="text-foreground">In-flight run state</strong> &mdash; short-lived
              identifiers for a lead search that is still running, so navigation does not lose it.
            </li>
          </ul>
          <p>
            Local storage is not sent to our servers with each request in the way a cookie is, but it
            stays in your browser until you clear it. None of the items above are used for advertising.
          </p>
        </LegalSection>

        <LegalSection title="7. How to change your choice">
          <p>
            Use the <strong className="text-foreground">Cookie settings</strong> link at the bottom of
            any page to reopen the preferences panel, or clear the <code>flowmuse_consent</code> cookie
            to be asked again. You can also block or delete cookies in your browser settings. Blocking
            strictly necessary cookies will break sign-in and workspace selection, and we cannot work
            around that. Rejecting optional storage leaves the rest of Flowmuse fully usable.
          </p>
        </LegalSection>

        <LegalSection title="8. Consent records and updates">
          <p>
            We record the version of this notice, your choices, and the date of your decision in the
            consent cookie so that a later dispute can be answered with what you were actually told
            and what you chose. We keep that record for as long as the cookie lasts.
          </p>
          <p>
            If we add a new category of cookie or a new purpose, we will update this policy, refresh
            the date above, and ask again where the law requires fresh consent. This policy forms
            part of our legal documents, which are still being finalised alongside our formal
            business registration; the effective date will be confirmed once those details are
            verified.
          </p>
        </LegalSection>
      </LegalDocument>
    </>
  );
}
