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

## CI/CD pipeline (automated — this is how shipping works now)

```
feature branch ──push──▶ Vercel Preview (auto)
      │
      └─open PR to main─▶ CI: check (tsc+lint) · test (PG+migrations+npm test) · build
                                │  all green (branch protection enforces)
                                ▼
                          YOU click merge  ← the only manual step, and your approval
                                │
                                ▼
                    push to main ─▶ Vercel Production deploy (auto)
                                │
                                ▼
                    smoke job: poll /api/health until version == merged SHA,
                    assert database+jobs+ai ok ──fail──▶ rollback job promotes
                                │pass                previous prod deployment
                                ▼                     (+ GitHub issue, always)
                              SHIPPED
```

Daily flow: `git switch -c feat/x` → work → `npm run check && npm run doctor:prod`
→ push → open PR (template reminds you about env vars/migrations) → CI runs →
glance at preview → fix red CI → merge when green. That's the whole job.

Rules that make it crash-proof:

- **Never push directly to `main`** — branch protection requires the PR + green
  `check`/`test`/`build`. Emergency exception: GitHub → Settings → Branches →
  temporarily relax, fix, re-enable (and ask why next time).
- **Smoke before you celebrate**: merging isn't "live" until the `smoke` job on
  Actions passes. It polls `/api/health` (`version` = Vercel git SHA) so it
  can't pass against the *previous* deployment by accident.
- **Auto-rollback needs one secret** (optional but recommended): Vercel →
  Settings → Tokens → create a token → GitHub repo → Settings → Secrets and
  variables → Actions → add `VERCEL_TOKEN`. Without it the rollback job still
  opens a GitHub issue on smoke failure, then prints a warning and stops —
  you'd promote the previous deployment manually (Vercel → Deployments → ⋯ →
  Promote). Project/team IDs are already hardcoded in the workflow (non-secret).
- **`paymentsProducts` is a hard assert** (smoke + uptime): it became hard
  once `BACHS_WEBHOOK_SECRET` and every product ID were set in production
  (closed Dec 16). A missing webhook secret or product ID now blocks/fails
  deploys instead of warning.
- **Migrations ship expand-first**: additive SQL merges safely before/with code.
  Destructive changes need the two-step dance (expand → deploy → contract PR).
- Green CI ≠ deployed ≠ working. The three gates are independent on purpose.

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
truth is at `GET /api/health` → `checks.{database,jobs,payments,paymentsProducts,creditPacks,auth,ai,email,monitoring}`
(names only, no secrets). Only `database` can fail the health status.

## Being found (SEO + AI crawlers)

Already automated — you don't touch these per release:

- `app/robots.ts` allows Google/Bing + all major AI crawlers (GPTBot,
  ChatGPT-User, OAI-SearchBot, ClaudeBot family, PerplexityBot/User,
  Google-Extended, Applebot-Extended, Meta-ExternalAgent/Fetcher, cohere-ai,
  Amazonbot, DuckAssistBot, YouBot, MistralAI-User, CCBot, IAArchiver) on
  public pages, blocks private/app/API paths for everyone, and points at the
  sitemap. The CI `smoke` job fails the deploy if robots/sitemap/llms break.
- `app/sitemap.ts` lists every public route (`lib/seo/site.ts:PUBLIC_ROUTES`)
  + blog posts. **New marketing page? Add its path to `PUBLIC_ROUTES`** or it
  won't be in the sitemap.
- `/llms.txt` is generated from the live plan catalog + public routes — keep
  AI-facing facts there accurate.
- JSON-LD (Organization/WebSite/SoftwareApplication, offers generated from
  `PLAN_CATALOG`) ships in the root layout.
- **IndexNow**: after each prod deploy, CI submits every sitemap URL to
  `api.indexnow.org` (Bing/Yandex pick them up in minutes). Key file:
  `public/<key>.txt` — never delete/rotate without updating `.github/workflows/ci.yml`.

One-time manual steps (yours, ~5 min):

1. **Google Search Console** (search.google.com/search-console): add property
   `flowmuse.app`, verify via HTML meta tag — copy the token into Vercel env
   `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` (Production), redeploy via any PR
   merge. Then Sitemaps → submit `https://flowmuse.app/sitemap.xml`.
2. **Bing Webmaster Tools**: same with `NEXT_PUBLIC_BING_SITE_VERIFICATION`
   (or import from GSC — one click). IndexNow covers Bing indexing after that.
3. After domain cutovers, re-check Google OAuth redirect URIs include the new
   domain if Google sign-in is offered.

## Production readiness — known items

Verified live (Dec 2026 audit): custom domain + TLS, Vercel prod env complete
except items below, CloudHike crons firing, Google sign-in on own OAuth
credentials, Resend deliverability proven by test send (200), Sentry DSN set,
prod deps: 0 high vulnerabilities.

Manual items only you can close:

