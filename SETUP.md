# Setup Guide: All APIs, Step by Step

This guide takes you from a fresh clone to a running app, with every API key it uses.
Plan on about 15 minutes for the required setup. Everything marked **optional** can wait.

| # | Service | Env vars | Required? | What breaks without it |
|---|---------|----------|-----------|------------------------|
| 1 | PostgreSQL | `DATABASE_URL`, `DIRECT_URL` | **Yes** | The app can't store users, businesses or leads |
| 2 | Neon Auth + Resend SMTP | `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`; SMTP configured in Neon Console | Auth **Yes**; Resend recommended for production | No sign-in, verification or reset email delivery |
| 3 | Requesty AI | `REQUESTY_API_KEY` (+ optional `REQUESTY_*` settings) | **Yes** | Business analysis and lead generation fail |
| 4 | Tavily | `TAVILY_API_KEY` | Optional | Web search falls back to DuckDuckGo |
| 5 | SearXNG | `SEARXNG_URL` | Optional | No last-resort search fallback |
| 6 | Hunter.io | `HUNTER_API_KEY` | Optional | Fewer emails found for leads |
| 7 | Reddit app | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | Optional | Reddit search can fail if Reddit blocks your server's IP |
| 8 | GitHub token | `GITHUB_TOKEN` | Optional | GitHub issue search hits rate limits sooner |
| 9 | CloudHike Cloud Computer | `COMPUTERS_API_URL`, `COMPUTERS_API_KEY` | Optional | **Deep search** only runs the public-web phase |
| 10 | CloudHike Jobs | `JOBS_API_URL`, `JOBS_API_KEY`, `APP_URL` | Production only | Schedules don't run on their own; runs stay in-process |
| 11 | Bachs subscriptions | `BACHS_API_KEY`, `BACHS_PRO_MONTHLY_PRODUCT_ID`, `BACHS_PRO_YEARLY_PRODUCT_ID`, `BACHS_WEBHOOK_SECRET` | Optional until charging for Pro | Checkout and subscription access are unavailable |
| 12 | Composio | `COMPOSIO_API_KEY` (+ optional `COMPOSIO_WEBHOOK_SECRET`, `COMPOSIO_AUTH_CONFIG_*`) | Optional | Connected apps (`/apps`: HubSpot, Google Sheets, Notion, Slack, Gmail drafts) is unavailable |

> **Security:** every key below is server-only. Put them in `.env.local` (already git-ignored).
> Never prefix them with `NEXT_PUBLIC_`, never commit them, never paste them into client code.

---

## Step 0: Prerequisites

- **Node.js 22+** (`node -v`; the Bachs SDK requires Node 22 or newer)
- **npm** (ships with Node)
- **Git**
- A **Neon** account for Postgres and Managed Auth. CloudHike is optional for cloud-computer search and production jobs.

## Step 1: Install and create your env file

```bash
git clone <your-repo-url>
cd leads-generator-agent-starter-project
npm install
cp .env.example .env.local
```

From here on, every value goes into **`.env.local`**.

---

## Step 2: PostgreSQL database (required)

The app uses Drizzle ORM with Postgres. Pick **one** option.

### Option A: CloudHike Postgres (easiest)

1. Sign in at <https://cloudhike.dev> and create a project (or open an existing one).
2. Deploy the **Database (Postgres)** service.
3. Open the project's environment/connection details and copy the connection string.
4. In `.env.local`:
   ```env
   DATABASE_URL=postgresql://...   # pooled connection, used by the app
   DIRECT_URL=postgresql://...     # direct connection, used by migrations
   ```
   If you're given only one URL, use it for both.

### Option B: Local Postgres

1. Install Postgres (`brew install postgresql@16 && brew services start postgresql@16` on macOS, or use Docker:
   `docker run -d --name flowmuse-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16`).
2. Create a database: `createdb flowmuse` (or `docker exec -it flowmuse-db createdb -U postgres flowmuse`).
3. In `.env.local`:
   ```env
   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/flowmuse
   DIRECT_URL=postgresql://postgres:postgres@localhost:5432/flowmuse
   ```

### Apply the schema

```bash
npm run db:migrate
```

This applies every migration in [drizzle/](drizzle/). To browse your data: `npm run db:studio`.

---

## Step 3: Neon Auth and Resend email delivery (required for production)

The app uses Neon Managed Auth for email/password and Google sign-in. Neon owns the verification and password-reset flow; Resend is configured as Neon Auth's SMTP provider. Do not put the Resend SMTP password in client code or `.env.local`.

