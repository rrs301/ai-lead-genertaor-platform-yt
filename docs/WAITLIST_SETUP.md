# FlowMuse launch waitlist operations

## Before deployment

1. Apply the additive `drizzle/0013_flowmuse_waitlist.sql` migration to the intended Neon database using the normal reviewed deployment workflow. It creates only waitlist tables and indexes; it does not touch existing user records.
2. Set `WAITLIST_TOKEN_SECRET` to at least 32 random bytes in the deployment environment. Changing this value invalidates outstanding confirmation and unsubscribe links.
3. Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` with a restricted Resend sending key and a verified FlowMuse sender. Email is delivered through Resend; absent configuration, queued messages retry and are never represented as sent.
4. Configure `CRON_SECRET`. Vercel Cron calls `/api/jobs/waitlist-email` every five minutes in production with this bearer secret. The endpoint processes a small batch each run and retries failed deliveries with backoff. The first confirmation and welcome messages are also attempted inline.
5. Confirm `APP_URL`, `NEXT_PUBLIC_APP_URL`, or `NEXT_PUBLIC_SITE_URL` points to the canonical HTTPS site so email links resolve correctly.

## Sending the launch announcement

An administrator opens `/admin/waitlist` and queues the announcement once. A database primary key makes the campaign one-time even if the action is clicked repeatedly. The recipient snapshot contains only subscribers whose status is `confirmed`. Delivery rows are unique per subscriber and message type; Resend receives a stable idempotency key for retries. Every launch email includes an unsubscribe page link and an RFC 8058 one-click unsubscribe header.

## Recovery

If a delivery fails, the worker leaves it pending and advances its retry time with exponential backoff. Inspect the aggregate campaign state in `/admin/waitlist`; no recipient address or token is included in job responses. Re-run the authenticated job endpoint after correcting provider configuration. Do not delete the campaign or delivery rows to retry a launch send, because that would discard idempotency state.
