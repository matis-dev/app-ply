# Plan: See what the posting wants you to include

Story: [02](stories/02-posting-asks-for.md). Rules that apply to it: [roadmap](roadmap.md#rules-for-every-story). Both files are local only (ignored by git), so these links do not work in a fresh clone.

## Context
Job postings often ask applicants to include specific items — a salary expectation, an earliest start date, work references, or a portfolio link — beyond a standard CV and cover letter. Today the owner only catches these by rereading the saved posting text, and the AI cover-letter run has no explicit guard against inventing a salary or inserting placeholders when the posting asks for them. The analysis will extract what the posting asks for, show it on the application page and beside the cover letter (with a note to add those points by hand), and instruct the cover-letter prompt to leave out facts the profile does not state.

## Goals (from the story)
- G1 Analysing a posting that asks for items such as a salary expectation and earliest start date lists them on the application page under a heading saying the posting asks for them.
- G2 Opening that application's cover letter shows the same list beside the letter with a line saying to add these points by hand.
- G3 A posting that asks for nothing special shows neither the list nor its heading on either page.
- G4 A cover letter written by the AI for such a posting contains no invented salary or start date, and no placeholder.
- G5 Applications and backups saved before this story still open as before.

## Done When (each one checked in the running app)
- After analysing a posting that asks for a salary expectation and earliest start date, the application page lists both under **The posting asks for**.
- Opening **Letter** for that application shows **The posting asks for**, the same items, and the note to add them by hand beside the letter — both before and after writing the letter.
- Opening **CV** for that same application does not show **The posting asks for**.
- An application whose posting asked for nothing special (empty `asksFor: []`) and an application saved before this story (no `asksFor` field) show neither the list nor its heading on the application page or the letter page.
- A real AI letter run on a made-up posting asking for salary expectation and earliest start date (with a made-up profile stating neither) produces a letter with no invented salary, no invented start date, and no placeholder.
- `tests/backup-slice-2.json` and records saved with Story 01 (`postingFacts`, no `asksFor`) still load as before.

## Ask Before (the only stops during the work)
- Adding a dependency or an extension permission.
- Any change to stored data other than the one optional `asksFor` field below.
- More than eight real AI runs. **Approving this plan includes up to eight in step 2**, on the owner's subscription, with made-up text only (up to 3 per installed provider plus up to 2 retries if a prompt needs one adjustment).

## Approach
**Recommended:** one new top-level optional field `asksFor: z.array(short).max(12).optional()` on `analysisSchema`, required on `analysisReply` (`analysisSchema.required({ postingFacts: true, asksFor: true })`).

- *Stored format:* top-level optional on `analysisSchema` so both pre-Story-01 records (no `postingFacts`) and Story-01 records (with `postingFacts`, no `asksFor`) stay valid under strict `recordSchema` (G5).
- *Answer format:* required on `analysisReply`, so the AI must return `asksFor: []` when the posting asks for nothing beyond a CV and cover letter, instead of silently omitting the field.
- *Filtering:* extend `src/lib/posting-facts.ts` with `askedItems(analysis)` reusing `stated` to drop blank entries and `"Not stated"` if the AI bleeds the other prompt rule into `asksFor`.
- *Not in `letterRequest`:* `letterRequest` picks `{ company, role, fit }` and stays unchanged. The letter run already receives the full posting text, and `letterSystem` gains an explicit rule to leave out requested items not present in the profile (no invention, no placeholder, no "will discuss in interview" filler) because the owner adds them by hand.
- *Shared display component:* one small component `src/lib/ui/PostingAsksFor.svelte` (native `<section class="group">`, `<h2>`, optional `<p class="hint">`, bulleted `<ul>`) rendered in `src/routes/records/[id]/+page.svelte` (no note) and in `src/lib/ui/DocumentEditor.svelte` when `type === 'letter'` (with the "by hand" note).

**Alternative:** nest `asksFor` as an optional array inside `postingFacts`, or inline the markup separately in both Svelte files. Nesting inside `postingFacts` would either break Story-01 records (if required on `postingFacts`) or prevent `analysisSchema.required(...)` from requiring it in `analysisReply` without rebuilding the nested object, and mixes "facts stated by the posting" (shown in "At a glance") with "items requested from the applicant" (shown in its own section and beside the letter). Inlining the markup duplicates styles (`overflow-wrap: anywhere`, list spacing) across two files.

**Tradeoff:** `asksFor` items are written by the AI in short plain English (matching `role.focus`, `fit.strengths`, and `fit.hurdles`) rather than verbatim German quotes, so they read consistently under the English heading and note. The original wording remains in the saved posting text on the application page.

This reverses no entry in `DECISIONS.md`.

## Files to Modify
- `src/lib/schemas.ts` — add optional `asksFor: z.array(short).max(12).optional()` to `analysisSchema`; require `asksFor: true` in `analysisReply`
- `src/lib/schemas.spec.ts` — test `asksFor` optionality on `analysisSchema`, requirement on `analysisReply`, bounds (12 items, 300 chars), and Story-01 compatibility (`postingFacts` present, `asksFor` absent)
- `src/lib/server/prompts.ts` — add `asksFor` rules to `analysisSystem` (and except `asksFor` from `"Not stated"`); add no-invention / no-placeholder rule for requested missing facts to `letterSystem`
- `src/lib/server/prompts.spec.ts` — assert the new `analysisSystem` and `letterSystem` rules
- `src/lib/server/tasks.spec.ts` — assert `letter` refuses an `analysis` carrying `asksFor`
- `src/lib/messages.ts` — raise `PROTOCOL` from `7` to `8`
- `src/lib/posting-facts.ts` — add `askedItems(analysis)` reusing `stated`
- `src/lib/posting-facts.spec.ts` — unit tests for `askedItems` at 100% branch coverage
- `tests/samples.ts` — add `asksFor: ['Salary expectation', 'Earliest start date']` to `analysis`; set `asksFor: undefined` on `record` (representing an older record)
- `e2e/bin/replies.json` — add the same `asksFor` array to `analysis`
- `src/routes/records/[id]/+page.svelte` — render `<PostingAsksFor items={asks} />` in `<aside class="pane details stack">` above `At a glance`
- `src/lib/ui/DocumentEditor.svelte` — render `<PostingAsksFor items={asks} note={m.asks_by_hand()} />` right below the title/intro when `type === 'letter'`
- `messages/en.json` — add `asks_title` and `asks_by_hand`
- `e2e/analyse.e2e.ts` — check `asksFor` after analysis and hostile text in `asksFor`
- `e2e/records.e2e.ts` — keep `closing` fixture focused on facts (`asksFor: undefined`), add tests for `asksFor` shown, hidden when empty/absent, and 360 px overflow with 300-char items
- `e2e/documents.e2e.ts` — add tests for `asksFor` beside the letter (before and after writing, with `inspect('documents-letter-asks')`), hidden on CV tab, hidden when empty/absent, hostile text rendered as plain text, and 360 px overflow
- `CHANGELOG.md`, `README.md`, `docs/security.md`, `.claude/PROJECT-PROFILE.md`, `docs/plans/roadmap.md` — step 5 docs and profile updates

## Files to Create
- `src/lib/ui/PostingAsksFor.svelte` — shared read-only section rendering the heading, optional note, and bulleted list when non-empty

## Reused Utilities (do not duplicate)
- `src/lib/schemas.ts` — `short` (`z.string().max(300)`) and `.required(...)` pattern on `analysisReply`
- `src/lib/posting-facts.ts` — `stated` helper for filtering blank strings and `"Not stated"`
- `src/app.css` — `.group`, `.hint`, and `.details h2` typography and spacing
- `src/lib/ui/AnalysisSheet.svelte` — `ul.plain` disc-list styling (`display: grid; gap: var(--space-1); padding-left: 1.2rem; list-style: disc`)
- `e2e/fixtures.ts` — `seed` and `inspect` (screenshots + axe in both light and dark themes)

## Design Notes
- Direction brief: unchanged ("Register", `.claude/PROJECT-PROFILE.md` §Design — index tabs over three panes, bordeaux cover / white sheet, Source Serif 4 / IBM Plex Sans, signature CV map).
- Visitor mode: Operate. Scanability and calm hierarchy outrank decoration; no cards, badges, or warning colours.
- Design-system components / primitives used: native `<section class="group">`, `<h2>`, `<p class="hint">`, `<ul>`, `<li>` inside `PostingAsksFor.svelte`.
- Placement:
  - Application page (`src/routes/records/[id]/+page.svelte`): in `<aside class="pane details stack">`, directly above **At a glance** (below **Next step** and **Sent it?**), so requested items are seen without scrolling past the full metadata list.
  - Letter page (`src/lib/ui/DocumentEditor.svelte`): in `<form class="pane details stack">`, directly below the `h1` and intro line, only when `type === 'letter'` — visible immediately beside the letter preview both before writing and while editing, and above "What should change?" so the owner sees the "by hand" note first.
- Custom styling justification: only `section { overflow-wrap: anywhere; }` (preventing 300-char unbreakable tokens from overflowing a 360 px screen, matching `AnalysisFacts.svelte` and `AnalysisSheet.svelte`) and the four-line `ul` disc list rule matching `AnalysisSheet.svelte`.
- Grey paths designed:
  - Pre-Story-02 record (`asksFor: undefined`) → nothing rendered on either page.
  - Posting asks for nothing special (`asksFor: []`) → nothing rendered on either page.
  - AI returns blank or `"Not stated"` entries → filtered out by `askedItems`; if none remain, nothing rendered.
  - Switching between Letter and CV tabs on an application with `asksFor` → shown on Letter, absent on CV.
  - Letter not written yet vs letter already written → shown in both states on the Letter tab.
  - Long 300-char unbreakable items at 360 px → wrapped cleanly with zero horizontal scroll.
  - Hostile HTML/script strings in `asksFor` → escaped as plain text by Svelte.

| Key in `messages/en.json` | Text |
|---|---|
| `asks_title` | The posting asks for |
| `asks_by_hand` | Add these points by hand if you want to include them. The AI leaves out what is not in your profile. |

## Trust Boundaries
No new trust boundary. `asksFor` comes from the existing tool-less `analyse` run and is displayed read-only.

| Boundary | Untrusted input | Control | Enforced at |
|---|---|---|---|
| AI answer → storage and page | List items shaped by a posting (may request sensitive docs such as an ID copy, or carry HTML/script payloads) | Strict array of at most 12 strings of at most 300 chars; neutral phrasing ("The posting asks for", "if you want to include them", never recommending submission); rendered strictly as text, never `{@html}` or links | `src/lib/schemas.ts:analysisReply`, `src/lib/ui/PostingAsksFor.svelte` |
| Saved analysis → letter AI run | `asksFor` on stored analysis | Not included in `letterRequest` (`pick({ company, role, fit })`); `letterSystem` explicitly forbids inventing requested facts or inserting placeholders | `src/lib/schemas.ts:letterRequest`, `src/lib/server/prompts.ts:letterSystem` |

- Privilege changes: none.
- Data leaving: nothing new. `asksFor` is included in backups automatically because records are.
- Remaining risk: a posting can ask for something inappropriate (such as an identity card copy) or misleading; app-ply repeats what the posting asks for without recommending it. Documented in `docs/security.md`.

## Accessibility Contract
No new interactive controls — read-only semantic content only.
- Pattern: native `<section>`, `<h2>` (descending cleanly from each page's `<h1>`), `<p>`, `<ul>`, `<li>`.
- Accessible name/role: heading `The posting asks for` (level 2) followed by a standard list (`list` / `listitem`); no redundant ARIA.
- Keyboard map: unchanged; focus order in both panes is unaffected (no focusable elements added).
- Focus on open / close: n-a (no overlay or route change).
- Announced: n-a (static record data rendered with the view).
- Target size: n-a (no interactive controls).
- Non-colour cue: everything is stated in plain words; no colour-only indicators.

## Change-Propagation Surface
Protocol A (Shared Data Shape — adding `asksFor` to `analysisSchema` / `analysisReply`):
- Type / schema definition → `src/lib/schemas.ts` (`analysisSchema`, `analysisReply`; `letterRequest` keeps `pick({ company, role, fit })`).
- Helper/extension protocol → `src/lib/messages.ts` (`PROTOCOL` 7 → 8, because strict `analysisSchema` on an un-reloaded extension would reject `asksFor` after the AI run).
- Prompts → `src/lib/server/prompts.ts` (`analysisSystem`, `letterSystem`).
- Normalizer / derived helper → `src/lib/posting-facts.ts` (`askedItems`).
- Templates / views → `src/lib/ui/PostingAsksFor.svelte` (`[NEW]`), `src/routes/records/[id]/+page.svelte`, `src/lib/ui/DocumentEditor.svelte`. `AnalysisSheet.svelte` and `AnalysisFacts.svelte` need no change (unsaved analysis on `src/routes/+page.svelte` has no side pane either, same as Story 01).
- User-facing strings → `messages/en.json` (`asks_title`, `asks_by_hand`).
- Fixtures & stand-in AI → `tests/samples.ts` (`analysis` + `record`) and `e2e/bin/replies.json` (must match `tests/samples.ts` verbatim; verified by `cli.spec.ts` and `tasks.spec.ts`).
- Stored records & backups → pre-Story-01 records, Story-01 records (`postingFacts` without `asksFor`), and `tests/backup-slice-2.json` remain valid; a backup containing `asksFor` cannot be restored by an older build (noted in `CHANGELOG.md`).
- Verification: `grep -rn "analysisSchema\|analysisReply\|asksFor" src tests e2e` to confirm every consumer and fixture is accounted for, plus `pnpm build` (not just `pnpm check`) to verify Svelte templates.

## Model Routing Summary
| Step | Tier | Effort | One-line reason |
|---|---|---|---|
| 1 | Standard | medium | Prompt wording for both `analysisSystem` and `letterSystem` governs G1, G3, and G4 |
| 2 | Standard | medium | Judging live AI answers on both `analyse` and `letter` and refining prompt wording if needed |
| 3 | Light | medium | One-line helper in `posting-facts.ts`, one small Svelte component, and wiring two pages |
| 4 | Light | medium | E2E, visual, overflow, and hostile-text tests following established patterns |
| 5 | Light | low | Documentation updates in fixed files and running the verification gates |

## Step-by-Step Changes

1. `[SWITCH MODEL → Standard]` **Schema, prompts, protocol, and fixtures** — files: `src/lib/schemas.ts`, `src/lib/schemas.spec.ts`, `src/lib/server/prompts.ts`, `src/lib/server/prompts.spec.ts`, `src/lib/server/tasks.spec.ts`, `src/lib/messages.ts`, `tests/samples.ts`, `e2e/bin/replies.json` `[SEC]` (G1, G3, G4, G5)
   - Model: **Standard** — prompt rules must separate routine CV/cover-letter boilerplate from real extras, and must stop the letter model from inventing salary/start dates or placeholders.
   - `src/lib/schemas.ts`: add `asksFor: z.array(short).max(12).optional()` to `analysisSchema`; update `analysisReply = analysisSchema.required({ postingFacts: true, asksFor: true })`.
   - `src/lib/messages.ts`: raise `PROTOCOL` from `7` to `8`.
   - `src/lib/server/prompts.ts`:
     - In `analysisSystem`:
       - Add rule for `"asksFor"`: lists only specific extra items the posting explicitly asks applicants to include or attach (such as salary expectation, earliest start date or notice period, certificates or work references, portfolio or work samples, a photo, or a specific question/keyword to include). Leave out a standard CV and cover letter, and leave out job requirements or qualifications. State each item neutrally in a few plain English words — never recommend sending it. Nothing in it comes from the research block or general knowledge. Return an empty list (`[]`) when the posting asks for nothing beyond a CV and cover letter; never write `"Not stated"`.
       - Update the `"Anywhere else, when the posting does not state something, write 'Not stated'"` line so `"postingFacts"` and `"asksFor"` are clearly excepted.
     - In `letterSystem`:
       - Add rule: if the posting asks for something the profile does not state — such as a salary expectation, a start date, or a notice period — leave it out completely. Never invent a figure or date, never insert a placeholder such as `"[Betrag]"` or `"[Datum]"`, and never write that it will be discussed later; the candidate adds these points by hand.
   - `tests/samples.ts` & `e2e/bin/replies.json`: add `asksFor: ['Salary expectation', 'Earliest start date']` to `analysis` in both files; set `record.analysis` to `{ ...analysis, postingFacts: undefined, asksFor: undefined }`.
   - **Tests required:**
     - Unit (`src/lib/schemas.spec.ts`): `analysisSchema` accepts an analysis without `asksFor` (including one that has `postingFacts` from Story 01), with `asksFor: []`, and with items; `analysisReply` refuses missing `asksFor`; both refuse 13 items and a 301-char item; the frozen first-version record remains untouched and passes.
     - Unit (`src/lib/server/prompts.spec.ts`): `analysisSystem` names `"asksFor"`, empty list `[]`, excluding standard CV/cover letter, and neutral repetition; `letterSystem` forbids inventing a salary/start date or inserting a placeholder when the profile does not state them.
     - Security / Integration (`src/lib/server/tasks.spec.ts`): `analyse` returns `asksFor`; `letter` refuses an `analysis` carrying `asksFor` (never calls `generate`).
     - Coverage: 100% branch on touched lines in `src/lib/schemas.ts` and `src/lib/server/prompts.ts`.

2. **Check with the real AI** — files: none unless a prompt needs one adjustment (G1, G3, G4)
   - Model: **Standard** *(same tier — no switch needed)*
   - Build into a temporary folder (`APP_PLY_DIST=<tmp> pnpm build`) and send tasks to the built helper for each installed provider (Claude Code and/or Antigravity CLI), using a made-up profile (no salary, no start date) and made-up postings:
     1. `analyse` on a German posting asking for `Gehaltsvorstellung`, `frühestmöglicher Eintrittstermin`, and `Arbeitszeugnisse` → `asksFor` lists those three items cleanly.
     2. `analyse` on a posting asking only for "CV and cover letter" plus normal skill requirements (React, TypeScript, degree) → `asksFor` is `[]`.
     3. `letter` (German) on posting #1 with the made-up profile → letter text contains no invented salary/amount, no invented start date / "ab sofort", and no placeholder (`[...]`, `XXX`, `___`).
   - If a check fails, adjust the prompt once and re-run only the failed case (staying within the 8-run budget). If it still fails, stop and report the output to the owner.
   - **Tests required:** none (stand-in AI cannot verify Criterion 4 or real prompt compliance).
   - **Implement step 2, then STOP. Do not proceed — the user will switch models first.**

3. `[SWITCH MODEL → Light]` **Filter helper and UI display** — files: `src/lib/posting-facts.ts`, `src/lib/posting-facts.spec.ts`, `src/lib/ui/PostingAsksFor.svelte` `[NEW]`, `src/routes/records/[id]/+page.svelte`, `src/lib/ui/DocumentEditor.svelte`, `messages/en.json` `[VISUAL]` (G1, G2, G3, G5)
   - Model: **Light** — one-line helper reusing `stated`, one small native Svelte component, and straightforward placement in two views.
   - `src/lib/posting-facts.ts`: add `askedItems({ asksFor }: Pick<Analysis, 'asksFor'>)` returning `(asksFor ?? []).filter((item) => stated(item) !== undefined)`.
   - `messages/en.json`: add `asks_title` and `asks_by_hand` from Design Notes.
   - `src/lib/ui/PostingAsksFor.svelte`: render `<section class="group">` with `<h2>{m.asks_title()}</h2>`, optional `<p class="hint">{note}</p>`, and `<ul>` of `<li>{item}</li>` when `items.length > 0`; `section { overflow-wrap: anywhere; }` and disc list styling matching `AnalysisSheet.svelte`.
   - `src/routes/records/[id]/+page.svelte`: derive `asks = $derived(askedItems(analysis))` and render `<PostingAsksFor items={asks} />` in `<aside class="pane details stack">` right above `<section class="stack facts">` ("At a glance").
   - `src/lib/ui/DocumentEditor.svelte`: derive `asks = $derived(askedItems(record.analysis))` and render `{#if type === 'letter'}<PostingAsksFor items={asks} note={m.asks_by_hand()} />{/if}` right below the heading/intro `<div class="group">` inside `<form class="pane details stack">`.
   - **Tests required:**
     - Unit (`src/lib/posting-facts.spec.ts`): `askedItems` returns items as given; returns `[]` when `asksFor` is `undefined` or `[]`; drops `""`, whitespace, `"Not stated"`, and `"not stated."` while keeping real items (including `"Not stated in posting: portfolio"`).
     - Coverage: 100% branch on `src/lib/posting-facts.ts`.

4. **Browser, visual, overflow, and security tests** — files: `e2e/analyse.e2e.ts`, `e2e/records.e2e.ts`, `e2e/documents.e2e.ts` `[VISUAL]` `[SEC]` (G1–G5)
   - Model: **Light** *(same tier — no switch needed)*
   - `e2e/analyse.e2e.ts`:
     - In the first test (`analyses a pasted posting and saves the record`), assert **The posting asks for** heading and both `analysis.asksFor` items appear before `inspect('analyse-result')`.
     - In the hostile-text test (`AI text is shown as text, never as markup`), include `asksFor: [summary]` and verify it renders as plain text with zero `img` elements.
   - `e2e/records.e2e.ts`:
     - In `closing`, set `asksFor: undefined` so `records-facts` baselines stay focused on posting facts.
     - Add test verifying `asksFor` heading and items show when present, and neither heading nor list appears when `asksFor` is `undefined` (old record) or `[]` or only `"Not stated"`.
     - Extend phone overflow test (`long facts fit a phone screen` or sibling test) to include a 300-char unbreakable `asksFor` item at 360 px with zero horizontal overflow.
   - `e2e/documents.e2e.ts`:
     - Add test for an application with `asksFor`: on the Letter page (both empty and with a letter written), **The posting asks for**, both items, and the "by hand" note are visible; call `inspect('documents-letter-asks')` (covers light + dark themes and axe scan); switching to **CV** hides the heading and items.
     - Add test verifying neither the heading nor items appear on the Letter page when `asksFor` is `undefined` or `[]`.
     - Add test verifying hostile markup in `asksFor` renders as plain text on the Letter page (no injected `img`/`script`), and a 300-char unbreakable `asksFor` item causes zero horizontal overflow at 360 px.
   - **Tests required:**
     - E2E / visual: `analyse-result` (updated) × light/dark, `documents-letter-asks` (new) × light/dark `[VISUAL]`.
     - A11y: axe scan via `inspect` on both updated/new views × light/dark + existing keyboard walk specs unchanged and green.
     - Security: hostile HTML payload in `asksFor` rendered strictly as text on both `/records/[id]` and `/records/[id]/letter`.

5. **Documents, profile, and full gate run** — files: `CHANGELOG.md`, `README.md`, `docs/security.md`, `.claude/PROJECT-PROFILE.md`, `docs/plans/roadmap.md`
   - Model: **Light** *(same tier — no switch needed)*
   - `CHANGELOG.md`: add entry under `[Unreleased]` → `### Added` describing what is new, that earlier applications keep working without the list, `PROTOCOL` 8, backup compatibility note, and update steps (`pnpm build`, `pnpm helper:install`, reload extension).
   - `README.md`: update "Analyse a posting" and "Write the letter and the CV" with one sentence each.
   - `docs/security.md`: under "What is not covered", note that a posting can ask for something that should not be sent (such as an identity card copy), and app-ply repeats what the posting asks for without recommending it.
   - `.claude/PROJECT-PROFILE.md`: add `src/lib/ui/PostingAsksFor.svelte` and `src/lib/ui/DocumentEditor.svelte` to the `analysisSchema` row under §Recurring Propagation Sites; add a blind spot under §Guardrails noting that the stand-in AI cannot prove whether a real AI omits invented salary/start dates or placeholders in a letter (with the date and models checked in step 2).
   - `docs/plans/roadmap.md`: set Story 02 status to `done` once all automated gates (except expected screenshot diffs) pass.
   - **Tests required:** none (docs only), followed by the full gate battery below.

> Implementer rule: never upgrade your own tier silently. If a Light-tagged step needs more, stop and tell the owner.

## Verification Steps (commands, in order)
1. `pnpm lint`
2. `pnpm check`
3. `pnpm test:coverage` (must stay at 100% branches in `src/lib`)
4. `APP_PLY_DIST=<tmp> pnpm build` (temporary folder so the live extension in `dist/` is not replaced)
5. `pnpm test:e2e` (runs Playwright flows, screenshots in light + dark, and axe scans)
6. `pnpm audit`

Four screenshot comparisons are expected to fail on the first run: `analyse-result` in light and dark themes (now shows **The posting asks for**), and `documents-letter-asks` in light and dark themes (new baseline). All other tests and axe scans must pass.

## Manual Final Stage (NOT automated)
- Review failed visual diffs at `playwright-report/`.
- If diffs are intended, the **user** runs `pnpm test:e2e --update-snapshots` manually and re-runs `pnpm test:e2e`.
- To use the change in Chrome, the **user** runs `pnpm build` and `pnpm helper:install`, then reloads app-ply on `chrome://extensions`.
- Implementer never runs `git add`, `git commit`, or `git push`, never switches branches, never skips hooks, and never touches `notes/`. Staging, committing, and pushing are **user-only**.

## Out of Scope
- Saving the owner's salary expectation, start date, or notice period (covered by the application-forms plan).
- Checking whether the cover letter contains the listed points.
- Ticking points off as done.
- Adding `asksFor` to applications analysed earlier (covered by Story 12, "Analyse again").
- Showing `asksFor` on the unsaved-analysis fallback in `src/routes/+page.svelte` (which also omits "At a glance").

## Risks & Open Questions
- **German boilerplate vs real extras:** postings often say "aussagekräftige Bewerbungsunterlagen (Anschreiben, Lebenslauf und Zeugnisse)". The prompt draws the line at anything beyond CV and cover letter (so `Zeugnisse` / certificates are included, while CV and cover letter alone give `[]`). Step 2 checks this with the real AI.
- **Real AI discipline in cover letters (Criterion 4):** some models strongly default to writing a placeholder or "über mein Gehalt spreche ich gerne persönlich" when a posting asks for salary. Step 2 verifies with the real AI before any UI work begins.
- **Protocol bump (`PROTOCOL` 8):** updating the helper requires `pnpm build && pnpm helper:install` and reloading the extension so the page and helper stay in sync.

> **Awaiting approval before implementation. Do not proceed until the user confirms.**
