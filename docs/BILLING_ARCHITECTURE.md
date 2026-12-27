# FlowMuse Commercial, Billing & Credit Architecture

This document covers setup, deployment, operations, Bachs capabilities/limitations, rollback procedures, and testing for FlowMuse's subscription, credit ledger, and cost-protection infrastructure.

---

## 1. Pricing & Credit Model

All plan allowances are monthly search credits defined authoritatively in [lib/plans-config.ts](../lib/plans-config.ts):

| Plan | Monthly Price | Annual Price (20% off, prepaid) | Monthly Credits | Max Leads / Search | Businesses | Seats | Active Schedules |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Free** | \$0/mo | — | 3 | 5 | 1 | 1 | 0 (Quick search only) |
| **Starter** | \$29/mo | \$276/yr (\$23/mo equiv.) | 10 | 10 | 1 | 1 | 1 weekly |
| **Growth** | \$79/mo | \$756/yr (\$63/mo equiv.) | 30 | 30 | 3 | 3 | Up to 5 (daily/weekdays/weekly) |
| **Agency** | \$199/mo | \$1,908/yr (\$159/mo equiv.) | 75 | 50 | 10 | 10 | Up to 20 |
| **Pro (Legacy)** | Grandfathered | Grandfathered | 30 (40 annual) | 50 | 10 | 3 | Up to 5 |

### Credit Rules
- **Quick search & Evergreen SEO**: `1` credit.
- **Deep search** (Starter+): `3` credits.
- **Consumption order**:
  1. Monthly subscription credits (or active Growth trial credits while trialing) are consumed first.
  2. Purchased top-up packs (Boost `5` credits for `\$19`, Sprint `15` for `\$49`, Scale `40` for `\$119`, all 12-month expiry) are consumed last in FIFO expiry order.
- **Atomic Reservation & Refunds**:
  - Credits are locked with `pg_advisory_xact_lock` inside a PostgreSQL transaction before a run is queued (`reserveCreditsForRun` in [lib/credits.ts](../lib/credits.ts)).
  - Qualifying failures (system/provider error or timeout with `0` leads discovered and not manually stopped) automatically refund reserved credits.
  - If a Deep search cannot run the cloud-browser phase (`computerUsed === false`), the `2`-credit deep surcharge is refunded automatically.
  - Completed searches with 0 buyer matches are not refunded.

---

## 2. Environment Variables

Configure these server-only variables in `.env.local` or your deployment platform:

```env
# Bachs API & Webhooks
BACHS_API_KEY=sk_live_... # or sk_sandbox_... in test environments
BACHS_WEBHOOK_SECRET=whsec_...
BACHS_CHECKOUT_SUCCESS_URL=https://your-domain.com/billing?checkout=success
BACHS_CHECKOUT_CANCEL_URL=https://your-domain.com/billing?checkout=cancelled

# Bachs Recurring & Top-Up Product IDs
BACHS_STARTER_MONTHLY_PRODUCT_ID=
BACHS_STARTER_YEARLY_PRODUCT_ID=
BACHS_GROWTH_MONTHLY_PRODUCT_ID=
BACHS_GROWTH_YEARLY_PRODUCT_ID=
BACHS_AGENCY_MONTHLY_PRODUCT_ID=
BACHS_AGENCY_YEARLY_PRODUCT_ID=
BACHS_TOPUP_5_PRODUCT_ID=
BACHS_TOPUP_15_PRODUCT_ID=
BACHS_TOPUP_40_PRODUCT_ID=

# Legacy Pro Support (preserve existing subscribers)
BACHS_PRO_MONTHLY_PRODUCT_ID=
BACHS_PRO_YEARLY_PRODUCT_ID=

# Transactional Billing Emails (Resend)
RESEND_API_KEY=
RESEND_FROM_EMAIL="FlowMuse <billing@yourdomain.com>"

# Administrator RBAC & Scheduled Dunning
ADMIN_EMAILS=founder@yourdomain.com
CRON_SECRET=your-random-cron-secret
```

---

## 3. Bachs Product & Webhook Setup

