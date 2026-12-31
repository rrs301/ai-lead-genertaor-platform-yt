# Threat model: Flowmuse AI lead generation SaaS
<!-- threat-model-format: 1 -->

## System
Multi-tenant Next.js SaaS for generating and managing sales leads, deployed on Vercel (assumed), using Neon Auth and Postgres via Drizzle (Neon production database assumed).
Production lead runs use CloudHike Jobs callbacks when configured, otherwise the in-process runner; schedules, billing, email alerts, connected apps, and AI/search providers are external services.
A workspace is the tenant boundary (assumed). Deep-search cloud-computer mode is rejected in code while its feature flag is off.
Tests, scripts, and documentation do not ship in the web runtime. Server secrets are supplied through environment variables (names only in `.env.example`).

## Principals
- P1 Anonymous internet visitor: controls public-page, sign-in, health, webhook, and job-endpoint requests without credentials. Trusted for: nothing.
- P2 Untrusted remote content publisher: controls public websites, posts, profiles, search results, and linked page content later read by crawlers or the AI agent. Trusted for: nothing.
- P3 Authenticated workspace member: a verified signed-in user who belongs to a workspace. Controls business, lead, outreach, schedule, and notification inputs for that workspace. Trusted for: data and actions within the member's workspace and role.
- P4 Workspace administrator: a workspace member with the admin role. Controls member-management and workspace administration inputs beyond an ordinary member. Trusted for: managing non-owner members and invitations in that workspace.
- P5 Workspace owner: the user who owns the active workspace. Controls billing, subscription, and owner-only workspace inputs. Trusted for: billing and ownership changes for that workspace.
- P6 API-key client: a client presenting a `fm_live_` API key belonging to a user. Controls the bearer key and `businessId`/`limit` query inputs. Trusted for: read access granted to that key's user, subject to current entitlements.
- P7 Signed external service: Bachs, Composio, CloudHike Jobs/Computers, Neon Auth, Resend, and AI/search providers. Controls signed callbacks, OAuth and computer state, and provider responses. Trusted for: only its own correctly signed events and configured account interactions (assumed).
- P8 Platform operator/administrator: controls deployment configuration, environment variables, and administrator billing actions. Trusted for: operator configuration and audited administrator actions.

## Assets
- A1 Session and account identity: unauthorized access could expose a user's workspace, billing, and account settings.
- A2 Tenant data: businesses, leads including email addresses, outreach drafts and notes, notifications, and exports belonging to a workspace.
- A3 Billing and entitlements: plan, subscription state, credits, payment history, and access to paid features.
- A4 Credentials and provider secrets: session material, API keys, invitation tokens, webhook/job secrets, database and provider credentials present in server configuration.
- A5 Lead-run and outreach integrity: generated leads, drafts, pipeline state, and records sent to connected applications.
- A6 Cloud-computer browser sessions: social-network sign-ins held in the user's CloudHike computer Chrome profile (assumed).
- A7 Availability and provider budget: AI, search, email-finder, email, and cloud-computer usage that can consume quota or incur cost.
- A8 Audit and payment history: administrator actions, entitlement changes, payment-state history, and stored webhook events.

## Wanted
- W1 A tenant reads, changes, or exports another workspace's businesses or leads through a page, route, server action, or API key. Where: S3, S5. Why: tenant isolation protects A2 (assumed).
- W2 An unverified or signed-out principal reaches protected pages, actions, or APIs, or a member escalates to admin, owner, or billing control. Where: S1, S2, S6. Why: identity and role checks protect A1 and A3 (assumed).
- W3 A forged, replayed, or mismatched Bachs, Composio, CloudHike, or cron callback grants access, changes a lead, or starts work. Where: S7. Why: machine callbacks are publicly reachable by design (assumed).
- W4 A client manipulates price, plan, credits, checkout state, refunds, or webhook fulfilment to obtain paid features without a verified succeeded payment. Where: S6, S7. Why: billing and credit integrity protect A3 and A7 (assumed).
- W5 A user, business website, or discovered URL causes the server to fetch private, local, or otherwise unintended network destinations. Where: S9. Why: the crawler reaches attacker-chosen URLs (assumed).
- W6 Untrusted lead, page, or user content escapes into CSV, email, connected-app, or browser-click sinks with unsafe meaning. Where: S3, S8, S9. Why: imported content is later opened or acted on by people and external systems (assumed).
- W7 An API key works after revocation, on an ineligible or restricted account, or exposes another user's leads. Where: S5. Why: API keys are bearer credentials protecting A2 and A4 (assumed).
- W8 The cloud-computer agent performs an unintended post, message, follow, like, reply, or other consequential action in a signed-in social browser. Where: S9. Why: the browser holds P3's social sessions (assumed).

