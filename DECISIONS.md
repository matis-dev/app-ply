# Decisions

Why this project is built the way it is, including what was considered and rejected. The changelog records what shipped; this file records what was chosen.

## Adding an entry

- **Log a choice a person made**: a question put to the user and answered, or a call the team made. A detail an agent picked on its own is not an entry.
- **Append only**, in this shape:

  ```markdown
  ### YYYY-MM-DD — <the decision, as a statement>
  Why: <the reason, one or two lines>
  Rejected: <the alternatives, briefly — or "none considered">
  By: <skill or person> · revisit if: <the trigger that would reopen it | never>
  ```

- **Reversing one:** add a new entry with a `Supersedes: YYYY-MM-DD — <title>` line, and add one line, `Superseded by YYYY-MM-DD`, to the old entry. Change nothing else in it.
- **Check before appending.** A decision already logged is not logged twice.

## Entries

### 2026-12-21 — A personal tool for one user, run locally
Why: it automates the owner's own copy-paste workflow. Sharing it with others is a later question.
Rejected: a multi-user hosted service from day one.
By: user (kickoff) · revisit if: the tool is to be shared or hosted for other people

### 2026-12-21 — TypeScript with pnpm, no Python
Why: the owner's preference. One language across the browser and the local server.
Rejected: a Python backend (overkill for this tool).
By: user (kickoff) · revisit if: never

### 2026-12-21 — SvelteKit for the app
Why: one TypeScript project gives both the app-like UI (multi-step flow, persistent preview, notifications, state kept across pages) and the local server endpoints the AI bridge and link fetching need.
Rejected: React + Vite + a separate server (two halves to wire up); Astro with islands (built for content sites, not apps); Angular (overkill); no framework (the flow and state would be hand-built).
By: user (kickoff) · revisit if: never

### 2026-12-21 — Application data lives in the browser (IndexedDB)
Why: the owner's choice. No database server to run, and the server stays stateless.
Rejected: a data folder on disk next to the app; a desktop app (Tauri/Electron).
By: user (kickoff) · revisit if: storage eviction or moving between browsers becomes a real problem; backup export/import is planned for a later slice

### 2026-12-21 — AI through a local bridge to the official CLIs, using existing subscriptions
Why: the owner already pays for Anthropic and Google subscriptions and wants to use them rather than pay per API call. A browser page cannot use a subscription; the official CLIs (Claude Code, Gemini CLI) run on the owner's machine can, so SvelteKit's local server runs them. The same server fetches job links, which a browser page cannot do because of cross-origin rules.
Rejected: pay-per-use API keys called from the browser; using the CLI bridge first and adding API keys later. Copying a subscription's login token into the app was never an option: it is against Anthropic's terms.
By: user (kickoff) · revisit if: the tool is shared or hosted (a bridge to one person's CLIs cannot serve others), or the providers' terms for scripted CLI use rule it out

### 2026-12-21 — The provider is chosen at first launch, then a model and effort level, used throughout
Why: the owner wants one provider for the whole process, picked up front, with model and effort under their control.
Rejected: none considered.
By: user (kickoff) · revisit if: never

### 2026-12-21 — Claude Code and Gemini CLI are both supported in slice 1
Why: the owner wants both subscriptions usable from the start.
Rejected: Claude Code first with Gemini CLI as a small follow-up step (recommended, to keep slice 1 smaller).
By: user (kickoff) · revisit if: slice 1 grows too large to ship as one piece

### 2026-12-21 — Slice 1 is setup, a profile from the CV, posting analysis, and a saved record
Why: analysis is what the owner copy-pastes by hand most often, and it decides whether any documents are needed at all.
Rejected: analysis with a pasted profile only (too thin); adding cover-letter text in slice 1 (too big).
By: user (kickoff) · revisit if: never

### 2026-12-21 — The profile is built by uploading a CV (or a LinkedIn PDF export) and editing what the AI makes of it
Why: it is how any user would start. Importing from the owner's notes folder can come later.
Rejected: importing the notes folder now; reading a LinkedIn profile URL directly (blocked by LinkedIn and against its terms).
By: user (kickoff) · revisit if: a notes import is wanted

### 2026-12-21 — An interrupted analysis keeps its draft and can be run again
Why: the posting and inputs are saved in IndexedDB as the user goes, so leaving the page loses nothing and the server keeps no state.
Rejected: the server finishing the run and holding the result until the user returns.
By: user (kickoff) · revisit if: runs become long enough that re-running is a real cost

### 2026-12-21 — The interface is English-only for now, with every string behind a translation key
Why: a German interface can then be added as one new file.
Rejected: English and German from day one (more work per screen in slice 1); plain strings (every screen touched later).
By: user (kickoff) · revisit if: a second interface language is needed

### 2026-12-21 — Generated documents keep the owner's existing visual style; only the text changes
Why: the owner wants letters and CVs to look like their current ones (source designs in `notes/`). Proposed, not yet confirmed: rebuild that design once as an HTML/CSS template that renders to PDF, because editing text inside an existing PDF while keeping its layout is not reliable. The route is settled when the documents slice is planned.
Rejected: none considered.
By: user (kickoff) · revisit if: the documents slice is planned

### 2026-12-21 — The app's visual direction comes from the owner's own CV and letter
Why: the app and the documents it produces should feel like one world. Graphite paper, Roboto Condensed headings, the diagonal paper cut, a stamp-ink blue-violet accent on the primary action only, and an A4 sheet pane as the signature. The full brief is in `.claude/PROJECT-PROFILE.md` §Design.
Rejected: the same direction with a different accent; fully monochrome; a direction taken from another app's screenshot.
By: user (design-architect, Establish) · revisit if: a redesign is asked for

### 2026-12-21 — Tests: Vitest, Playwright with visual comparison in both themes, and axe accessibility scans
Why: a multi-step app with a security-sensitive local server needs logic, flow, layout, and accessibility coverage. E2E runs against a fake AI CLI, so tests never call a real provider.
Rejected: Playwright without visual comparison; Vitest only.
By: user (testing-architect) · revisit if: visual baselines become more upkeep than they are worth

### 2026-12-21 — Coverage bar: 100% branch on new code in src/lib
Why: the bridge, schemas, and storage hold the security and data-loss branches; components are covered by the e2e flows.
Rejected: 80% lines overall; no fixed bar.
By: user (testing-architect) · revisit if: never

### 2026-12-21 — Slice 1 may add pdfjs-dist, zod, @mozilla/readability, linkedom, and idb
Why: CV text extraction, one schema for AI output and storage, readable posting text from fetched pages, and a thin IndexedDB wrapper. Everything else uses built-ins.
Rejected: none considered.
By: user (planning-architect) · revisit if: a dependency is abandoned or flagged by an advisory
