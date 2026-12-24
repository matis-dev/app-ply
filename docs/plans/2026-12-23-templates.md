# Plan: Add Editorial, Swiss, and Brief document templates

## Context
Today `apply` ships two document templates: `styled` ("My design", the owner's diagonal two-column layout in `Roboto Condensed`) and `plain` ("Plain, one column", a bare single-column fallback for automated application systems). The owner wants richer, publication-grade alternatives for different roles and portals. Three distinct A4 layouts (`Editorial`, `Swiss`, `Brief`) were prototyped and verified across CV/letter, photo on/off, and EN/DE, using only `Source Serif 4` and `IBM Plex Sans` already bundled in `src/lib/fonts/`. The owner chose to add all three (five templates total) and keep `My design` as the default for new applications.

## Goals (traced from the prompt)
- **G1** Support multiple document templates cleanly from one shared registry rather than hardcoded two-way branches.
- **G2** Ship three crafted, structurally distinct A4 templates — `Editorial`, `Swiss`, and `Brief` — each supporting CV and cover letter, photo on/off, English and German, selectable PDF text, and single-page fit detection.
- **G3** Embed only the local fonts each template uses when printing PDFs, with zero new dependencies or external network fetches.
- **G4** Upgrade the template picker in the document editor so five templates stay scannable, accessible, and clean down to 360 px.
- **G5** Keep `My design` as the starting default, preserve existing `My design` and `Plain` rendering pixel-for-pixel, and keep all saved applications and older backups valid.

## Done When (observable — each one checked in the running app, not read off the code)
- Opening any application's Letter or CV shows five template choices (`My design`, `Editorial`, `Swiss`, `Brief`, `Plain, one column`), each with a short one-line note, with `My design` preselected on new documents.
- Selecting each of the five templates updates the A4 preview immediately (both CV and cover letter, with and without photo, in German and English), and the chosen template survives a page reload.
- Full-length sample CVs (`tests/long.ts:fullCv`) and cover letters (`fullLetter`) report "Fits on the page." in all three new templates; over-long text triggers "Too long for the page…" and disables download until shortened.
- Downloading PDF, PNG, and JPEG succeeds for `Editorial`, `Swiss`, and `Brief`, producing a single-page PDF with selectable text in logical order and embedded fonts matching the on-screen preview.
- Switching templates works with keyboard alone (`Tab` into the radio group, arrow keys between all five options) with visible focus and zero axe violations in light and dark themes, and fits a 360 px viewport with zero horizontal overflow.
- Existing `My design` and `Plain` A4 sheets render identically to before, and older backups (`tests/backup-slice-2.json`) still restore.

## Ask Before (decisions reserved to the user — the only mid-run stops)
- Adding any new font file or package dependency (this plan needs none).
- Changing `StyledPage.svelte` or `PlainPage.svelte` visuals, or changing `newDocuments` away from `'styled'`.
- Adding a default-template setting to `settingsSchema` or modifying `CvMap.svelte` to switch away from `styled`.
- Updating or deleting Playwright screenshot baselines (user-only).

## Approach
**Recommended:** Introduce a pure-TypeScript template metadata module `src/lib/templates.ts` (mirroring `src/lib/providers.ts` and `src/lib/sections.ts`) exporting `templateIds = ['styled', 'editorial', 'swiss', 'brief', 'plain'] as const` and each template's required font keys (`'roboto' | 'serif' | 'sans'`). `schemas.ts` derives `templateSchema = z.enum(templateIds)`, `render-pdf.ts` embeds only the `@font-face` blocks required by `templates[page.template].fonts` using the `.woff2` files already in `src/lib/fonts/`, `DocumentPage.svelte` resolves components via an exhaustive `Record<TemplateId, Component<...>>`, and `DocumentEditor.svelte` replaces the two-button `.segments` strip with a compact native radio list modeled on `src/lib/ui/ProviderField.svelte`.

**Alternative:** Keep template metadata inside `DocumentPage.svelte` and embed all three font families unconditionally in every printed PDF, while keeping `.segments` with `flex-wrap: wrap`. This avoids creating `src/lib/templates.ts`, but bloats every printed PDF (including `styled` and `plain`) with ~168 KB of unused base64 fonts and produces ragged multi-row segmented borders in a 21 rem pane.

**Tradeoff:** One tiny pure-data file (`src/lib/templates.ts`, zero branches) in exchange for exhaustive compile-time checking across schemas, PDF font embedding, rendering, and UI picker — plus lean, byte-identical PDFs for the existing two templates.

## Files to Modify
- `src/lib/schemas.ts` — derive `templateSchema` from `templateIds` in `src/lib/templates.ts` and export `TemplateId` (or re-export from `templates.ts`)
- `src/lib/schemas.spec.ts` — verify `pageSchema` and `documentsSchema` accept all five template IDs and reject unknown template strings
- `src/lib/documents/labels.ts` — add `skills: 'Kenntnisse'` (`de`) and `skills: 'Skills'` (`en`) for the grouped skills section heading in `Editorial` and `Brief`
- `src/lib/documents/DocumentPage.svelte` — replace the binary ternary with an exhaustive `Record<TemplateId, ...>` map over all five page components
- `src/lib/documents/documents.spec.ts` — verify `labels` includes `skills` in both languages and `toPage` passes every template ID through
- `src/lib/server/render-pdf.ts` — inline `source-serif-4-{latin,latin-ext}.woff2?inline` and `ibm-plex-sans-{latin,latin-ext}.woff2?inline` alongside `roboto-condensed`, emitting only the `@font-face` blocks declared in `templates[page.template].fonts`
- `src/lib/server/render-pdf.spec.ts` — parameterize hostile-text escaping, CSP / `data:`-only asset check, full-content rendering (with/without photo), and empty-contact-field omission across all five `templateIds`; assert each template embeds only its own font family(ies)
- `src/lib/server/tasks.spec.ts` — add a rejection case for an unknown `template` value at the `pdf` task boundary
- `src/lib/messages.ts` — raise `PROTOCOL` from `3` to `4` (the helper validates `pageSchema` and bundles the new templates + fonts)
- `src/lib/ui/DocumentEditor.svelte` — replace `.segments` template buttons with the stacked native `.choice` radio list (matching `ProviderField.svelte`) rendering each template's name and one-line note via `aria-describedby`
- `messages/en.json` — add `template_editorial`, `template_swiss`, `template_brief`, plus per-template one-line descriptions (`template_styled_hint`, `template_editorial_hint`, `template_swiss_hint`, `template_brief_hint`, `template_plain_hint`); remove orphaned `doc_template_hint`
- `e2e/documents.e2e.ts` — add full-page visual + axe checks (`letter-editorial`, `cv-editorial`, `letter-swiss`, `cv-swiss`, `letter-brief`, `cv-brief`), verify PDF download + selectable text for the new templates, and extend the keyboard-only test to walk across all five template radios
- `README.md` — mention the five templates in step 5 of Getting started
- `CHANGELOG.md` — add one entry under `### Added` noting the three new templates and the helper rebuild step (`pnpm build`, `pnpm helper:install`, reload extension)
- `.claude/PROJECT-PROFILE.md` — update §Recurring Propagation Sites to reference `src/lib/templates.ts` and all five document templates (plus `app.css` reset site)

## Files to Create
- `src/lib/templates.ts` — single source of truth for `templateIds`, `TemplateId`, `FontId`, and `templates` (`fonts` per template)
- `src/lib/documents/EditorialPage.svelte` — A4 monograph layout: bordeaux top bar & double masthead rule, `Source Serif 4` / `IBM Plex Sans`, left section rail (CV) and sender contact rail (letter)
- `src/lib/documents/SwissPage.svelte` — A4 modernist ruled grid: cobalt top bar, `IBM Plex Sans` with `tabular-nums` dates, Experience-left / metadata-right two-column grid
- `src/lib/documents/BriefPage.svelte` — A4 executive single-column ATS layout: warm stone masthead band with pine accent rule, `Source Serif 4` name / `IBM Plex Sans` body, pure linear reading order

## Reused Utilities (do not duplicate)
- `src/lib/fonts/{source-serif-4,ibm-plex-sans}-{latin,latin-ext}.woff2` — already bundled for the Register UI; reused verbatim by `app.css` (screen preview) and `render-pdf.ts` (`?inline` PDF print)
- `src/lib/documents/labels.ts:labels,formatPeriod` — document-language headings and date ranges (`since` / `seit`)
- `src/lib/documents/PrintPage.svelte` — shared SSR print wrapper (`level={1}`)
- `src/lib/documents/to-image.ts` — PDF-to-PNG/JPEG rasterizer (works unchanged for all templates)
- `src/lib/ui/PagePreview.svelte` — A4 scaling (`--scale`) and `[data-fit]` overflow measurement
- `src/lib/ui/ProviderField.svelte` — existing Register `.choice` native radio-card styling pattern
- `src/lib/documents/edit.ts:newDocuments,toPage,withoutBlanks` — unchanged; `newDocuments` keeps `template: 'styled'`
- `tests/long.ts:fullCv,fullLetter` and `e2e/fixtures.ts:seed,inspect,answer` — existing e2e test fixtures

## Design Notes
- **App picker surface (`DocumentEditor.svelte`):**
  ```
  /* direction
  surface:   document editor template picker · mode: Operate
  visitor:   the owner, tailoring a letter or CV before downloading · task: pick the layout that fits the role
  world:     Register index sheet — bordeaux cloth cover, white sheets, crisp hairlines
  inventory: real five template names + concise layout notes · pictures live A4 sheet beside the picker · absent scores, badges, popularity tags
  structure: stacked native radio list inside the right details pane · weight: live A4 preview in middle pane · divides: 1px control borders
  palette:   profile §Design tokens (--canvas, --tint, --border-control, --action, --text, --text-muted, --focus) in light and dark
  type:      IBM Plex Sans (weight 600 name, weight 400 --step-0 hint) · tone: technical body
  signature: immediate live A4 sheet swap beside the radio list with zero page jump
  refuses:   wrapping multi-row segmented bar · miniature fake-CV icons inside the picker · dropdown hiding choices
  source:    profile §Design (Register, 2026-12-22)
  */
  ```
- **Print templates (follow no app theme; white A4 `210mm × 297mm`, millimetres, no CSS shadow filters):**
  - `EditorialPage.svelte`: `/* structure: left-rail monograph · palette: bordeaux/warm-ink on white · type: Source Serif 4 / IBM Plex Sans · signature: double-rule masthead + left section rail */`
  - `SwissPage.svelte`: `/* structure: ruled asymmetric grid (experience left) · palette: prussian-cobalt/slate-ink on white · type: IBM Plex Sans + tabular numerals · signature: razor top bar + tabular date track */`
  - `BriefPage.svelte`: `/* structure: single-column linear ATS + stone masthead band · palette: deep-pine/warm-stone on white · type: Source Serif 4 name / IBM Plex Sans · signature: tinted masthead band with executive single-column hierarchy */`
- **Design-system components / styles used:** native `<fieldset>`, `<legend>`, `<input type="radio">`, `<label>`, `.field`, `.hint`, and the `.choice` radio pattern from `ProviderField.svelte`.
- **Custom styling justification:** the three A4 Svelte components use `<svelte:options css="injected" />`, explicit print millimetres, fixed paper/ink hex colors, and a `.page *` reset because printed documents intentionally ignore light/dark app themes and must render identically inside `PagePreview.svelte` and headless Chrome (`render-pdf.ts`).
- **Grey paths designed:** empty photo (no empty frame or shifted layout), all-empty contact block (contact strip/rail omitted cleanly), empty summary / education / skills / languages (empty bands omitted cleanly), missing `job.place` or `job.end`, multi-paragraph summaries, over-long text triggering `[data-fit]` overflow warning and disabling download, and hostile HTML strings in any field.

## Trust Boundaries
| Boundary | Untrusted input | Control | Enforced at |
|---|---|---|---|
| Extension → Helper `pdf` task | `page.template`, `page.content.*`, `page.photo` | `templateSchema = z.enum(templateIds)` allowlist; strict object schemas; `photoSchema` base64 image regex; `PROTOCOL = 4` mismatch check | `src/lib/schemas.ts`, `src/lib/server/tasks.ts`, `src/lib/messages.ts` |
| Document content → HTML/PDF sink | AI-generated or user-edited letter/CV strings | Svelte text interpolation only (zero `{@html}`); CSP `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'` with all `@font-face` URLs embedded as `data:` URIs | `src/lib/documents/{Editorial,Swiss,Brief}Page.svelte`, `src/lib/server/render-pdf.ts` |

- **Privilege changes:** none.
- **Data leaving:** none new. All font files are local `.woff2` assets inlined as `data:` URIs; headless Chrome runs with sandbox on and zero network access.

## Accessibility Contract
- **Pattern:** native `<fieldset class="field">` + `<legend>` + `<input type="radio" name="template">` + `<label for="template-{id}">` + `<span class="hint" id="template-{id}-hint">` wired via `aria-describedby`. No custom ARIA radiogroup.
- **Accessible name/role for each control:** group named `"Template"` (`<fieldset>`); five `radio` controls named `"My design"`, `"Editorial"`, `"Swiss"`, `"Brief"`, `"Plain, one column"` (exact visible names, with the one-line note as accessible description rather than concatenated into the name).
- **Keyboard map:** `Tab` moves into the group at the checked radio (one tab stop) and out to the photo checkbox; `ArrowDown`/`ArrowRight` and `ArrowUp`/`ArrowLeft` move selection natively across all five options; `Space` selects if unchecked.
- **Focus on open →** unchanged (`h1` receives focus on route navigation via `+layout.svelte:afterNavigate`); **on close →** n-a (no modal or popover; focus stays on the selected radio while the A4 preview updates live).
- **Announced:** switching templates updates the visual preview silently without noisy live-region spam; page-fit status stays bound to download buttons via `aria-describedby="fit"`.
- **Target size:** each `.choice` row spans the full column width and is at least `2.75rem` (44 px) tall, with the `<label>` click target covering the whole row (`::after` inset stretch) and a `:has(:focus-visible)` ring of `2px solid var(--focus)`.
- **Document semantics:** all three templates render `<svelte:element this={main}>` (`h1` in PDF, `h2` in preview) and `<svelte:element this={section}>` (`h2` in PDF, `h3` in preview) so heading levels never skip; photos use `alt=""`.

## Change-Propagation Surface
Protocol A (shared enum `templateSchema` extended + `PROTOCOL` bumped + removed message key `doc_template_hint`):
- **Type / validator** → `src/lib/templates.ts` (source of truth), `src/lib/schemas.ts:templateSchema` (`documentsSchema`, `pageSchema`, `recordSchema`, `backupSchema` all derive from it)
- **Construction sites** → `src/lib/documents/edit.ts:newDocuments` (intentionally stays `'styled'`), `src/lib/ui/CvMap.svelte` (intentionally stays `'styled'`)
- **Template switcher / views** → `src/lib/documents/DocumentPage.svelte` (exhaustive `Record<TemplateId, ...>`), `src/lib/ui/DocumentEditor.svelte` (iterates `templateIds`)
- **PDF print & font boundary** → `src/lib/server/render-pdf.ts` (uses `templates[page.template].fonts` to inline exact `@font-face` blocks)
- **Helper protocol boundary** → `src/lib/messages.ts:PROTOCOL` (`3 → 4`)
- **Localized strings** → `messages/en.json` (add 3 names + 5 hints; delete orphaned `doc_template_hint`), `src/lib/documents/labels.ts` (add `skills` in `de` and `en`)
- **Tests & fixtures** → `src/lib/schemas.spec.ts`, `src/lib/documents/documents.spec.ts`, `src/lib/server/render-pdf.spec.ts`, `src/lib/server/tasks.spec.ts`, `e2e/documents.e2e.ts` (existing `tests/backup-slice-2.json` stays untouched and continues to pass)
- **Docs & profile** → `README.md`, `CHANGELOG.md`, `.claude/PROJECT-PROFILE.md`
- **Verification:**
  - `grep -rn "doc_template_hint" src e2e messages` → zero hits
  - `grep -rn "\['styled', 'plain'\]" src e2e` → zero hits (all sites read `templateIds`)
  - Semantic check: confirm `newDocuments` (`edit.ts`) and `CvMap.svelte` intentionally remain `'styled'`, and `PROTOCOL` is `4` in `src/lib/messages.ts`
  - Confirm template bindings via `pnpm build` (not just `pnpm check`)

## Model Routing Summary
| Step | Tier | Effort | One-line reason |
|---|---|---|---|
| 1 | Standard | medium | Multi-file registry, schema, per-template font inlining, and security tests |
| 2 | Standard | high | Three millimetre-exact A4 templates with CV/letter, photo, empty-state, and `[data-fit]` fidelity |
| 3 | Standard | medium | Picker refactor in house pattern + e2e/visual/a11y suite expansion |
| 4 | Light | low | Doc updates and running verification gates |

## Step-by-Step Changes

1. `[SWITCH MODEL → Standard]` **Create the template registry and wire schema, labels, per-template PDF font inlining, and protocol** `[SEC]` — files: `src/lib/templates.ts` `[NEW]`, `src/lib/schemas.ts`, `src/lib/documents/labels.ts`, `src/lib/server/render-pdf.ts`, `src/lib/messages.ts`, `src/lib/schemas.spec.ts`, `src/lib/documents/documents.spec.ts`, `src/lib/server/render-pdf.spec.ts`, `src/lib/server/tasks.spec.ts` (G1, G3, G5)
   - Model: **Standard** — medium effort; multi-file contract and font-inlining plumbing with strict CSP and 100% branch coverage.
   - `src/lib/templates.ts`: export `templateIds = ['styled', 'editorial', 'swiss', 'brief', 'plain'] as const`, `TemplateId`, `FontId = 'roboto' | 'serif' | 'sans'`, and `templates` mapping each ID to its `fonts` tuple (`styled`: `['roboto']`, `editorial`: `['serif', 'sans']`, `swiss`: `['sans']`, `brief`: `['serif', 'sans']`, `plain`: `['roboto']`).
   - `src/lib/schemas.ts`: replace hardcoded `z.enum(['styled', 'plain'])` with `z.enum(templateIds)`.
   - `src/lib/documents/labels.ts`: add `skills: 'Kenntnisse'` (`de`) and `skills: 'Skills'` (`en`).
   - `src/lib/server/render-pdf.ts`: import `source-serif-4-{latin,latin-ext}.woff2?inline` and `ibm-plex-sans-{latin,latin-ext}.woff2?inline` using the exact weight ranges from `src/app.css` (`Source Serif 4`: `600 700`, `IBM Plex Sans`: `400 700`, `Roboto Condensed`: `300 700`), and emit only `templates[page.template].fonts` into `<style>` in `printHtml()`. Keep CSP and `PRINT_ARGS` untouched.
   - `src/lib/messages.ts`: raise `PROTOCOL` from `3` to `4`.
   - *(Note: `DocumentPage.svelte` temporarily maps the three new IDs or is updated together in Step 2 before running the full test suite — implement Steps 1 and 2 together before running `render-pdf.spec.ts` across all five templates.)*
   - **Tests required:**
     - Unit: `src/lib/schemas.spec.ts` — `pageSchema` & `documentsSchema` accept all 5 `templateIds` and reject unknown template strings (`'modern'`, `''`); frozen legacy record still parses.
     - Unit: `src/lib/documents/documents.spec.ts` — `labels.de.skills` / `labels.en.skills`; `toPage` preserves every `TemplateId`.
     - Security & Unit: `src/lib/server/tasks.spec.ts` — `pdf` task refuses an unknown template value with `invalid-request`.
     - Coverage: 100% branches across all touched `src/lib/**/*.ts` files (`pnpm test:coverage`).

2. **Build `EditorialPage`, `SwissPage`, and `BriefPage` and connect `DocumentPage`** `[VISUAL]` `[SEC]` `[A11Y]` — files: `src/lib/documents/EditorialPage.svelte` `[NEW]`, `src/lib/documents/SwissPage.svelte` `[NEW]`, `src/lib/documents/BriefPage.svelte` `[NEW]`, `src/lib/documents/DocumentPage.svelte`, `src/lib/server/render-pdf.spec.ts` (G1, G2, G5)
   - Model: **Standard** *(same tier — no switch needed)* — **high effort** because all three layouts must fit `fullCv` and `fullLetter` on one A4 page in EN and DE with/without photo, enforce exact `app.css` style resets, place `[data-fit]` on constrained flex/grid overflow zones, handle empty optional fields without dangling punctuation or headings, and match the approved proposals in `template-proposals.html` with zero CSS shadow filters.
   - Each component uses `<svelte:options css="injected" />`, `<article class={['page', page.type, { photo: page.photo }]} lang={page.language}>`, dynamic heading elements (`h{level}` and `h{level + 1}`), `formatPeriod` and `labels` from `./labels`, `alt=""` on `<img>`, Svelte text escaping only (never `{@html}`), full `.page *` reset matching `StyledPage.svelte` / `PlainPage.svelte` (including `<dl>`, `<dt>`, `<dd>`), and `[data-fit]` on every height-bounded content area with `min-height: 0; overflow: hidden` so `PagePreview.svelte` detects overflow accurately.
   - `DocumentPage.svelte`: replace ternary with `const pages = { styled: StyledPage, editorial: EditorialPage, swiss: SwissPage, brief: BriefPage, plain: PlainPage } satisfies Record<TemplateId, Component<{ page: DocumentPageData; level: 1 | 2 }>>`.
   - **Tests required:**
     - Security: `src/lib/server/render-pdf.spec.ts` — parameterized over all 5 `templateIds`: hostile `<script>` / `<img onerror>` payload in every field is escaped (`&lt;script`, no injected tags); CSP header precedes `<style>` and every `src=` / `url(` in `printHtml` starts with `data:`.
     - Unit: `src/lib/server/render-pdf.spec.ts` — all 5 templates render full CV and letter content with and without photo; each template embeds only its expected font family(ies) (`styled`/`plain` → Roboto Condensed only; `editorial`/`brief` → Source Serif 4 + IBM Plex Sans; `swiss` → IBM Plex Sans only); all-empty contact fields render no contact block/icons.
     - Coverage: 100% branches in `src/lib/server/render-pdf.ts` (`pnpm test:coverage`).

3. **Upgrade the template picker in `DocumentEditor` and expand browser, visual, and a11y tests** `[VISUAL]` `[A11Y]` — files: `src/lib/ui/DocumentEditor.svelte`, `messages/en.json`, `e2e/documents.e2e.ts` (G4, G5)
   - Model: **Standard** *(same tier — no switch needed)* — medium effort; composes existing Register `.choice` radio pattern and extends existing Playwright specs.
   - `messages/en.json`: add `template_editorial` ("Editorial"), `template_swiss` ("Swiss"), `template_brief` ("Brief"), and concise hints (`template_styled_hint`, `template_editorial_hint`, `template_swiss_hint`, `template_brief_hint`, `template_plain_hint`); delete `doc_template_hint`.
   - `src/lib/ui/DocumentEditor.svelte`: import `templateIds` and `type TemplateId` from `../templates`; map names & hints exhaustively with `Record<TemplateId, ...>`; render `<fieldset class="field">` + `<legend>{m.doc_template()}</legend>` + five `.choice` rows (`<input id="template-{id}" type="radio" name="template" value={id} bind:group={documents.template} aria-describedby="template-{id}-hint" />`, `<label for="template-{id}">`, `<span class="hint" id="template-{id}-hint">`) styled with profile tokens (`--canvas`, `--tint`, `--border-control`, `--action`, `--focus`) and `min-height: 2.75rem`.
   - `e2e/documents.e2e.ts`:
     - Extend the `shows a full page:` loop with `letter-editorial`, `cv-editorial`, `letter-swiss`, `cv-swiss`, `letter-brief`, `cv-brief` (each checks `Fits on the page.` + `inspect` for axe + screenshot in light & dark).
     - Add a PDF download test verifying `editorial`, `swiss`, and `brief` each produce a 1-page PDF with selectable text in expected order (including `Brief` single-column reading order and `Editorial` / `Swiss` headings & dates).
     - Extend `works with the keyboard alone` to walk through all five template radios with arrow keys and verify persistence across reload.
     - Verify `fits a phone screen` (360 px) stays at zero horizontal overflow with the new 5-row picker.
   - **Tests required:**
     - E2E / visual: `e2e/documents.e2e.ts` — 6 new full-page states (`letter-editorial`, `cv-editorial`, `letter-swiss`, `cv-swiss`, `letter-brief`, `cv-brief`) + updated existing `documents-*` states × `light` & `dark` `[VISUAL]`
     - A11y: `e2e/documents.e2e.ts` — axe `wcag22aa` scan inside `inspect` on every state × `light` & `dark` + arrow-key radio walk & accessible name/description assertions.
     - Integration / E2E: `e2e/documents.e2e.ts` — `fits a phone screen`, PDF download + selectable text extraction for new templates, `e2e/backup.e2e.ts` older backup restore.
   - **Stop after this step.** Implement Steps 1–3, then STOP — the user will switch to a Light model for Step 4.

4. `[SWITCH MODEL → Light]` **Update docs, run propagation checks, and execute the verification battery** — files: `README.md`, `CHANGELOG.md`, `.claude/PROJECT-PROFILE.md` (G1–G5)
   - Model: **Light** — low effort; short prose updates in fixed files and running verification commands.
   - `README.md`: update step 5 under Getting started to mention the five templates (`My design`, `Editorial`, `Swiss`, `Brief`, and `Plain, one column`).
   - `CHANGELOG.md`: add one dated entry under `### Added` describing the three new templates, the updated template picker, and the update note (`pnpm build`, `pnpm helper:install`, reload extension).
   - `.claude/PROJECT-PROFILE.md`: update the document-field and `app.css`-reset rows in §Recurring Propagation Sites to name `src/lib/templates.ts` and all five page templates.
   - Run the Change-Propagation Surface grep checks and all Verification Steps below in order.
   - **Tests required:** no new specs; full verification battery run (see below).

> Implementer rule: never upgrade your own tier silently. If a Light-tagged step needs Heavy reasoning, stop and tell the user.

## Verification Steps (commands, in order)
1. `pnpm lint`
2. `pnpm check`
3. `pnpm test:coverage` *(must meet 100% branch threshold)*
4. `APP_PLY_DIST=/tmp/apply-verify pnpm build` *(builds without overwriting the owner's installed extension in `dist/`)*
5. `pnpm test:e2e --ignore-snapshots` *(flows, PDF rendering, and axe accessibility across light & dark)*
6. `pnpm test:e2e` *(expected to fail only on screenshot diffs for the updated picker in `documents-*` and the 6 new template baselines; any other failure is a defect)*

## Manual Final Stage (NOT automated)
- Review the screenshot diffs and new template baselines in `playwright-report/` (verify `My design` and `Plain` A4 sheets themselves did not shift, and inspect `Editorial`, `Swiss`, and `Brief` in both light and dark themes).
- If all diffs and new pictures look right, the **user** runs `pnpm test:e2e --update-snapshots` manually, then re-runs `pnpm test:e2e` to confirm green.
- To install the update into Chrome, the **user** runs `pnpm build` and `pnpm helper:install`, then reloads `apply` on `chrome://extensions`, and spot-checks one real PDF from each new template in installed Chrome (per `.claude/PROJECT-PROFILE.md` §Known blind spots).
- Implementer never runs `git add`, `git commit`, `git push`, branch creation, `--no-verify`, `--force`, or `--update-snapshots`. All version-control and snapshot updates are **user-only**.

## Out of Scope
- Changing the design or default behavior of `StyledPage.svelte` ("My design") or `PlainPage.svelte` ("Plain, one column").
- Adding a default-template setting in Settings (decided 2026-12-23: keep `My design` as the default).
- Switching `CvMap.svelte` on the Profile page away from `My design` or adding `data-part` edit overlays to the new templates.
- Custom accent-color pickers, font pickers, or multi-page CVs.
- Adding new font files or third-party dependencies.

## Risks & Open Questions
- **PDF font metrics vs. screen preview:** `Source Serif 4` and `IBM Plex Sans` load from the same `.woff2` files in `app.css` and `render-pdf.ts`, so metrics should match closely, but Playwright runs Chromium rather than the owner's installed Chrome — the manual real-Chrome PDF spot-check in the final stage catches any host rendering drift.
- **Long German compound words:** German words (e.g. `Berufserfahrung`, `Komponentenbibliotheken`) can wrap differently in narrow rails (`Editorial` 35 mm left rail, `Swiss` 54 mm right rail). Step 2 sets `overflow-wrap: break-word` and verifies both German and English `fullCv` / `fullLetter` fit cleanly on one A4 page.
- **Existing visual baselines:** Changing `.segments` to the five-row `.choice` list in `DocumentEditor.svelte` changes the right pane of all `documents-*` screenshots (`documents-empty`, `documents-too-long`, `documents-letter`, `documents-cv`, `documents-letter-plain`, `documents-cv-plain`, `documents-phone`) plus adds 12 new baseline PNGs (6 states × light/dark). All snapshot updates stay strictly in the user's manual final stage.

> **Awaiting approval before implementation. Do not proceed until the user confirms.**