| Item | Action | Until then |
| --- | --- | --- |
| ~~Signups paused~~ ✅ removed (Dec 24) | The `SIGNUPS_ENABLED` code gate is gone; signups are always on. Keep Neon "Sign-up with Email" ON and email verification required. To pause signups again, turn off "Sign-up with Email" in Neon Console → Settings → Better Auth | — |
| ~~`BACHS_WEBHOOK_SECRET`~~ ✅ done (Dec 14) | Endpoint `whe_GPgF7heICesUoRiY` created via API (`POST /v1/webhooks/endpoints`, 22 events), secret stored in Vercel Production, verified live: unsigned probe → `400 Invalid webhook signature` | — |
| Vercel token rotation | Create new project-scoped token → paste into GitHub `VERCEL_TOKEN` secret yourself → revoke the old token (it passed through chat once) | Rollback works; rotate for hygiene |
| Branch protection | GitHub Pro ($4/mo) enables required-PR + green-checks enforcement on private `main` | Process-based: PR + CI + your merge click (AGENTS.md) |
| Preview parity | Previews lack Bachs vars + Neon trusted domains (by design — no live charges/stable auth on throwaway URLs) | Email sign-in + previews fine; Google sign-in/checkout production-only |
| Composio integrations | Set `COMPOSIO_API_KEY` (+ webhook secret) in Vercel if you want HubSpot/Sheets/Slack etc. | Integration connect surfaces error gracefully |
| 8 moderate npm vulns (cheerio chain) | `npm audit fix` in a dedicated PR after the security sweep lands, with tests green | Moderate only; no high prod vulns |
| Security sweep branch | 54-file hardening pass integrated with current main (auth conflict resolved) and opened as PR #14 — merge when CI green | Prod runs the pre-sweep build; rollback armed |

Automated monitoring: `.github/workflows/uptime.yml` checks `/api/health`
every 30 min and opens ONE deduped GitHub issue on failure (close it when
fixed). The deploy-time `smoke` job covers the deploy moment; uptime covers
everything between deploys.

## Background jobs — who calls what

All live under `/api/jobs/*`. CloudHike Jobs signs calls with
`JOBS_API_KEY` (HMAC, 5-min window). Two endpoints also accept
`Authorization: Bearer $CRON_SECRET` so any external cron (incl. Vercel Cron)
can drive them.

| Endpoint               | Trigger            | Auth                              | Purpose |
| ---------------------- | ------------------ | --------------------------------- | ------- |
| `lead-agent`           | per run (dispatch) | CloudHike signature only          | Takes one lead search and answers at once; the agent finishes it after the response (≤5 min). Idempotent claim. |
| `webhook`              | per finished job   | CloudHike signature only          | Repairs runs a job left non-final. An accepted run is left to the agent. |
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

**“The URL answered 524.”**
Cloudflare proxies `APP_URL` and answers 524 (`error code: 524`) to any origin
response it holds open past its proxy timeout; CloudHike then fails the job with
that message and the run shows it. `/api/jobs/lead-agent` must answer at once
(`202 { accepted: true }`) and run the agent after the response — never wait for
the result inside the request. Confirm in the CloudHike Runs page that the job
lasts milliseconds, not more than 100 s. The Vercel logs then show every stage
by `runId`: `[jobs/lead-agent] acknowledged … durationMs=`,
`[lead-agent] … claimed/… status=succeeded|failed … durationMs=`, and
`[jobs/webhook] acknowledged|repaired … durationMs=`.

**“Checkout button errors”**
Almost always a missing Bachs product ID for that plan/cadence.
`/api/health` → `paymentsProducts` lists exactly which.

**“Emails not arriving”**
`RESEND_FROM_EMAIL` must be on a verified domain. Auth emails are Neon
Console SMTP settings, *not* Resend env vars — different system.

**Rollback**
- Feature-level: flip `DEEP_SEARCH_ENABLED` in `lib/plans-config.ts` (relaunch
  also needs `ENABLE_CLOUD_COMPUTER=true` + `COMPUTERS_API_*`), redeploy.
- Release-level: automatic — the CI `rollback` job promotes the previous
  production deployment when smoke fails (needs `VERCEL_TOKEN`, see pipeline
  above). Manual equivalent: Vercel → Deployments → ⋯ → Promote on the last
  good one. DB migrations are additive-first; never run a destructive
  migration without a backup plan.

## Don't-touch list (solo survival rules)

- `lib/billing/subscriptions.ts` (~70 KB) — the billing core. It has test
  coverage; change it only with `npm test` green before and after.
- `lib/ai/computer-agent.ts` — frozen while Deep search is paused. Don't
  “quickly unpause” it; relaunch is flag + env + legal/platform review.
- Production env vars and `main` — per `AGENTS.md`, both need your explicit
  approval, every time. Branch → preview → verify → merge.

## Shipping cadence (what "done" meant for the launch cleanup)

The 154-file uncommitted launch tree was committed in four slices on
`feat/launch-readiness` (billing → workspaces/admin → core app → landing),
merged to `main`, and production env + CloudHike crons were verified live
(reconcile returned 200 in prod). Repeat that shape for any big batch:
small topic slices, each: `npm run check && npm run doctor:prod` locally,
CI green on the PR, preview URL verified, *then* merge. Never one
mega-commit of everything.