1. Copy the Auth URL for your Neon project/branch into `.env.local` as `NEON_AUTH_BASE_URL` and set `NEON_AUTH_COOKIE_SECRET` to a random secret of at least 32 characters.
2. In Neon Console, open **Settings → Better Auth**. Enable **Sign-in with Email**, **Verify at Sign-up**, and make verification required. The application now waits for verification and offers a resend link. Set the application name to **Flowmuse**.
3. In Resend, add a sending domain and publish the SPF and DKIM records Resend gives you. Wait for the domain to show verified. Create a restricted **Sending access** API key for that domain.
4. In Neon Console under **Settings → Better Auth → Custom SMTP provider**, configure:
   - Host: `smtp.resend.com`
   - Port: `465` (SSL)
   - Username: `resend`
   - Password: your Resend API key
   - Sender email: a mailbox on your verified domain, such as `auth@yourdomain.com`
   - Sender name: `Flowmuse`
5. Add your production app origin under Neon Auth's trusted domains. Keep localhost allowed only on development branches.

This provider delivers sign-up verification and password reset emails. Neon continues to use its own default templates unless you separately configure email webhooks and custom templates. Resend's policy prohibits unsolicited cold outreach and messages sent to scraped contact data, so Flowmuse must keep lead emails as user-reviewed drafts; do not send those drafts through this Resend integration.

Scout's in-app alert emails use Resend's HTTP API separately from Neon Auth SMTP. Add the same restricted Sending API key as `RESEND_API_KEY` and a verified sender such as `Scout <alerts@yourdomain.com>` as `RESEND_FROM_EMAIL` in the app's server environment. Users can then enable immediate or daily product alerts in **Notifications → Preferences**. Daily digests in production also require `JOBS_API_URL`, `JOBS_API_KEY`, and a public `APP_URL`; Scout creates a signed CloudHike recurring schedule for each user who enables daily delivery. No lead draft is sent through Resend.

