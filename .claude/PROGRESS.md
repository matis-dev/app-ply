# Story 09: Record what became of an application (2026-12-27)

Plan: `docs/plans/2026-12-26-outcome.md`

1. done: Store the outcomes (`src/lib/schemas.ts`, `src/lib/outcomes.ts`, `src/lib/storage/db.ts`, `src/lib/next-step.ts`, and specs) — `pnpm test:coverage` passes (28 files, 555 tests, 100% branch coverage)
2. done: Show and record them (`src/lib/ui/outcome-names.ts`, `src/lib/ui/Outcome.svelte`, `src/routes/records/[id]/+page.svelte`, `src/routes/records/+layout.svelte`, `messages/en.json`) — `pnpm check` (0 errors, 0 warnings), `pnpm lint` (pass), `APP_PLY_DIST=/tmp/app-ply-outcome-dist pnpm build` (pass), propagation grep (0 hits)
3. done: Browser tests (`e2e/outcome.e2e.ts`, `e2e/sent-files.e2e.ts`) — `pnpm test:e2e e2e/outcome.e2e.ts e2e/sent-files.e2e.ts`: 46 passed, 8 failed, all expected screenshot diffs/new baselines (`records-outcome`, `records-sent`, `records-sent-missing`, `records-sent-undo` in light + dark; 0 axe violations; rendered light/dark screenshots inspected)
4. todo: Documents and gates (`README.md`, `CHANGELOG.md`, `.claude/PROJECT-PROFILE.md`, `docs/plans/roadmap.md`, plus full gate battery: `pnpm lint`, `pnpm check`, `pnpm test:coverage`, `APP_PLY_DIST=<tmp> pnpm build`, `pnpm test:e2e`, `pnpm audit`)

## Handoff (model switch to Light)

- **Changed so far:** `src/lib/schemas.ts`, `src/lib/schemas.spec.ts`, `src/lib/outcomes.ts`, `src/lib/outcomes.spec.ts`, `src/lib/storage/db.ts`, `src/lib/storage/db.spec.ts`, `src/lib/next-step.ts`, `src/lib/next-step.spec.ts`, `src/lib/ui/outcome-names.ts`, `src/lib/ui/Outcome.svelte`, `src/routes/records/[id]/+page.svelte`, `src/routes/records/+layout.svelte`, `messages/en.json`, `e2e/outcome.e2e.ts`, `e2e/sent-files.e2e.ts`.
- **Failed / pending visual baselines:** Only the 4 expected screenshot pairs (`records-outcome` new; `records-sent`, `records-sent-missing`, `records-sent-undo` changed) in `outcome.e2e.ts` and `sent-files.e2e.ts`. Full `pnpm test:e2e` (including `records-backup-due` in `extension.e2e.ts`) and `pnpm audit` run in Step 4.
- **Resume at:** Step 4 (`[SWITCH MODEL → Light]`) in `docs/plans/2026-12-26-outcome.md`.
