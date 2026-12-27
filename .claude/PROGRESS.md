# Fix the review findings (story 08), 2026-12-26

Plan: the four items of the code review in this session.

1. done: tests first (1 unit in `src/lib/schemas.spec.ts`, 3 browser in `e2e/sent-files.e2e.ts`), seen red
2. done: finding 1, padding regex in `pdfBase64` (`src/lib/schemas.ts`)
3. done: finding 2, `requestUndo` reads `getSent` at click time (`src/routes/records/[id]/+page.svelte`)
4. done: finding 3, effect keyed on the record id only (same file)
5. done: fourth item, an undone run must not save its files (same file)
6. done, 2026-12-27: gates. `pnpm check`, `lint`, `test:coverage` (544 tests, 100% branches), `build`, `audit` pass. `test:e2e`: 390 passed, 22 failed, all screenshot comparisons; the same 22 pass with `--ignore-snapshots`

Waiting on the owner: review `playwright-report/`, then update the outdated screenshot baselines.
