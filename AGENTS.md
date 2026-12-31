<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Production Safety Rules

These repository-wide rules are mandatory for every AI agent and contributor. Read and follow them before inspecting or changing application code. The app is a live SaaS deployed on Vercel.

### Never

- Make feature or bug-fix changes directly on `main`.
- Push unreviewed changes to production or merge into `main` without the user's explicit approval.
- Run `vercel --prod` without the user's explicit approval.
- Modify production environment variables without the user's explicit approval.
- Run destructive database migrations without the user's explicit approval.
- Remove existing functionality while implementing a change unless the user explicitly asks for its removal.
- Treat a successful build as proof that the application works correctly.
- Expose secrets in logs, source code, commits, or responses.

### Required workflow for each requested code change

1. Inspect the Git status and project structure. Preserve unrelated and pre-existing working-tree changes.
2. Work on a separate, task-specific feature or bug-fix branch. If currently on `main`, create the branch before editing.
3. Implement the requested change without removing existing functionality.
4. Run linting, type checks, and relevant tests.
5. Check for regressions in existing functionality; exercise the affected flow when practical. A successful build alone is insufficient.
6. Commit only the changes made for this task, with a descriptive commit message. Do not stage or commit unrelated user changes.
7. Push the task branch to GitHub and open a PR to `main`. CI (`.github/workflows/ci.yml`) runs typecheck, lint, DB tests, and build; Vercel creates a Preview Deployment.
8. Report the Preview URL and verify the deployed behavior when a preview is available.
9. Report remaining issues and provide a rollback plan for changes that affect deployed behavior or data.
10. Merge into `main` only via PR with green CI — the merge click is the explicit approval. Never push directly to `main`.
11. After merge, CI re-runs on `main`, Vercel deploys production automatically, and the `smoke` job polls `/api/health` until the new commit answers. If smoke fails, the `rollback` job promotes the previous production deployment (requires the `VERCEL_TOKEN` repo secret; without it, it opens an issue instead).

### Database migration changes

Before running any migration, explain its data and availability risks and propose a backward-compatible strategy. Do not run a destructive migration without explicit approval. Prefer additive, expand-and-contract migrations, verify the target database and branch, and preserve a rollback or recovery path.

### Production releases

Only explicitly approved changes may enter `main` (approval = merging a green-CI PR). Production deployments must be traceable to reviewed commits. Verify deployment health after an approved release and retain a rollback plan. Never change production configuration or deploy to production without the user's explicit approval.

### Automated pipeline (CI/CD)

See `docs/SOLO-RUNBOOK.md` → "CI/CD pipeline". Summary: branch → PR → CI (`check`/`test`/`build` required) → Vercel preview → merge → auto production deploy → `smoke` health gate → auto-rollback on failure. Do not bypass it with direct `main` pushes or manual `vercel --prod`.
