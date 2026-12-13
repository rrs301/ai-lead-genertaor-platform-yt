# Flowmuse Solo Runbook

One operator (you), one canonical way to run everything. If a process isn't
written here, it's not part of launch operations.

## The short version

| Concern      | Truth                                                        |
| ------------ | ------------------------------------------------------------ |
| Hosting      | **Vercel** (live SaaS). There is no Render deploy.           |
| Database     | Neon Postgres via Drizzle. `DIRECT_URL` migrates, `DATABASE_URL` (pooled) serves. |
| Auth         | Neon Auth (Managed Better Auth).                           |
| Payments     | Bachs subscriptions + top-ups. Webhook is the source of truth. |
| AI runs      | Requesty (Kimi). Quick search only at launch; Deep/computer is paused. |
| Background   | CloudHike Jobs in production; in-process `after()` locally. |
| Monitoring   | `/api/health` (config truth) + Sentry (errors, if DSN set). |

## Daily commands (the only ones you need)

```bash
npm run doctor        # env sanity for local dev (names only, never values)
npm run doctor:prod   # env sanity for production — run before every release
npm run check         # typecheck + lint
npm test              # billing/workspace/DB tests (needs a Postgres DATABASE_URL)
npm run build         # production build (CI also runs this)
npm run db:migrate    # apply Drizzle migrations — check the target DB first!
```

`CI` (`.github/workflows/ci.yml`) runs typecheck, lint, build, then the full
DB test suite on a throwaway Postgres. Green CI ≠ deployed. Deploys happen by
merging a reviewed branch to `main` (see `AGENTS.md` — never push straight to
production without your own explicit approval).

## Environment variables

56 keys live in `.env.example`. Only these groups can break you:

1. **Run** — `DATABASE_URL`, `DIRECT_URL`, `NEON_AUTH_BASE_URL`,
   `NEON_AUTH_COOKIE_SECRET`, `REQUESTY_API_KEY`, one public app URL
   (`APP_URL` preferred; `NEXT_PUBLIC_APP_URL`/`NEXT_PUBLIC_SITE_URL` are fallbacks).
2. **Sell** — `BACHS_API_KEY`, the 7 product IDs, `BACHS_WEBHOOK_SECRET`.
   A missing product ID doesn't break the site — it breaks *that checkout*.
3. **Jobs (prod)** — `JOBS_API_URL`, `JOBS_API_KEY`, public `APP_URL`.
   Missing any of these silently downgrades production to the local runner.
4. **Email** — `RESEND_API_KEY` + verified `RESEND_FROM_EMAIL`.

Everything else is optional enhancement (Tavily, Hunter, Composio, Sentry…).
`npm run doctor:prod` prints exactly which group is incomplete. The same
truth is at `GET /api/health` → `checks.{database,jobs,payments,paymentsProducts,auth,ai,email,monitoring}`
(names only, no secrets). Only `database` can fail the health status.

## Background jobs — who calls what

All live under `/api/jobs/*`. CloudHike Jobs signs calls with
`JOBS_API_KEY` (HMAC, 5-min window). Two endpoints also accept
`Authorization: Bearer $CRON_SECRET` so any external cron (incl. Vercel Cron)
can drive them.

| Endpoint               | Trigger            | Auth                              | Purpose |
| ---------------------- | ------------------ | --------------------------------- | ------- |
| `lead-agent`           | per run (dispatch) | CloudHike signature only          | Runs one lead search (≤5 min). Idempotent claim. |
| `webhook`              | per finished job   | CloudHike signature only          | Repairs runs a job left non-final. |
| `scheduled-run`        | user schedules     | CloudHike signature only          | Fires a recurring search. Paused Deep schedules run as Quick. |
| `notification-digest`  | per user (daily)   | CloudHike signature only          | Daily email digest for one user. |
| `billing-reconcile`    | cron (e.g. hourly) | CloudHike **or** `CRON_SECRET`    | Recovers checkouts whose webhook never arrived. Never fails a payment on a timer. |
| `dunning`              | cron (daily)       | CloudHike **or** `CRON_SECRET`    | Past-due reminders, paid-feature restriction, expiry. |

**To change a cadence:** edit the CloudHike schedule (or your external cron)
— the endpoints are stateless. **To test locally:** use the in-app
“Run now” on schedules; job endpoints reject unsigned calls by design.

## Incident playbooks

**“A user paid but their plan didn't upgrade”**
1. Check Bachs: did the webhook fire? (`/api/webhooks/bachs`, secret =
   `BACHS_WEBHOOK_SECRET`).
2. Call `POST /api/jobs/billing-reconcile` (cron auth) — it applies whatever
   Bachs reports for pending checkouts.
3. Check `/admin/billing` (needs your email in `ADMIN_EMAILS`).

**“Searches stuck / running forever”**
Stale queued/running runs expire after 7 minutes and refund reserved credits
automatically (`expireStaleLeadRuns`). If many runs fail: check
`/api/health` (`ai`, `jobs`), then Sentry. If `jobs.ok` is false in
production, runs are using the fragile local runner — fix `JOBS_*`/`APP_URL`.

**“Checkout button errors”**
Almost always a missing Bachs product ID for that plan/cadence.
`/api/health` → `paymentsProducts` lists exactly which.

**“Emails not arriving”**
`RESEND_FROM_EMAIL` must be on a verified domain. Auth emails are Neon
Console SMTP settings, *not* Resend env vars — different system.

**Rollback**
- Feature-level: flip `DEEP_SEARCH_ENABLED` in `lib/plans-config.ts` (relaunch
  also needs `ENABLE_CLOUD_COMPUTER=true` + `COMPUTERS_API_*`), redeploy.
- Release-level: redeploy the previous Vercel deployment. DB migrations are
  additive-first; never run a destructive migration without a backup plan.

## Don't-touch list (solo survival rules)

- `lib/billing/subscriptions.ts` (~70 KB) — the billing core. It has test
  coverage; change it only with `npm test` green before and after.
- `lib/ai/computer-agent.ts` — frozen while Deep search is paused. Don't
  “quickly unpause” it; relaunch is flag + env + legal/platform review.
- Production env vars and `main` — per `AGENTS.md`, both need your explicit
  approval, every time. Branch → preview → verify → merge.

## Current-tree warning (one-time cleanup)

The working tree carries a large amount of uncommitted launch work (billing,
workspaces, admin, pricing). Until it's committed in reviewed slices, every
deploy decision is harder than it should be. Suggested order:

1. Billing + migrations + tests → commit, push branch, Vercel preview.
2. Workspaces/admin/settings → commit, preview.
3. Landing/pricing polish → commit, preview.
4. Deep-search pause (this change) → commit on its own branch.

Each slice: `npm run check && npm run doctor:prod` locally, CI green, preview
URL verified, *then* merge. Never one mega-commit of everything.
