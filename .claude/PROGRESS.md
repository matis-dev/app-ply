# Progress: Download letter and CV as one PDF

Plan: `docs/plans/2026-12-24-one-pdf.md`

- Step 1 (Print a list of documents): done
- Step 2 (The button and its reasons): done
- Step 3 (Browser tests): done
- Step 4 (Documents and gates — Light): todo
- `CHANGELOG.md` entries for this story: done (rolling history, 2026-12-25). Do not add them again in step 4
- Review of steps 1–3, finding 2 (page order from the CV page was not tested): done. The "matches the separate letter and CV" tests in `e2e/documents.e2e.ts` now also compare the file made on the CV page; with the order swapped in a copy, all five failed. `-g "one PDF"`: 26/26 after the change
- Review finding 1 (this file is staged): the owner runs `git restore --staged .claude/PROGRESS.md`

## Checks run so far

- Propagation grep (`printHtml(`, `renderPdf(`, `postForPdf(`, `call('pdf'` in `src`): every caller passes a list (except `src/lib/api.spec.ts` empty body `{}`)
- `pnpm check`: passed (0 errors, 0 warnings)
- `pnpm test:coverage`: passed (24 test files, 492 tests, 100% branch coverage)
- `APP_PLY_DIST=/tmp/app-ply-build pnpm build`: passed
- `pnpm lint`: passed (Prettier + ESLint)
- `pnpm test:e2e e2e/documents.e2e.ts -g "one PDF"`: passed (26/26 in light and dark)
- `pnpm test:e2e e2e/documents.e2e.ts` (pre-nav-wait-fix full run): `documents-empty` and `documents-no-details` passed unchanged; 28 expected screenshot diffs (14 screens × light/dark) detected with 0 axe violations; nav race in new tests fixed and re-verified green above (26/26)

## Handoff for Step 4 (`[SWITCH MODEL → Light]`)

- **Resume at:** Step 4 (`Documents and gates`) in `docs/plans/2026-12-24-one-pdf.md`
- **Changed in Steps 1–3 (all unstaged):**
  - `src/lib/schemas.ts` (`printSchema`: 1–2 `pageSchema`)
  - `src/lib/server/tasks.ts` (`pdf` task validates `printSchema`)
  - `src/lib/server/render-pdf.ts` (`printHtml`, `isComplete`, `renderPdf` take `DocumentPageData[]`, deduplicate fonts)
  - `src/lib/documents/PrintPage.svelte` (one `.document` block per page, `.document + .document { break-before: page }`, application title for 2 pages)
  - `src/lib/documents/labels.ts` (`application`: `Bewerbung` / `Application`)
  - `src/lib/messages.ts` (`PROTOCOL = 9`)
  - `src/extension/manifest.ts` (`minimum_chrome_version: '145'` with updated comment)
  - `src/lib/ui/DocumentEditor.svelte` (combined PDF button, `otherPage` off-screen measurement via `tick().then(...)`, `bothReasons` + `aria-describedby`, extended `saveFile`)
  - `messages/en.json` (`doc_both*` keys)
  - `src/lib/server/render-pdf.spec.ts`, `src/lib/server/tasks.spec.ts`, `e2e/documents.e2e.ts`
- **Remaining in Step 4:**
  1. Update `docs/spikes/pdf.md`, `CHANGELOG.md`, `README.md`, `.claude/PROJECT-PROFILE.md`, `docs/plans/roadmap.md` (read `docs/security.md` "Safe PDFs" to confirm unchanged).
  2. Run full verification battery in order: `pnpm lint`, `pnpm check`, `pnpm test:coverage`, `APP_PLY_DIST=<tmp> pnpm build`, `pnpm test:e2e`, `pnpm audit`.
  3. Surface expected visual diffs in `playwright-report/` for manual user review (do **not** run `--update-snapshots`). Delete `.claude/PROGRESS.md` once the final summary is emitted.