## Not wanted

## Validation
- V1 A finding names the principal, request or server action, handler path to the sink, and the invariant ID it violates.
- V2 A cross-tenant finding uses two distinct users or workspaces and shows the object IDs or payloads that crossed the boundary.
- V3 A webhook, job, or billing finding shows the signature, timestamp, provider-verification, state-transition, or deduplication step that was bypassed or failed.
- V4 A denial-of-service or cost finding shows the single principal action and the quota, credit, timeout, size, or provider-spend effect.
- V5 Check repository claims with `npm run test:billing`, `npm run test:workspace`, `npx tsc --noEmit`, and `npm run lint`; `npm test` requires a database per `SETUP.md`.

## Surfaces
### S1 Authentication, sessions, and protected app shell
- paths: `proxy.ts`, `app/api/auth/**`, `app/**/layout.tsx`, `lib/auth.ts`, `app/actions/auth.ts`, `app/actions/account.ts`
- reached by: P1, P3, P4, P5
- input: Neon Auth credentials and cookies, profile and password-change inputs, account-deletion input, session choices
- invariants:
  - I1 Unverified email/password accounts are treated as signed out. Enforced: `lib/auth.ts` `getCurrentUser`.
  - I2 `/api` requests pass Neon Auth middleware by default except the listed public prefixes for auth, webhooks, jobs, health, and v1. Enforced: `proxy.ts` `proxy`.
  - I3 Pages under the protected app layout redirect signed-out visitors to sign-in. Enforced: `app/**/layout.tsx` `AppLayout`.
  - I4 Account session views expose device, IP, and creation metadata but do not return session tokens. Enforced: `lib/auth.ts` `getAccountSessions`.
- sinks: session creation and refresh, profile and password changes, other-session sign-out, account deletion

### S2 Workspace membership and invitations
- paths: `app/actions/workspaces.ts`, `lib/workspaces.ts`
- reached by: P3, P4, P5
- input: invitee email, requested role, invitation token, target member and action, workspace-selection cookie
- invariants:
  - I1 The active workspace is selected only from the caller's memberships, even when a workspace cookie is present. Enforced: `lib/workspaces.ts` `getWorkspaceContext`.
  - I2 Only an owner or admin can invite, revoke, or manage members; only the owner can grant admin; admins cannot manage other admins; nobody can target the owner through member management. Enforced: `lib/workspaces.ts` `createWorkspaceInvitation`, `updateWorkspaceMember`, `revokeWorkspaceInvitation`.
  - I3 Invitation tokens are random, stored only as SHA-256 hashes, expire after seven days, and acceptance requires a pending unexpired token whose email matches the signed-in user and an available seat. Enforced: `lib/workspaces.ts` `createWorkspaceInvitation`, `acceptWorkspaceInvitation`.
  - I4 Only the workspace owner is treated as able to manage workspace billing. Enforced: `lib/workspaces.ts` `canManageWorkspaceBilling`.
- sinks: workspace membership and role writes, invitation creation and email delivery, workspace cookies

### S3 Tenant businesses, leads, outreach, notifications, and export
- paths: `app/api/business/**`, `app/api/dashboard/**`, `app/api/usage/**`, `app/api/notifications/**`, `app/api/leads/**`, `app/actions/business.ts`, `app/actions/leads.ts`, `app/actions/notifications.ts`, `lib/businesses.ts`, `lib/leads.ts`
- reached by: P3, P4, P5
- input: business and lead IDs, business details and website, filters and selected lead IDs, outreach drafts/status/notes, notification preferences
- invariants:
  - I1 A business resolves only when its `userId` equals the workspace owner derived from the caller's membership. Enforced: `lib/leads.ts` `getOwnedBusiness`.
  - I2 Business lists are scoped to businesses owned by the caller's workspace owner. Enforced: `lib/businesses.ts` `listReadyBusinesses`.
  - I3 Lead CSV and related exports are generated for the resolved owned business, and selected-ID export remains scoped to that business. Enforced: `app/api/leads/export/route.ts` `GET`, `lib/leads.ts` `exportLeadsByIds`.
  - I4 CSV cells neutralize leading spreadsheet-formula characters and escape quotes. Enforced: `app/api/leads/export/route.ts` `csvCell`.
  - I5 White-label export requires the server-resolved entitlement and is denied for restricted or suspended owners. Enforced: `app/api/leads/export/route.ts` `GET`.
- sinks: tenant database reads and writes, CSV download, outreach and lifecycle updates, notification-preference/email-alert configuration

