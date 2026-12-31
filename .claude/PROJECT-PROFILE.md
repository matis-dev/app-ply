# Project Profile

> A lookup table, not documentation. Each section is filled by the skill that needs it, the first time it does. Half-filled is normal.
> States: a real value · `n-a` · `TODO` · `pending: <when>` · `assumed: <value>` (none allowed in a greenfield profile).
> Seeded by `brainstorming-planner` (Kickoff) on 2026-12-21. Only rows the kickoff settled carry values.

## Identity

- **Project:** `app-ply`: a personal, local-first job-application assistant (job search, posting analysis, application record; later tailored cover letters and CVs, and form filling).
- **Stack:** TypeScript · Chrome extension, pages built with SvelteKit (hash addresses, no server) · data in the extension's IndexedDB · a local helper that Chrome starts per task (native messaging) runs the chosen AI tool (Claude Code, or the Antigravity CLI for Gemini), fetches links, and prints PDFs with the installed Chrome
- **Package manager:** pnpm
- **Repo shape:** single package

## Commands (role → the command this project actually uses)

| Role | Command | Notes |
|---|---|---|
| `<lint>` | `pnpm lint` | prettier + eslint |
| `<format>` | `pnpm format` |  |
| `<typecheck>` | `pnpm check` | generates the Paraglide messages first |
| `<test>` | `pnpm test:coverage` | Vitest; fails under 100% branches |
| `<build>` | `pnpm build` | extension and helper, into `dist/` |
| `<e2e>` | `pnpm test:e2e` | Playwright: flows, screenshots, and axe in one run, light + dark |
| `<visual>` | n-a | part of `<e2e>` |
| `<a11y>` | n-a | part of `<e2e>` |
| `<audit>` | `pnpm audit` |  |
| `<run>` | `pnpm build`, then reload app-ply on `chrome://extensions` | first time: README, Getting started. `pnpm helper:install` is run by the owner only |

**Golden / snapshot update command (USER-ONLY — never run by a skill):** `pnpm test:e2e --update-snapshots`
**Report location for failed visual diffs:** `playwright-report/`

## Conventions

- **Design system / UI vocabulary:** own primitives in `src/lib/ui/` on native elements; see §Design
- **Styling:** plain CSS: tokens in `src/lib/styles/tokens.css`, shared elements in `src/app.css`, the rest in component `<style>` blocks
- **State / data layer:** IndexedDB in the browser for all user data; the helper is stateless: one task per start, table in `src/lib/server/tasks.ts`, reached through `src/lib/api.ts`. Wrapper: `src/lib/storage/db.ts` (idb); every read and write is parsed by `src/lib/schemas.ts`
- **Localized?** yes, English only for now; every user-facing string goes through a translation key. Mechanism: Paraglide, `messages/en.json`, used as `m.key()`
- **Test layers in use:** unit + integration: Vitest · e2e + visual: Playwright (light and dark themes) against a fake AI CLI, never a real provider · a11y: @axe-core/playwright rule scan + keyboard walk (decided 2026-12-21)
- **Test file placement:** unit specs next to source as `*.spec.ts`; Playwright specs in `e2e/` (SvelteKit add-on defaults)
- **Coverage bar:** 100% branch on new code in `src/lib`; Svelte components are covered by e2e
- **Approved dependencies:** pdfjs-dist, zod, @mozilla/readability, linkedom, idb, @cantoo/pdf-lib (joins certificates, 2026-12-24); for tests: @axe-core/playwright, @vitest/coverage-v8, fake-indexeddb; for types: @types/chrome. Any other new dependency is asked first.

## Design