For local development, Neon’s shared email provider can be used for testing. The Resend SMTP setup is for production deliverability. See [Neon’s production checklist](https://neon.com/docs/auth/production-checklist), [Neon email verification guide](https://neon.com/docs/auth/guides/email-verification), and [Resend SMTP settings](https://resend.com/changelog/smtp-service).

---

## Step 4: Requesty AI (required)

Requesty routes the app's OpenAI-compatible chat requests to the selected model. The default is Moonshot Kimi K3.1 Pro. See [Requesty's quickstart](https://docs.requesty.ai/) and [lib/ai/kimi.ts](lib/ai/kimi.ts).

1. Sign up at <https://app.requesty.ai> and create an API key.
2. In `.env.local`:
   ```env
   REQUESTY_API_KEY=...
   REQUESTY_BASE_URL=https://router.requesty.ai/v1
   REQUESTY_MODEL=moonshot/kimi-k3.1-pro
   REQUESTY_REASONING_EFFORT=low    # low | high | max
   REQUESTY_VISION=true             # set false if your model rejects image input
   ```

The app's own safe page-reading tools remain enabled. Moonshot's provider-specific Formula tools are not called through Requesty.

**Checkpoint:** you can now run the app.

```bash
npm run dev
```

Open <http://localhost:3000>, sign up, add a business and click **Generate leads**.
Steps 5–11 are optional upgrades.

---

## Step 5: Tavily web search (optional, free tier)

Better web results than the DuckDuckGo fallback. See [lib/ai/tools/web-search.ts](lib/ai/tools/web-search.ts).

1. Sign up at <https://app.tavily.com>.
2. Copy the API key from the dashboard (starts with `tvly-`).
3. `TAVILY_API_KEY=tvly-...`

Search order: Tavily → DuckDuckGo HTML → SearXNG.

## Step 6: SearXNG (optional, self-hosted)

A last-resort search fallback you run yourself.

1. Run it with Docker:
   ```bash
   docker run -d --name searxng -p 8080:8080 searxng/searxng
   ```
2. Enable JSON output: in the container's `settings.yml`, add `json` under `search.formats`, then restart the container.
3. `SEARXNG_URL=http://localhost:8080`

## Step 7: Hunter.io email finder (optional)

Used only when no public email turns up on the post, bio or company site. See [lib/ai/tools/find-email.ts](lib/ai/tools/find-email.ts).

1. Sign up at <https://hunter.io> (the free plan includes monthly searches).
2. Go to **API** (<https://hunter.io/api-keys>) and copy your key.
3. `HUNTER_API_KEY=...`

## Step 8: Reddit app (optional)

Needed only if Reddit blocks the public JSON search from your server's IP (common on cloud hosts). It's app-only, read-only OAuth: no user login, nothing is posted.

1. Sign in to Reddit and open <https://www.reddit.com/prefs/apps>.
2. Click **create another app…**
3. Fill in:
   - **name:** anything, e.g. `flowmuse-lead-finder`
   - **type:** select **script**
   - **redirect uri:** `http://localhost:3000` (required by the form, not used)
4. Click **create app**.
5. Copy the values:
   - The string under the app name (below "personal use script") → `REDDIT_CLIENT_ID`
   - **secret** → `REDDIT_CLIENT_SECRET`

## Step 9: GitHub token (optional)

Raises GitHub search rate limits. No scopes are needed.

1. Open <https://github.com/settings/tokens?type=beta> → **Generate new token**.
2. Name it, set an expiry, choose **Public repositories (read-only)** and leave every permission at its default.
3. Generate and copy it.
4. `GITHUB_TOKEN=github_pat_...`

---

## Step 10: CloudHike Cloud Computer for Deep search (optional)

**Deep search** drives a Linux desktop with Chrome, where each user signs in to their own X / LinkedIn / Instagram / Reddit / Facebook. See [lib/computer/client.ts](lib/computer/client.ts) and the [README](README.md#deep-search-cloud-computer).

1. In your CloudHike project, deploy the **Cloud Computer** service.
2. Copy its values:
   ```env
   COMPUTERS_API_URL=https://...
   COMPUTERS_API_KEY=...
   ```
3. Restart `npm run dev`, open **Connect socials** in the app, start the computer and sign in to the networks you want searched.

Free-plan limits: $1.00/month of computer time, a 3-minute idle auto-stop and 3 computers running at once.
Docs: <https://cloudhike.dev/docs/md/computers>

---

## Step 11: CloudHike Jobs for production and schedules (production only)

In local dev the agent runs in-process and **ignores these values**. They're used only when **all** of these hold:
`NODE_ENV=production`, all three vars are set, and `APP_URL` is a public URL (not `localhost`).

1. In your CloudHike project, deploy the **Jobs** service.
2. Copy its values and set your public URL:
   ```env
   JOBS_API_URL=https://...
   JOBS_API_KEY=...
   APP_URL=https://your-domain.com
   ```
3. CloudHike calls back these routes, signed with `x-cloudhike-signature`:
   - `POST /api/jobs/lead-agent` runs a lead search
   - `POST /api/jobs/scheduled-run` runs a scheduled search
   - `POST /api/jobs/webhook` reports a run's outcome

Without Jobs you can still create schedules on localhost and test them with **Run now**.
Docs: <https://cloudhike.dev/docs/md/jobs>

---

## Step 12: Bachs subscriptions (optional until charging for Pro)

Bachs handles checkout and recurring billing. Flowmuse grants Pro only after a signed subscription webhook arrives; the checkout return page alone never changes a plan.

1. In the Bachs developer portal, create a **sandbox** API key and keep it server-side in `BACHS_API_KEY`.
2. Create two active recurring products in the sandbox: Pro monthly and Pro yearly. Put their product IDs in `BACHS_PRO_MONTHLY_PRODUCT_ID` and `BACHS_PRO_YEARLY_PRODUCT_ID`. Set the actual prices in Bachs; checkout displays them before payment.
3. Run `npm run db:migrate` after configuring `DIRECT_URL` (or `DATABASE_URL`). This adds subscription state and webhook deduplication storage.
4. Install the Bachs CLI, then forward the three subscription events to the local app:

   ```bash
   bachs listen --forward-to localhost:3000/api/webhooks/bachs \
     --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed
   ```

   Copy the CLI's `whsec_...` secret to `BACHS_WEBHOOK_SECRET` and restart the app.
5. In **Plans**, choose Monthly or Yearly and complete the sandbox checkout. The webhook should activate Pro. **Manage billing** opens a newly created Bachs customer portal session.
6. For a deployed app, configure those three webhook events at `https://your-domain/api/webhooks/bachs`, use that endpoint's signing secret, and switch to a live Bachs API key and live product IDs only after sandbox checkout and cancellation work. Set optional checkout return URLs to public HTTPS pages; leave them blank for local development.

Before enabling live charges, confirm Flowmuse's public-source lead discovery and contact enrichment use case with Bachs and describe it accurately during merchant onboarding. Do not market or sell a database of lead contact information.

---

## Step 13: Composio integrations (optional)

Composio powers **Connected apps** (`/apps`: HubSpot, Google Sheets, Notion, Slack alerts, and saving cold-email drafts directly to Gmail) using Managed OAuth.

1. Create a project at <https://app.composio.dev> and copy your API key into `.env.local`:
   ```env
   COMPOSIO_API_KEY=...
   ```
2. By default, Flowmuse uses Composio's default Managed OAuth (`session.authorize`) automatically—you do **not** need to configure per-app OAuth credentials for development.
3. Optional overrides:
   - Set `COMPOSIO_AUTH_CONFIG_HUBSPOT`, `COMPOSIO_AUTH_CONFIG_GOOGLESHEETS`, `COMPOSIO_AUTH_CONFIG_NOTION`, `COMPOSIO_AUTH_CONFIG_SLACK`, or `COMPOSIO_AUTH_CONFIG_GMAIL` if you want to pin custom Auth Config IDs (for custom OAuth consent branding).
   - Set `COMPOSIO_WEBHOOK_SECRET` and point a Composio webhook subscription at `https://your-domain/api/webhooks/composio` to receive connection-expiration events and mark leads as **Replied** automatically when a Gmail reply arrives.

## Other settings

```env
MOCK_LEADS=false              # optional local-only fictional examples; ignored in production
PRO_MAX_LEADS_PER_RUN=100     # upper limit on leads per Pro search
ALLOW_PLAN_TOGGLE=false       # true lets you switch Free/Pro on a test deployment (always on in dev)
DEBUG_DEEP=                   # set to 1 to log Deep search decisions to the server console
```

---

## Minimal `.env.local` to get started

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000

DATABASE_URL=postgresql://postgres:postgres@localhost:5432/flowmuse
DIRECT_URL=postgresql://postgres:postgres@localhost:5432/flowmuse

NEON_AUTH_BASE_URL=https://...
NEON_AUTH_COOKIE_SECRET=<random secret, at least 32 characters>

REQUESTY_API_KEY=...
REQUESTY_BASE_URL=https://router.requesty.ai/v1
REQUESTY_MODEL=moonshot/kimi-k3.1-pro
```

---

## Troubleshooting

| Error / symptom | Fix |
|-----------------|-----|
| `NEON_AUTH_BASE_URL is not set` | Fill in Step 3, then restart `npm run dev` |
| `REQUESTY_API_KEY is not set` | Fill in Step 4, then restart the dev server |
| Requesty returns 401 | Check the Requesty API key and gateway URL |
| Requesty returns 429 or insufficient balance | Check your Requesty limits and account balance |
| Model image/vision error | Set `REQUESTY_VISION=false` |
| `db:migrate` fails to connect | Check that Postgres is running and `DIRECT_URL` is correct. Special characters in the password must be URL-encoded |
| Google sign-in returns an error | Enable Google in Neon Auth and add the app origin to Neon Auth's trusted domains |
| Deep search only returns web results | `COMPUTERS_*` missing, no social connected, or computer credits used up |
| "The cloud computer service rejected the API key" | Check `COMPUTERS_API_KEY` |
| Schedules never fire on their own | Expected on localhost. Use **Run now**, or set up Step 11 in production |
| Reddit returns nothing on a server | Add the Reddit app from Step 8 |
| Changed `.env.local` but nothing changed | Restart `npm run dev`. Env vars load only at startup |

---

## Deploying the Web App on Render

The repository includes [`render.yaml`](./render.yaml) and [`.node-version`](./.node-version) (`22`) for hosting the Next.js web application on Render without provisioning a Render database or separate backend worker services.

> **Service type note:** Because Flowmuse uses Next.js App Router SSR, Server Actions, cookie/session middleware, and `/api/*` BFF routes, deploy it on Render as a **Node Web Service** (`runtime: node`), not a static site. Your managed data and external APIs (Neon Postgres, Neon Auth, Requesty AI, Tavily, Hunter, Resend, Bachs, UserJot, and optional CloudHike Jobs) remain external.

1. In the Render dashboard, choose **New + -> Blueprint** (or connect the Git repository as a Web Service with `runtime: node`).
2. Confirm the root/build/start settings from `render.yaml`:
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm run start`
   - **Health Check Path:** `/api/health`
3. Set the required secret environment variables marked `sync: false` in `render.yaml` (`DATABASE_URL`, `DIRECT_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `REQUESTY_API_KEY`, plus any optional keys you use such as `TAVILY_API_KEY`, `HUNTER_API_KEY`, `RESEND_API_KEY`, `BACHS_*`, `NEXT_PUBLIC_USERJOT_*`, `USERJOT_PROJECT_SECRET`).
4. Run `npm run db:migrate` against your production `DIRECT_URL` (for example from CI or locally with production credentials) before or right after the first deploy so all Drizzle migrations including `0008` are applied.
5. Once Render assigns your live HTTPS URL (or custom domain):
   - Set `NEXT_PUBLIC_APP_URL`, `APP_URL`, and `NEXT_PUBLIC_SITE_URL` to your `https://...` URL (without them, Flowmuse automatically falls back to Render's built-in `RENDER_EXTERNAL_URL`).
   - Add your live origin to **Neon Auth -> Trusted Domains**.
   - If using Bachs subscriptions, point your live webhook to `https://your-domain/api/webhooks/bachs` and update optional checkout return URLs.