### S4 Lead runs, schedules, and run-triggering entitlements
- paths: `app/api/leads/generate/**`, `app/api/leads/runs/**`, `app/actions/schedules.ts`, `lib/jobs/runner.ts`, `lib/jobs/scheduler.ts`, `lib/plans.ts`, `lib/credits.ts`
- reached by: P3, P4, P5, P7
- input: `businessId`, run mode and evergreen flag, run and schedule identifiers, schedule payloads
- invariants:
  - I1 Deep runs are rejected while deep search is disabled. Enforced: `app/api/leads/generate/route.ts` `POST`.
  - I2 A manual run requires the caller's owned, ready business and returns an already-active run instead of starting another. Enforced: `app/api/leads/generate/route.ts` `POST`, `lib/leads.ts` `getOwnedBusiness`, `getActiveRun`.
  - I3 Run creation reserves credits through `createLeadRun` before the runner is started. Enforced: `lib/leads.ts` `createLeadRun`, `lib/credits.ts` `reserveCreditsForRun`.
  - I4 Schedule counts above a plan limit are paused when entitlements are reduced or an account is suspended. Enforced: `lib/entitlements.ts` `pauseSchedulesAboveLimit`.
- sinks: lead-run creation and execution, credit reservation, AI/search/computer provider spend, CloudHike schedule registration, run polling and stop/resume

### S5 API keys and public v1 leads API
- paths: `app/api/v1/**`, `app/actions/api-keys.ts`, `lib/api-keys.ts`
- reached by: P3, P6
- input: bearer API key, API-key name, `businessId` and `limit` query parameters
- invariants:
  - I1 Raw API keys are generated with random bytes and stored only as SHA-256 hashes; lists expose only the key prefix and metadata. Enforced: `lib/api-keys.ts` `createUserApiKey`, `hashApiKey`, `listUserApiKeys`.
  - I2 API-key creation requires the server-resolved API-access entitlement. Enforced: `lib/api-keys.ts` `createUserApiKey`.
  - I3 Authentication rejects missing, malformed, unknown, or revoked keys and denies suspended, restricted, or non-API-access accounts. Enforced: `lib/api-keys.ts` `authenticateApiKey`.
  - I4 The v1 leads query is scoped to businesses whose `userId` is the authenticated key's user, with `limit` clamped to 1-100. Enforced: `app/api/v1/**` `GET`.
- sinks: lead-data read including email addresses, API-key creation and revocation, `lastUsedAt` updates

### S6 Billing, entitlements, credits, and administrator billing
- paths: `app/api/billing/**`, `app/api/admin/**`, `app/actions/plan.ts`, `lib/billing/**`, `lib/entitlements.ts`, `lib/credits.ts`, `lib/plans-config.ts`
- reached by: P3, P5, P8
- input: plan and cadence selections, checkout and payment identifiers, billing actions, credit-adjustment and entitlement-change reasons, form plan values
- invariants:
  - I1 Mutating billing routes require a same-origin request and workspace-owner billing permission. Enforced: `app/api/billing/checkout/route.ts` `POST`, `app/api/billing/topup/route.ts` `POST`, `app/api/billing/mobile-money/route.ts` `POST`, `app/api/billing/portal/route.ts` `POST`, `app/api/billing/cancel/route.ts` `POST`, `app/api/billing/reconcile/route.ts` `POST`, `app/api/billing/trial/route.ts` `POST`.
  - I2 Administrator billing actions require same-origin, a signed-in administrator, a validated action schema, and an audit-log record with a reason. Enforced: `app/api/admin/billing/route.ts` `POST`, `lib/entitlements.ts` `isAdminUser`.
  - I3 Direct plan toggling is allowed only outside production unless the plan-toggle environment setting is exactly true. Enforced: `app/actions/plan.ts` `changePlanAction`, `lib/jobs/scheduler.ts` `planToggleAllowed`.
  - I4 Payment-state transitions are validated and only a succeeded state is entitling. Enforced: `lib/billing/payment-state.ts` `canTransition`, `assertTransition`, `isEntitlingState`.
  - I5 Checkout fulfilment re-verifies the provider checkout before granting a plan or credits. Enforced: `lib/billing/verify.ts` `verifyCheckoutPayment`.
- sinks: Bachs checkout, subscription, portal, and lookup calls; plan, subscription, credit, and payment-history writes; billing emails; administrator credit adjustments and webhook replay