- **Does this project have a UI?** yes
- **Direction brief:** (chosen by the owner on 2026-12-22 as "Register", option 3 of three previews; replaces the direction of 2026-12-21)

  ```
  /* direction
  surface:   app shell, new posting, applications, profile, settings, setup · mode: Operate
  visitor:   the owner, mid job-hunt, a posting open in another tab · task: decide fast, then send a good application
  world:     a register with index tabs, bordeaux cloth cover, white sheets, the owner's own CV
  inventory: real profile, postings, dates, company and role names · pictures the owner's CV as the app prints it · absent scores, counts, testimonials
  structure: index tabs over three panes (list, content, details and actions) · weight: middle pane · divides: hairlines
  palette:   anchor bordeaux oklch(42% 0.14 5) · paper near-white tinted to the anchor + dark for night use · accent owns the cover and the one main button
  type:      Source Serif 4 / IBM Plex Sans · tone: editorial headings, technical body
  signature: the owner's CV is the way into the profile: click a part of it to edit it
  refuses:   stat-card dashboard · chat-bubble AI transcript · sparkle/gradient AI decoration
  source:    option 3 of the preview, chosen by the owner 2026-12-22; replaces the 2026-12-21 direction
  */
  ```
- **Structure family in use:** index tabs over three panes: list, content, details and actions (applications, profile); two panes for new posting and setup; settings as a ledger with the explanation on the left
- **Palette:** bordeaux · white sheet, tinted list pane, light and dark · accent owns the cover and the one main button. Errors use a brighter red and always come with text
- **Type pairing:** Source Serif 4 (headings, no capitals) / IBM Plex Sans (everything else)
- **Signature-moment convention:** the owner's CV is the way into the profile: click a part of it to edit it (`src/lib/ui/CvMap.svelte`)
- **Every page:** one `h1` and one or two sentences that say what it is for. A button that cannot be used yet has the reason beside it
- **Letters and CVs keep their own design:** millimetres and paper colours; the app's look never reaches them. My design and Plain use Roboto Condensed, Editorial and Brief use Source Serif 4 with IBM Plex Sans, Swiss uses IBM Plex Sans (`src/lib/templates.ts`)
- **Design tokens live in:** `src/lib/styles/tokens.css`
- **Component vocabulary:** the project's own primitives, built on native elements
- **Themes shipped:** light and dark
- **Default visitor mode:** Operate
- **Refuses:** stat-card dashboard · chat-bubble AI transcript · sparkle/gradient AI decoration

## Security

- **Auth model:** none: a single local user, no accounts. The provider CLIs keep their own logins.
- **Untrusted input enters at:** pasted parts of application forms (Questions), job posting text, fetched job pages, and their structured `JobPosting` data (`application/ld+json`) (passed to the AI CLI as prompt content: prompt-injection risk); web findings about the company and suggested startups (names, descriptions, sources, websites) returned by web-search AI runs, plus the optional suggestion field and followed company names; replies of the job boards and followed companies' job lists (Ashby, Personio as XML, Greenhouse, Recruitee), and the links, titles, places, and texts in them; company job page links entered by the owner; requests to the helper (Chrome admits only this extension's id); job links and their redirects; uploaded CV PDFs, certificates, photos, and backup files; document text rendered to HTML for Chrome; AI output; IndexedDB contents
- **Secrets come from:** none held by the app; the AI tools store their own credentials
- **Standard tracked:** pending: security-architect
- **Accepted risks:** none yet

## Search Visibility

- **Is this project a public web property?** no. A local personal tool: n-a the rest

## Distribution

- n-a: a personal tool, not distributed. Revisit if it is shared with others.

## Documentation Targets

| File | Path | Updated when |
|---|---|---|
| Changelog | `CHANGELOG.md` | every session (Rolling History) |
| Decisions | `DECISIONS.md` | a user decision in a question round, appended in the file's header format |
| README | `README.md` | setup/scripts/feature-list changes |
| Security | `docs/security.md` | a protection changes, a provider is added, or a provider's tool is updated (repeat its check by hand) |

## Product Definition

- **Where specs live:** `docs/plans/`: `roadmap.md` lists the stories in order with their status, `stories/` holds one file per story, and dated files are implementation plans. The whole folder is local only (ignored by git), so a fresh clone does not have it
- **Tracker:** none
- **Priority vocabulary:** none; the order in `docs/plans/roadmap.md` is the priority
- **Estimate scale:** n-a
- **Acceptance-criteria format:** Given / When / Then
- **Slice ceiling:** one session that ends in one commit (inferred from `git log`)
- **Definition of Done:** gates green, docs updated, screenshots reviewed by the owner