1. Create 9 products in the Bachs Dashboard (or via `@bachs/sdk` `products.create`):
   - Starter Monthly (`\$29.00`, interval `month`, frequency `1`)
   - Starter Yearly (`\$276.00`, interval `year`, frequency `1`)
   - Growth Monthly (`\$79.00`, interval `month`, frequency `1`)
   - Growth Yearly (`\$756.00`, interval `year`, frequency `1`)
   - Agency Monthly (`\$199.00`, interval `month`, frequency `1`)
   - Agency Yearly (`\$1,908.00`, interval `year`, frequency `1`)
   - Boost Top-Up (5 credits, `\$19.00`, one-time)
   - Sprint Top-Up (15 credits, `\$49.00`, one-time)
   - Scale Top-Up (40 credits, `\$119.00`, one-time)
2. Copy each product ID into the corresponding `BACHS_*_PRODUCT_ID` environment variable. Checkout prices and totals are read from the configured Bachs product (`getAuthoritativePlanPrice`), never trusted from client state.
3. Configure the Bachs webhook endpoint:
   - **URL**: `https://your-domain.com/api/webhooks/bachs`
   - **Events**: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.canceled`, `customer.subscription.expired`, `customer.subscription.past_due`, `invoice.paid`, `invoice.payment_failed`, `invoice.upcoming`, `collection.succeeded`, `collection.failed`, `checkout.completed`, `payment.succeeded`, `payment.failed`, `payment.refunded`, `payment.partially_refunded`, `payment.disputed`.
   - Copy the signing secret to `BACHS_WEBHOOK_SECRET`.

---

## 4. Supported vs. Unsupported Bachs Capabilities

Verified directly against `@bachs/sdk` v2.0.0:

| Capability | Status in Bachs SDK | FlowMuse Handling |
| --- | --- | --- |
| Hosted Checkout (subscriptions & top-ups) | Supported (`checkoutSessions.create/get`) | Implemented in `/api/billing/checkout` and `/api/billing/topup` with UUID idempotency keys. |
| **Restricting a checkout to payment methods** | Supported — `payment_method_types: PaymentMethodCorridor[]` on `checkoutSessions.create`. There is **no** preselection/`preferred` parameter and no per-brand (MTN vs Airtel) granularity in the SDK or the API. | Every checkout is created with exactly one corridor chosen by the customer in the payment-method picker: `USD_CARD` for subscriptions and card top-ups, `MOMO_<currency>` for a prepaid mobile money period or a mobile money top-up. The value is validated server-side against `lib/payment-methods.ts` and never taken from the client unverified. See §8.1. |
| Signed Webhooks (`X-Bachs-Signature-V2`) | Supported (`webhooks.constructEvent`) | Verified on raw request bytes with timestamp tolerance, event persistence, and idempotency. |
| Period-end & immediate cancellation | Supported (`subscriptions.cancel`) | Both supported in `/api/billing/cancel`. The cancel dialog collects an **optional cancellation reason** (preset or free text, capped at 200 chars by the body schema) which is stored in `subscriptions.cancel_reason` and forwarded to Bachs. |
| Hosted Customer Portal (card updates/invoices) | Supported (`customerPortal.createSession`) | Implemented in `/api/billing/portal`. The billing console opens it for **resuming a pending cancellation** and for **per-transaction receipt/invoice links** in payment history (Bachs exposes no hosted invoice or receipt URLs). |
| Subscription & payment lookup | Supported (`subscriptions.get/list`, `payments.get/list`) | Used by `/api/billing/reconcile` and `/admin/billing`. |
| **In-place plan upgrade/downgrade / proration** | **Not exposed in SDK** | Upgrades & cadence switches start a new verified Bachs checkout and auto-cancel the superseded subscription once the new one activates (preventing double billing). Downgrades schedule period-end cancellation with clear explanation. |
| **Programmatic subscription reactivation** | **Not exposed in SDK** | The billing console shows a **Resume subscription** button while a cancellation is pending (gated on a real Bachs subscription + customer); it opens the Customer Portal where the customer resumes. Mobile-money prepaid periods have no Bachs subscription to resume, so they never show the button. Expired/canceled subscriptions start a new checkout. |
| **API-triggered refunds & manual retry** | **Not exposed in SDK** | Refunds are issued in the Bachs Dashboard and synced via refund webhooks; Bachs owns automated renewal retries. |

---

## 5. Dunning & Grace-Period Policy

Configured via `DUNNING_POLICY` in [lib/plans-config.ts](../lib/plans-config.ts):
- **Day 0** (`invoice.payment_failed`): Records failed transaction, transitions state to `past_due`, displays persistent billing banner, sends immediate recovery email with Bachs Customer Portal link.
- **Days 1–3**: Provider-managed retries run; customer keeps access with persistent warning.
- **Day 4**: `/api/jobs/dunning` sends reminder email (`payment_recovery_reminder`, deduplicated).
- **Day 7**: `paidFeaturesRestricted` activates — blocks new Deep searches, recurring schedules, new integrations, and API calls while preserving all leads, businesses, and billing/portal access.
- **Day 10+**: Reconciles with Bachs first; if still unpaid/canceled, downgrades account to Free (`expired`), pauses schedules, and preserves all historical data.

Schedule `/api/jobs/dunning` daily via CloudHike Jobs or cron (`Authorization: Bearer $CRON_SECRET`).

---

## 6. Legacy Pro Migration

Existing `"pro"` accounts are preserved in the `user_plan` enum and never silently downgraded:
- Inspect pending migrations at `/admin/billing` under **Legacy Pro Migration Report**.
- Trigger migration safely per-account (`migrateLegacyProUser`) to lock in annual/monthly commitments (`legacyProEntitlement`) or move already-ended subscriptions to Free while preserving billing history.

---

## 7. Deployment & Rollback Strategy

### Deployment
1. Run `npm run db:migrate` against the production database (`DIRECT_URL`) to apply `drizzle/0010_billing_and_credits.sql`.
2. Deploy the application with all `BACHS_*` and `ADMIN_EMAILS` environment variables set.
3. Verify `/api/health` returns `200 OK` and test a sandbox webhook delivery.

### Rollback
- **Application rollback**: Redeploy the previous release; `drizzle/0010_billing_and_credits.sql` is additive (`ALTER TYPE ... ADD VALUE`, new tables, nullable/defaulted columns) so existing `users`, `businesses`, `leads`, and `lead_runs` remain intact.
- **Webhook safety**: If a webhook bug occurs, disable the endpoint or return 500; failed events are stored in `bachs_webhook_events` and can be safely replayed from `/admin/billing` after deploying a fix.

---

## 8. Mobile money payments (prepaid periods)

Bachs collects mobile money in nine currencies: GHS, KES, TZS, UGX, RWF, MWK, ZMW, XAF and XOF. Bachs can renew only cards, so a mobile money payment buys **one prepaid plan period** or **one credit top-up pack** and never creates a subscription.

- **Route**: `POST /api/billing/mobile-money` with `{ kind: "plan", plan, cadence }` for a plan period, or `{ kind: "topup", pack }` for a credit pack (`boost` | `sprint` | `scale`, default `boost`). It creates a raw-priced checkout (`pricing`, no product) and sets `payment_method_types` to the mobile money corridors. No Bachs product is needed for this flow. Plan checkouts are normally started through the unified `POST /api/billing/checkout` with `paymentMethod` (§8.1); this route stays available for top-up packs and for older clients.
- **Fulfilment**: the signed webhook (`collection.succeeded` or `checkout.completed`) grants the plan for 1 month (monthly) or 12 months (yearly), sets `subscription_state = active`, `bachs_cancel_at_period_end = true` and a period end. The entitlement check returns the account to Free after that date. A credit pack adds its own size (5, 15 or 40 credits, resolved server-side from the pack slug in the checkout metadata) with the shared 12-month expiry.
- **Renewal**: the customer pays again. There is no auto-charge.
- **Guard**: a user with an active card subscription cannot start a mobile money checkout. Cancel the card subscription first.
- **Bachs account settings**: enable mobile money and Adaptive Pricing. The checkout is priced in USD and lets the customer pay the local equivalent. Without Adaptive Pricing the checkout fails with `CHECKOUT_RESTRICTION_LEAVES_NO_PAYMENT_METHOD`, and the route returns a clear message.
- **Return URLs**: `getBillingReturnUrls()` uses `BACHS_CHECKOUT_SUCCESS_URL` / `BACHS_CHECKOUT_CANCEL_URL` when they are public, else `<APP_URL>/billing?checkout=success|cancelled`. Bachs refuses a localhost URL, so a local URL is dropped.

### 8.1 Payment-method selection at checkout

Clicking **Subscribe** opens `components/app/billing/payment-method-dialog.tsx` instead of redirecting immediately. The customer picks one option and Continue starts a hosted checkout restricted to that option's corridor. The credit-pack picker on the same page (Boost / Sprint / Scale) opens the same dialog (`kind: "topup"`, `pack: <slug>`); Continue then posts to `POST /api/billing/topup` with `{ pack }` for a card and to `POST /api/billing/mobile-money` with `{ kind: "topup", pack }` for a mobile money market — the two routes the top-up already used, so the picker only decides which one starts.

- **Catalog**: `lib/payment-methods.ts` is shared by client and server. It derives one option per Bachs corridor — `card` → `USD_CARD`, plus one `MOMO_<currency>` option per market in `MOBILE_MONEY_MARKETS` — and exposes `isSupportedPaymentMethod()` / `paymentMethodCorridor()` for validation. Brand marks come from authentic SVGs in `public/payments/` (Visa, Mastercard, Amex, M-Pesa, MTN MoMo, Airtel Money, Orange Money); brands without an official asset (Telecel, AirtelTigo, Tigo, TNM, Moov) appear as plain text only.
- **Server validation**: `POST /api/billing/checkout` accepts `paymentMethod`, parses it with `parsePaymentMethod()`, and rejects unknown values with `400` — never silently substituting. The idempotency key includes the method (`checkout-<method>-<user>-<uuid>`), so a retry can never replay a session created for a different method.
- **Restriction, not preselection**: Bachs has no preselect parameter, so the selected corridor is enforced with `payment_method_types: [corridor]`. Verified live via `bachs accounts get-checkout-settings`: `USD_CARD` and all nine `MOMO_*` corridors are enabled on the FlowMuse account, with `adaptive_pricing: true`.
- **Card vs mobile money**: card checkouts keep `product_cart` + `billing_currency` (recurring subscription). Mobile money checkouts use raw `pricing` with `kind: "plan_period"` metadata (one prepaid period, no auto-renewal) and are refused with `409` while an active card subscription exists.
- **No DB migration**: the chosen method is stored in the checkout's `metadata.payment_method` and returned to the client; entitlement fulfilment is unchanged.

---

## 9. Payment lifecycle, verification and recovery

Every checkout and payment moves through one server-owned state machine in [lib/billing/payment-state.ts](../lib/billing/payment-state.ts): `created`, `initiated`, `pending`, `processing`, `requires_action`, `succeeded`, `failed`, `cancelled`, `expired`, `requires_review`, `refunded`, `partially_refunded`, `disputed`. Moves that are not listed are rejected (`PaymentStateError`), and every move is appended to `payment_status_history` with a unique dedupe key, so repeated webhooks cannot write twice.

Rules enforced in code:

- Only `succeeded` grants a plan or credits (`isEntitlingState`).
- A browser redirect, a query string or a webhook body alone never grants access.
- `checkout.completed` with `payment_status = no_payment_required` grants nothing.
- `checkout.expired` marks the session expired. It never cancels a charge.
- A late success is accepted from `failed`, `cancelled` or `expired`.
- `collection.underpaid` is recorded as a failed attempt with `failure_code = underpaid`.

Server-side verification ([lib/billing/verify.ts](../lib/billing/verify.ts)) reads the provider checkout (`checkoutSessions.get`) and compares the collected state, amount (integer minor units) and currency with the stored checkout. Results:

| Result | Action |
| --- | --- |
| Confirmed and matching | Fulfil through the normal transaction |
| Amount, currency or amount-missing mismatch | Mark the checkout `requires_review`, grant nothing, log for investigation, return 200 so Bachs stops retrying |
| Not paid yet, or provider unavailable | Throw, so the route answers 500 and Bachs retries the delivery |

Recovery:

- `POST /api/jobs/billing-reconcile` (Bearer `CRON_SECRET`, same auth as dunning) scans checkouts open longer than `BILLING_PENDING_CHECKOUT_MINUTES` (default 15) and asks the provider for the real status. A confirmed payment goes through the same verified fulfilment path once, with a stable internal event id. A timer never marks a payment failed.
- `GET /api/billing/status` returns the caller's own checkouts and the live provider status, for the "Check payment status" action. A checkout id that belongs to another user answers 404.

Operational notes:

- Apply `drizzle/0012_payment_lifecycle.sql` before deploying this code (`npm run db:migrate` against `DIRECT_URL`). It only adds columns and one table.
- Schedule `/api/jobs/billing-reconcile` every 10–15 minutes.
- Unresolved or mismatched checkouts appear in `payment_status_history` and in the admin billing view.

---

## 10. Running Tests

```bash
# Typecheck and lint
npx tsc --noEmit
npm run lint

# Run automated billing, credit ledger, webhook, and entitlement tests
node --conditions=react-server --test tests/*.test.ts
```