### S7 Webhooks, scheduled jobs, cron callbacks, and health
- paths: `app/api/webhooks/**`, `app/api/jobs/**`, `app/api/health/**`, `lib/jobs/config.ts`, `lib/jobs/cron-auth.ts`, `lib/jobs/runner.ts`
- reached by: P1, P7, P8
- input: raw webhook and job bodies, provider signatures and timestamps, run identifiers, cron bearer token, unauthenticated health requests
- invariants:
  - I1 Bachs webhooks require the configured secret and verify the signature over the raw body before event processing. Enforced: `app/api/webhooks/bachs/route.ts` `POST`.
  - I2 Composio webhooks require configuration and a webhook secret, then verify signature, ID, and timestamp before processing. Enforced: `app/api/webhooks/composio/route.ts` `POST`.
  - I3 Composio Gmail-reply processing matches leads only under businesses owned by the payload user whose email matches the sender. Enforced: `app/api/webhooks/composio/route.ts` `POST`.
  - I4 CloudHike job signatures are HMAC-SHA256 over timestamp and raw body, limited to a five-minute window, and compared in constant time. Enforced: `lib/jobs/config.ts` `verifyCloudhikeSignature`.
  - I5 Cron-authorized job endpoints accept either a valid CloudHike signature or the cron bearer secret compared in constant time. Enforced: `lib/jobs/cron-auth.ts` `isAuthorizedCron`.
  - I6 Health reports configuration presence and reasons without configuration values and uses `cache-control: no-store`. Enforced: `app/api/health/route.ts` `GET`.
- sinks: Bachs subscription and credit fulfilment, Composio expiry and Gmail-replied updates, lead runs, schedules, digests, dunning, billing reconciliation, database ping

### S8 Connected-app integrations
- paths: `app/api/integrations/**`, `app/actions/integrations.ts`, `lib/integrations/**`
- reached by: P3, P4, P5, P7
- input: integration provider, OAuth callback parameters, target configuration, lead identifier and provider for sync or Gmail-draft actions
- invariants:
  - I1 Integration connection requires a signed-in DB user, an allowlisted provider, and the provider entitlement check. Enforced: `app/api/integrations/connect/route.ts` `POST`, `lib/entitlements.ts` `assertCanConnectApp`.
  - I2 OAuth callbacks complete or reconcile connections only for the signed-in user and validated provider. Enforced: `app/api/integrations/callback/route.ts` `GET`.
  - I3 Integration configuration and lead-sync actions resolve entitlements for the workspace owner. Enforced: `app/actions/integrations.ts` `saveIntegrationConfigAction`, `syncLeadToIntegrationAction`.
  - I4 The preferred integrations callback origin is taken from configured public app URL settings before the request origin. Enforced: `app/api/integrations/connect/route.ts` `resolveOrigin`.
- sinks: Composio OAuth links and connected accounts, HubSpot, Google Sheets, Notion, and Slack synchronization, Gmail draft creation

### S9 AI ingestion, web crawling, and cloud computer
- paths: `lib/ai/**`, `lib/computer/**`, `app/api/computer/**`
- reached by: P2, P3, P7
- input: business website URL, agent-discovered URLs and page content, search and community results, social-page text and links, computer state and page previews
- invariants:
  - I1 Fetched URLs must normalize to public HTTP(S), and any resolved private or reserved address is refused. Enforced: `lib/ai/crawler.ts` `assertPublicUrl`, `isPrivateIp`.
  - I2 Page fetching uses manual redirects, revalidates every redirect target, allows at most five redirects, times out after ten seconds, and caps accepted HTML size. Enforced: `lib/ai/crawler.ts` `fetchHtml`.
  - I3 The page-fetch tool delegates fetching to the crawler's public-address guard. Enforced: `lib/ai/tools/fetch-page.ts` `fetchPageTool`.
  - I4 Cloud-computer expansion clicks are limited to allowlisted show-more/load-more/view-more labels, deny-listed labels, navigation/composer exclusion zones, and non-messaging/login/settings hrefs. Enforced: `lib/computer/client.ts` `clickExpander`.
  - I5 A cloud computer is obtained for an explicit user ID. Enforced: `lib/computer/client.ts` `getOrStartComputer`.
- sinks: outbound public-web, search, email-finder, and AI-provider requests; browser navigation and allowlisted clicks in signed-in social sessions; lead creation from remote content

## Global invariants
- G1 Tenant-owned business access derives the workspace owner from the caller's membership rather than trusting a supplied owner or business ID alone. Enforced: `lib/workspaces.ts` `getWorkspaceContext`, `lib/leads.ts` `getOwnedBusiness`.
- G2 Paid-feature decisions use server-resolved entitlements for the relevant user or workspace owner. Enforced: `lib/entitlements.ts` `resolveUserEntitlements`.
- G3 Secret-using server modules are marked server-only where present in the inspected libraries. Enforced: `lib/api-keys.ts`, `lib/workspaces.ts`, `lib/jobs/config.ts`.
- G4 Non-public API prefixes are guarded by the proxy while provider-authenticated prefixes are handled at their own routes. Enforced: `proxy.ts` `proxy`.