## Commit Convention

- Sentence case, imperative, no type prefix or scope, no period, for example `Add setup, CV profile, posting analysis and records` (inferred from the first two commits; no config file enforces it)

## Deployment

- pending: only if the tool is shared or hosted. Today it runs locally with pnpm.

## Guardrails Specific to This Project

- **Do not touch:** `notes/`: the owner's personal documents (CV PDFs, cover letter, photo). Source material for the document templates; never commit it.
- **Dependency override:** `htmlparser2@10>domutils` is raised to `^4.1.0` in `pnpm-workspace.yaml` (2026-12-23), because linkedom 0.18.15, the latest, still brings domutils 3 with six advisories. None was reachable: app-ply never calls the affected functions. Remove it once linkedom asks for htmlparser2 11 or later.
- **Intentionally kept legacy names:** IndexedDB stays `'apply'` (`src/lib/storage/db.ts`) so existing Chrome extension data is preserved with no migration; the `agy` CLI agent stays `'apply'` (`.agents/agents/apply.md` in `src/lib/server/cli/agy.ts`) so the verified CLI lockdown is not altered without a live re-check; Chrome native messaging host is `app.app_ply.helper` (Chrome forbids hyphens in host names).
- **Security-sensitive sinks in this codebase:** the helper's request handling (`src/helper/serve.ts`, `src/lib/server/tasks.ts`); the extension's permissions and page policy (`src/extension/manifest.ts`); spawning the AI CLIs (tools must be off; only the tasks `research` and `suggest` may search the web, and neither may ever get the profile); printing with Chrome (`src/lib/server/render-pdf.ts`: page policy and sandbox must stay on); server-side link fetching; the job board, followed company, and startup-list requests (`src/lib/server/jobs/`, including `src/lib/server/jobs/lists.ts`: criteria only for boards, strict slug rebuilt from letters, digits, and inner dashes and validated by `companyRequest` before querying hiring systems, where it is part of the host name for Personio and Recruitee, no redirects; any `https` job link is accepted for followed companies on Greenhouse and Recruitee only); PDF parsing; joining certificates (`joinCertificates` in `src/lib/pdf/certificates.ts`: it cleans at every join, because a certificate from a restored backup was never checked by the upload); rendering AI output
- **Known blind spots** (things a green pipeline does *not* prove):
  - The tests use stand-in CLIs (`e2e/bin/claude`, `e2e/bin/agy`). An update of a real tool that changes flags or output shape passes every gate; recheck against `docs/spikes/cli-bridge.md` and repeat the check in `docs/security.md`. A renamed or refused search tool gives no error: every analysis would just say that nothing was found. `agy` ignores permission rules it no longer knows, with only a warning.
  - `pnpm test:coverage` fails for want of `virtual:paraglide/…` when `pnpm build`, `pnpm check`, or `pnpm test:e2e` runs at the same time, because all of them write `src/lib/paraglide`. Run it alone.
  - A changed screenshot ends its browser test early, so what comes after it is not checked. Run those tests once more with `--ignore-snapshots`.
  - Tests never ask a real job board. A board that changes its format looks like one that does not answer. Germany's public job board has no official interface description; what was tested is in `docs/plans/2026-12-24-find-jobs.md`.
  - Tests never ask the real Personio, Greenhouse, or Recruitee either. Last tried on 2026-12-28 with the built helper in a temporary folder: previews of `personio` (67 open), `n26` (16), and `bunq` (20); one search with `Software Engineer`, `Engineer`, and `Manager` following all three: 23 Personio and 7 Greenhouse jobs, all with text and without leftover markup, 72 left out, 0 missing. bunq had no job in Germany, so its real reply was read once more with a German place added: 20 jobs, all with clean text. The most tags in one real text were 114; the limit is 5,000.
  - Tests never ask the real Ashby (`api.ashbyhq.com`). A format change looks like an unreachable company or names the company as missing. Last tried on 2026-12-28 with the built helper in a temporary folder (`n8n` preview: 75 open jobs, 5 titles; search with `Software Engineer`, `Solutions Engineer`, `Engineer` following `n8n`: 5 matching Ashby jobs returned with local places first, 70 left out, 0 missing).
  - The helper is started by Chrome with Chrome's search path, not the terminal's. The start script keeps both, so a new Node version needs `pnpm helper:install` again.
  - Tests never start the helper from a real Flatpak Chrome; a stand-in plays `flatpak-spawn`. The owner's Chrome is `com.google.Chrome` from Flatpak, and it reads `~/.var/app/com.google.Chrome/config/google-chrome/NativeMessagingHosts`, not `~/.config/google-chrome`. After changing `HELPER` in `src/lib/messages.ts` or `src/helper/install.ts`, run `pnpm helper:install` and check the connection in that Chrome's Settings.
  - Chrome ends the helper about two seconds after a page cancels or closes. Cleaning up must stay quick; leftovers older than ten minutes are removed by the next run.
  - Browser tests run and print in Playwright's Chromium, not in the installed Chrome. After a Chrome update, make one real PDF and compare it with `docs/spikes/pdf.md`.
  - A page that cuts off its overflow looks fine with the short sample CV. Check every view that draws a document with a long one too (`longFacts` in `e2e/cv-details.e2e.ts`, `longCvs` in `e2e/documents.e2e.ts`).
  - Whether a real AI leaves a fact empty that the posting does not state. The stand-in always gives the same answer. Last tried on 2026-12-24 with three made-up postings each on Claude Sonnet and Gemini Neon.
  - Whether a real AI omits invented salary expectations, start dates, and placeholders in a cover letter when a posting asks for them. The stand-in always gives the same letter. Last tried on 2026-12-24 with made-up postings and profile on Claude Sonnet and Gemini Neon.
  - Whether a real AI keeps a salary or start date that the owner typed into a letter when it revises or shortens the text. Last tried on 2026-12-24 with one made-up letter, shortened on Claude Sonnet; not tried on Gemini.
  - Whether a real AI shortens a CV enough to fit one page. The stand-in always answers with a short text.
  - Tests join made-up certificates only. After an update of `@cantoo/pdf-lib`, join a real one and look at every page, above all signatures and stamps.
  - No test uses a real photo; browser tests use a two-pixel square and the PDF size spike used generated images. After changing photo encoding, add a real photo and compare a printed letter with an older PDF.
  - The minimum Chrome version is written by hand in `src/extension/manifest.ts`. No test compares it with the CSS that is used.
  - CSS shadow filters turn text into images in a PDF. The document templates draw shadows as gradients.
  - Tests never search the web or try real startup names for `suggest` (`e2e/suggestions.e2e.ts` plays `suggest` via `answer`). Last tried on 2026-12-28 with the built helper in a temporary folder: 4 runs each on Claude Code 2.1.358 (Sonnet, medium, 3.1–38.2 s: 10/10/10/0 startups, 7/7/8/0 lists, 1 wrong company `Terra One` → `ashby:terra`) and Antigravity CLI 1.6.4 (Gemini Neon, medium, 7.1–62.7 s: 10/10/10/0 startups, 6/7/6/0 lists, 0 wrong companies, 30/30 real `https://` websites with 0 Google redirects); Enpal was omitted when followed, hidden OS-search instructions were ignored with no other tool called, and zero copies were left on disk.
  - Tests for structured posting data (`src/lib/server/job-data.spec.ts`, `src/lib/server/fetch-posting.spec.ts`) use made-up pages; a job system can change its JSON-LD format without failing the suite. Last tried on 2026-12-24 with the built helper and real links: Ashby, HelloFresh, Recruitee, Personio, Greenhouse, N26, Teamtailor, and Join worked. Workday answered the helper with 429, also for a single request, while the saved page was read correctly. No page stated a closing date in its data, so that part has never met a real page.
  - The limits for a fetched page (20,000 tags, 100 levels, 10 seconds to read, in `src/lib/server/fetch-posting.ts`) are tested with made-up pages only. Last compared on 2026-12-30 with eight real pages from job sites: at most 7,459 tags (a long list of jobs) and 26 levels.
  - Whether a real AI keeps `company.name` and `role.title` as the posting writes them without translating them. The stand-in always returns the same answer.
  - `pnpm build` replaces the files of the extension the owner is using. For trying things out, set `APP_PLY_DIST` to another folder, as the browser tests do.

