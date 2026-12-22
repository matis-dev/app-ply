# Project Profile

> A lookup table, not documentation. Each section is filled by the skill that needs it, the first time it does. Half-filled is normal.
> States: a real value · `n-a` · `TODO` · `pending: <when>` · `assumed: <value>` (none allowed in a greenfield profile).
> Seeded by `brainstorming-planner` (Kickoff) on 2026-12-21. Only rows the kickoff settled carry values.

## Identity

- **Project:** `apply`: a personal, local-first job-application assistant (posting analysis, application record; later tailored cover letters and CVs, and form filling).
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
| `<run>` | `pnpm build`, then reload apply on `chrome://extensions` | first time: README, Getting started. `pnpm helper:install` is run by the owner only |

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
- **Approved dependencies (slice 1):** pdfjs-dist, zod, @mozilla/readability, linkedom, idb; for tests: @axe-core/playwright, @vitest/coverage-v8, fake-indexeddb; for types: @types/chrome. Any other new dependency is asked first.

## Design

- **Does this project have a UI?** yes
- **Direction brief:** (established 2026-12-21 by design-architect, Establish mode; kept by the owner)

  ```
  /* direction
  surface:   app shell, setup, profile, analyse, records · mode: Operate
  visitor:   the owner, mid job-hunt, a posting open in another tab · task: decide fast whether to apply
  world:     the owner's own CV and letter, A4 sheets, Bewerbungsmappe, office date stamp, graphite pencil
  inventory: real profile, posting text, dates, company and role names · pictures the owner's document style; me.png (later slices) · absent counts, scores, testimonials, any invented figure
  structure: master-detail · weight: right pane = an A4 sheet · divides: the diagonal paper cut from the owner's CV
  palette:   anchor stamp-ink blue-violet oklch(50% 0.17 270) · paper technical-light (L ~98.5, tinted to anchor) + dark (L ~17) for night use · accent owns the one primary action per screen
  type:      Roboto Condensed (headings, uppercase, as the CV) / Inter (body) · tone: austere-technical
  signature: the right pane is an A4 sheet in the owner's CV style, diagonal cut included; the analysis sits on it now, the cover letter later
  refuses:   stat-card dashboard · chat-bubble AI transcript · sparkle/gradient AI decoration
  source:    established this run, from notes/MateuszKruszona_CV.pdf and notes/MateuszKruszona_Letter.pdf
  */
  ```
- **Structure family in use:** master-detail (analyse, records); wizard for setup
- **Palette:** stamp-ink blue-violet · light and dark paper, graphite greys · accent owns the primary action
- **Type pairing:** Roboto Condensed / Inter · austere-technical
- **Signature-moment convention:** the A4 sheet pane in the owner's document style
- **Design tokens live in:** `src/lib/styles/tokens.css`
- **Component vocabulary:** the project's own primitives, built on native elements
- **Themes shipped:** light and dark
- **Default visitor mode:** Operate
- **Refuses:** stat-card dashboard · chat-bubble AI transcript · sparkle/gradient AI decoration

## Security

- **Auth model:** none: a single local user, no accounts. The provider CLIs keep their own logins.
- **Untrusted input enters at:** job posting text and fetched job pages (passed to the AI CLI as prompt content: prompt-injection risk); requests to the helper (Chrome admits only this extension's id); job links and their redirects; uploaded CV PDFs, photos, and backup files; document text rendered to HTML for Chrome; AI output; IndexedDB contents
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

## Commit Convention

- Sentence case, imperative, no type prefix or scope, no period, for example `Add setup, CV profile, posting analysis and records` (inferred from the first two commits; no config file enforces it)

## Deployment

- pending: only if the tool is shared or hosted. Today it runs locally with pnpm.

## Guardrails Specific to This Project

- **Do not touch:** `notes/`: the owner's personal documents (CV PDFs, cover letter, photo). Source material for the document templates; never commit it.
- **Security-sensitive sinks in this codebase:** the helper's request handling (`src/helper/serve.ts`, `src/lib/server/tasks.ts`); the extension's permissions and page policy (`src/extension/manifest.ts`); spawning the AI CLIs (tools must be off); printing with Chrome (`src/lib/server/render-pdf.ts`: page policy and sandbox must stay on); server-side link fetching; PDF parsing; rendering AI output
- **Known blind spots** (things a green pipeline does *not* prove):
  - The tests use stand-in CLIs (`e2e/bin/claude`, `e2e/bin/agy`). An update of a real tool that changes flags or output shape passes every gate; recheck against `docs/spikes/cli-bridge.md` and repeat the check in `docs/security.md`. `agy` ignores permission rules it no longer knows, with only a warning.
  - The helper is started by Chrome with Chrome's search path, not the terminal's. The start script keeps both, so a new Node version needs `pnpm helper:install` again.
  - Chrome ends the helper about two seconds after a page cancels or closes. Cleaning up must stay quick; leftovers older than ten minutes are removed by the next run.
  - Browser tests run and print in Playwright's Chromium, not in the installed Chrome. After a Chrome update, make one real PDF and compare it with `docs/spikes/pdf.md`.
  - CSS shadow filters turn text into images in a PDF. The document templates draw shadows as gradients.
  - `pnpm build` replaces the files of the extension the owner is using. For trying things out, set `APPLY_DIST` to another folder, as the browser tests do.

## Recurring Propagation Sites

- A field in `src/lib/schemas.ts` → `src/lib/server/prompts.ts`, `src/lib/ui/AnalysisSheet.svelte`, `tests/samples.ts`, `e2e/bin/replies.json`, and stored records (old ones that no longer match are hidden)
- An error code in `src/lib/errors.ts` → `messages/en.json`
- A document field in `src/lib/schemas.ts` → `src/lib/documents/{StyledPage,PlainPage}.svelte`, `src/lib/documents/{edit,build-cv}.ts`, `src/lib/ui/{DocumentEditor,CvFields}.svelte`, `src/lib/server/prompts.ts`, `tests/{samples,long}.ts`, `e2e/bin/replies.json`, and backups made earlier
- A message between page and helper in `src/lib/messages.ts` → `src/lib/api.ts`, `src/helper/serve.ts`, `e2e/fixtures.ts`; raise `PROTOCOL`, because Chrome keeps the old extension until it is reloaded
- A task in `src/lib/server/tasks.ts` → `tasks.spec.ts`, `e2e/bin/reply.ts` (sample answers of both stand-ins)
- An AI provider or model in `src/lib/providers.ts` → `settingsSchema`, `src/lib/server/cli/ai.ts` and an adapter, `ModelFields.svelte`, `messages/en.json` (models, the two login and install errors), a stand-in in `e2e/bin/`, `README.md`, `docs/security.md`; raise `PROTOCOL`
- A permission in `src/extension/manifest.ts` → the table in `README.md`
- A stored key in `src/lib/storage/db.ts` → `exportAll`, `importAll`, and `backupSchema`, or it is missing from backups
- `src/app.css` styles for headings, lists, or text → the reset in both document templates, or the preview differs from the PDF
