## What & why

<!-- One or two sentences. Solo rule: if you can't say it in two sentences, split the PR. -->

## Checklist (CI enforces the first three — the rest is you)

- [ ] `npm run check` passes locally (typecheck + lint)
- [ ] `npm run doctor:prod` reviewed — any new env vars noted below?
- [ ] Tests added/updated for behavior changes (`npm test`)
- [ ] New env vars: listed below and set in Vercel (Production + Preview)
- [ ] DB migrations: additive/expand-first, rollback path exists
- [ ] Preview deployment checked (link auto-posted by Vercel)
- [ ] No secrets in diff, logs, or commit messages

## Env vars / migrations / risks

<!-- Anything ops-y a future you needs to know at 2am. "None" is a valid answer. -->