## Recurring Propagation Sites

- The date of an analysis → show it with `analysedOn` from `src/lib/analyse.ts`; `createdAt` is only the order of the list
- A field in `src/lib/schemas.ts` → `src/lib/server/prompts.ts`, `src/lib/ui/AnalysisSheet.svelte`, `src/lib/ui/AnalysisFacts.svelte`, `src/lib/ui/PostingAsksFor.svelte`, `src/lib/ui/DocumentEditor.svelte`, `src/lib/posting-facts.ts` (facts and requested items of the posting), `tests/samples.ts`, `e2e/bin/replies.json`, and stored records (old ones that no longer match are hidden)
- A field of a question in `src/lib/schemas.ts` → `questionsSystem` or `answerSystem` in `src/lib/server/prompts.ts`, `src/lib/questions.ts`, `src/lib/ui/QuestionAnswer.svelte`, `tests/samples.ts`, `e2e/bin/replies.json`; raise `PROTOCOL` when a task sends or returns it
- A view of an application in `src/lib/ui/ApplicationViews.svelte` → every screenshot that shows an application, and its width at 320 px
- A field in `analyseRequest` → the shared `postingAndProfile` in `src/lib/schemas.ts` only if letters and CVs should accept it too
- An error code in `src/lib/errors.ts` → `messages/en.json`
- A document field in `src/lib/schemas.ts` → `src/lib/documents/{Styled,Editorial,Swiss,Brief,Plain}Page.svelte`, `src/lib/documents/edit.ts`, `src/lib/documents/build-cv.ts`, `src/lib/documents/numbers.ts` (which texts are checked for unknown numbers, and which count as known), `src/lib/ui/DocumentEditor.svelte`, `src/lib/ui/CvFields.svelte`, `src/lib/server/prompts.ts`, `tests/samples.ts`, `tests/long.ts`, `e2e/bin/replies.json`, and backups made earlier
- A document template in `src/lib/templates.ts` (its `letterLine` is measured; measure again when the width or type size of a letter changes) → `src/lib/documents/DocumentPage.svelte`, `src/lib/server/render-pdf.ts`, `src/lib/ui/DocumentEditor.svelte`, `messages/en.json`, `src/lib/server/render-pdf.spec.ts`, `e2e/documents.e2e.ts`, `README.md`; raise `PROTOCOL` in `src/lib/messages.ts`
- A message between page and helper in `src/lib/messages.ts` → `src/lib/api.ts`, `src/helper/serve.ts`, `e2e/fixtures.ts`; raise `PROTOCOL`, because Chrome keeps the old extension until it is reloaded. The same goes for a changed answer of a task: the page's schemas are strict and would refuse it after the AI run
- A job board in `src/lib/server/jobs/` → `jobSources` in `src/lib/schemas.ts`, `src/lib/server/jobs/find.ts`, `src/lib/ui/job-names.ts`, `src/lib/server/jobs/jobs.spec.ts`, `messages/en.json` (what a search does), `README.md`, `docs/security.md`; raise `PROTOCOL`
- Which boards a search asks → `boardsFor` in `src/lib/jobs.ts`, used by the form, the rows of a search, and the helper
- What a job board gets, or a limit on how much is read from it → `sentTo` in `src/lib/ui/job-names.ts` and `more` in the board's file in `src/lib/server/jobs/`, or Find jobs describes the search wrongly
- A field in `foundJobSchema` → the board adapters, `toMatch` in `src/lib/jobs.ts`, `src/lib/ui/JobList.svelte`, `src/lib/ui/JobDetails.svelte`, `tests/samples.ts`, and the stored last list (one that no longer matches is dropped)
- A task in `src/lib/server/tasks.ts` → `src/lib/server/tasks.spec.ts`, `e2e/bin/reply.ts` (sample answers of both stand-ins)
- The task `pdf` takes a list of one or two pages (letter, then CV) → `src/lib/server/render-pdf.ts`, `src/lib/ui/DocumentEditor.svelte`; raise `PROTOCOL`
- An AI provider or model in `src/lib/providers.ts` → `settingsSchema`, `src/lib/server/cli/ai.ts` and an adapter, `src/lib/ui/model-names.ts`, `messages/en.json` (models, the two login and install errors), a stand-in in `e2e/bin/`, `README.md`, `docs/security.md`; raise `PROTOCOL`
- A permission in `src/extension/manifest.ts` → the table in `README.md`
- A stored key in `src/lib/storage/db.ts` (`template`, `length`, …) → `exportAll`, `importAll`, and `backupSchema`, or it is missing from backups
- A field that only an applied application has → `undoApplied` in `src/lib/storage/db.ts` (so undoing clears it and stays valid under `recordSchema`), and the undo dialog in `src/routes/records/[id]/+page.svelte`
- Size limit for a kept file (`PDF_MAX_BYTES`) → stated both when saving (`sentSchema` / `makeSentFiles`) and in `backupSchema` (`pdfBase64`); they must stay equal or one saved file makes a backup impossible to restore
- `src/app.css` styles for headings, lists, or text → the reset in all five document templates (`src/lib/documents/{Styled,Editorial,Swiss,Brief,Plain}Page.svelte`), or the preview differs from the PDF
- A profile section in `src/lib/sections.ts` → its fields there, `src/lib/ui/CvFields.svelte`, the titles in the profile page, the parts in `src/lib/ui/CvMap.svelte`, `messages/en.json`. Not every section belongs to the CV details: profile text, template, and certificates are left out of `editing` in `src/routes/profile/[[section=profileSection]]/+page.svelte`
- A block in one of the five document templates → its `data-part` name, the page breaks under `.more`, and `src/lib/ui/CvMap.svelte`, or it cannot be clicked on the profile
- A browser test with an applied application → fix the clock (`page.clock.setFixedTime`), or its state and list order change 14 days after its day of applying
- Whether two links are the same job → `linkKey` in `src/lib/jobs.ts`, never a comparison of the links themselves
- Whether two jobs may be the same → `nameKey` in `src/lib/jobs.ts`, never a comparison of titles or names themselves
- Whether two links follow the same company → `followKey` in `src/lib/schemas.ts`
- Whether a job board lists a followed company's job too → `withoutCopies` in `src/lib/jobs.ts`; test it with places as the boards write them ("München", "Germany")
- Whether a followed company's job matches a wanted title → `isWantedTitle` in `src/lib/jobs.ts`
- A hiring system for followed companies → `companySystems` in `src/lib/schemas.ts`, `companyFrom` and `companyPage` in `src/lib/jobs.ts`, a reader in `src/lib/server/jobs/` and its entry in `src/lib/server/jobs/companies.ts`, `messages/en.json` (`companies_url_hint`, `error_company_link`, `suggestions_hint`), `README.md`, `docs/security.md`; raise `PROTOCOL`
- Which names are tried for a startup's job list → `src/lib/server/jobs/lists.ts`
- Which places count as open to someone in Germany → `src/lib/server/jobs/places.ts`
- Recruitee ends on 10 February 2027 → remove its reader and its name from the texts, but keep `recruitee` in `companySystems`, or stored companies and backups that hold it become unreadable

<!-- m-skills-fingerprint: 2756467879 -->
