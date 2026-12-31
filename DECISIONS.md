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
Superseded by 2026-12-22

### 2026-12-21 — The provider is chosen at first launch, then a model and effort level, used throughout
Why: the owner wants one provider for the whole process, picked up front, with model and effort under their control.
Rejected: none considered.
By: user (kickoff) · revisit if: never

### 2026-12-21 — Claude Code and Gemini CLI are both supported in slice 1
Why: the owner wants both subscriptions usable from the start.
Rejected: Claude Code first with Gemini CLI as a small follow-up step (recommended, to keep slice 1 smaller).
By: user (kickoff) · revisit if: slice 1 grows too large to ship as one piece
Superseded by 2026-12-22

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
Superseded by 2026-12-22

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

### 2026-12-21 — PDFs are made with one click by the Chrome installed on the machine
Why: the local server prints the same page the preview shows, so the file matches it and its text stays selectable. A test took about one second and needed no new package. This settles the route left open in "Generated documents keep the owner's existing visual style": the design is rebuilt as an HTML/CSS template.
Rejected: the browser's print dialog (extra clicks, and the result depends on the dialog's settings).
By: user (planning-architect) · revisit if: the tool must run where Chrome or Chromium is not installed

### 2026-12-21 — For each job the AI may select, reorder, and reword the CV, using only facts from the profile
Why: a CV aimed at the job is worth more than a fixed one. Employers, titles, and dates never change, and the owner can edit the text before making the PDF.
Rejected: changing only the summary and order; translating only.
By: user (planning-architect) · revisit if: reworded bullets turn out to overstate the facts

### 2026-12-21 — The CV is one page
Why: it matches the owner's design. The AI picks what matters most for the job, and the app warns when the text does not fit.
Rejected: up to two pages (the second page would need a new layout).
By: user (planning-architect) · revisit if: one page leaves out too much for senior roles

### 2026-12-21 — Slice 2 also includes an applied date, backup and restore, a plain template, and PNG/JPEG export
Why: the owner wants to see where and when they applied, to move the data to another browser, to have a version for application systems that misread two columns, and to save documents as images.
Rejected: leaving any of the four for later.
By: user (planning-architect) · revisit if: slice 2 grows too large to ship as one piece

### 2026-12-22 — Facts for application forms are saved once by the owner; the AI only drafts longer texts
Why: salary, notice period, and work permit must be exactly right on every form. The AI drafts open questions from the profile, and anything unknown stays empty.
Rejected: letting the AI answer every question.
By: user (planning-architect) · revisit if: too many questions stay empty on real forms

### 2026-12-22 — The form helper is switched off on LinkedIn
Why: LinkedIn's rules do not permit such browser extensions, and using one can get the account restricted.
Rejected: using it there at the owner's own risk.
By: user (planning-architect) · revisit if: LinkedIn changes its rules

### 2026-12-22 — Form filling also includes analysing the open page, marking as applied from the panel, and remembering answers
Why: postings behind a login can then be analysed, and the whole application is finished in one place.
Rejected: leaving any of the three for later.
By: user (planning-architect) · revisit if: form filling grows too large to ship as one piece

### 2026-12-22 — The whole tool is a Chrome extension with a small local helper
Why: one thing to open, nothing to start, and form filling needs an extension anyway. Chrome starts the helper when it is needed; the helper runs the official CLIs with the owner's own login, fetches links, and prints PDFs. SvelteKit and IndexedDB stay. The move is slice 3, and form filling becomes slice 4.
Supersedes: 2026-12-21 — AI through a local bridge to the official CLIs, using existing subscriptions (only the local server as the bridge; subscriptions and CLIs stay)
Rejected: keeping the app and its server and adding a small extension beside it (two things to start and keep in step). An extension without a helper was never possible: it cannot run the CLIs.
By: user (planning-architect) · revisit if: the tool must run in other browsers, or Chrome stops allowing extensions added by hand

### 2026-12-22 — Gemini is added through the Antigravity CLI, as a second provider
Why: the owner wants to use the Google subscription too. Third-party guides report that personal subscriptions no longer work in Gemini CLI, and the Antigravity CLI passed the safety test with every tool blocked.
Supersedes: 2026-12-21 — Claude Code and Gemini CLI are both supported in slice 1 (only Gemini CLI as the tool; two providers stay)
Rejected: Gemini CLI, as planned first.
By: user (planning-architect) · revisit if: an update of the Antigravity CLI no longer passes the check in `docs/security.md`, or Google's terms rule out scripted use

### 2026-12-22 — For Gemini, apply offers Helium and Neon
Why: the shortest list: a fast model and a stronger one.
Rejected: adding Carbon (reported to use up the limit fastest); all four, with Hydrogen (Helium replaces it).
By: user (planning-architect) · revisit if: Google retires one of them, or Neon turns out too weak for letters

### 2026-12-22 — Setup checks the connection in the provider step, with nothing preselected
Why: a separate connection step held only one sentence and one button, costing a screen without adding a decision, and preselecting Claude Code chose a provider before the owner had picked one.
Rejected: keeping three steps; starting the connection check automatically on selection (arrow keys select radio buttons as they move, which would trigger checks while navigating).
By: user (planning-architect) · revisit if: connection setup grows into more than one check button

### 2026-12-22 — The app gets the "Register" look: tabs on top, three panes, bordeaux, and the CV as the way into the profile
Why: the owner found the app hard to use. CV details and photo were hidden, pages did not explain themselves, and an analysis led nowhere. The owner compared three clickable directions and picked this one. Letters and CVs keep their own design.
Supersedes: 2026-12-21 — The app's visual direction comes from the owner's own CV and letter
Rejected: Folder (petrol, everything in a side navigation); Post (yellow, a progress line for each application).
By: user (design-architect) · revisit if: a redesign is asked for

### 2026-12-23 — The company is looked up on the web in a separate run that never sees the profile
Why: recent facts such as layoffs or poor employee reviews should reach the verdict. A posting can hold hidden instructions, so the AI that may search must not know the profile, and the AI that knows the profile must not search. It runs before every analysis, because the verdict is where it helps most.
Rejected: web search in the analysis itself (a posting could put parts of the profile into a search); a longer prompt without search (the AI would only repeat what it remembers); research only on request.
By: user (planning-architect) · revisit if: the extra time or quota per analysis becomes a problem, or a tool can no longer be limited to web search

### 2026-12-23 — Add Editorial, Swiss, and Brief templates; keep My design as the default
Why: the owner wants polished alternatives alongside My design and the bare Plain template — covering an editorial rail, a Swiss asymmetric grid, and a styled single-column ATS layout — without adding new fonts or settings.
Rejected: adding only one or two of the three; adding a default-template setting in Settings (switching per application stays one click).
By: user (planning-architect) · revisit if: one of the new templates becomes the one used for most applications

### 2026-12-23 — The owner chooses for each CV between one page and more pages
Why: one page leaves out too much for a long career, and the profile cut off everything below the first page. One page must always stay inside the A4 borders: the type gets up to 8% smaller, then the AI shortens the text up to twice, and a text that is still too long cannot be downloaded. A letter stays one page.
Supersedes: 2026-12-21 — The CV is one page
Rejected: one or two pages at most; always one page.
By: user (debugging-architect) · revisit if: the smaller type is hard to read on paper

### 2026-12-23 — The template picked on the profile is the one new applications start with
Why: the owner wants to see the whole CV in each template and keep the one that fits, without choosing it again for every application. Saved applications keep theirs.
Supersedes: 2026-12-23 — Add Editorial, Swiss, and Brief templates; keep My design as the default (only the fixed default; My design is still the first choice)
Rejected: a switch that only changes the preview.
By: user (debugging-architect) · revisit if: different kinds of jobs need different templates

### 2026-12-23 — Profile has a dedicated Template and length gallery; both choices set the default for new applications
Why: a dropdown above the CV hid the other four templates and forced clicking through each one blindly, while forcing multi-page mode hid whether a CV still fit on one page. A dedicated wide gallery shows all five live A4 sheets side by side with real fit readouts; on edit sections the CV stays one page when it fits and expands only when raw profile data overflows so every block stays clickable.
Rejected: a 2-column miniature grid beside the full CV (miniatures too narrow); a text radio list beside the CV (still one template at a time); preview-only length toggle without saving a default; strict one-page clipping on edit sections (hides lower blocks from click-to-edit).
By: user (design-architect, planning-architect) · revisit if: the number of templates grows beyond a single screen of cards

### 2026-12-23 — Rename the tool from apply to app-ply, including the native helper, while keeping IndexedDB and the agy agent unchanged
Why: updates the visible brand, Chrome extension manifest, package name, current docs, folder instructions ("the app-ply folder"), backup exports (writing `"app": "app-ply"` while still restoring legacy `"apply"` backups), safe internal identifiers, and the Chrome native messaging host (`app.app_ply.helper`, since Chrome forbids hyphens in host names) with start script `app-ply-helper`. Keeping IndexedDB as `apply` preserves existing browser data with no migration, and keeping the `agy` agent as `apply` preserves the verified Antigravity CLI lockdown.
Rejected: visible-only rename; keeping the `app.apply.helper` native host; referring to "the project folder" instead of "the app-ply folder".
By: user (planning-architect) · revisit if: storage migrates to a new IndexedDB version or the Antigravity CLI lockdown is re-tested from scratch

### 2026-12-24 — The company lookup can be turned off on New posting
Why: the lookup is a second AI run, and the owner may not want to spend the tokens. It stays on by default, the choice sits beside the button that spends them, and it is remembered.
Supersedes: 2026-12-23 company lookup (only that it runs before every analysis).
Rejected: a switch in Settings (out of sight when the cost is incurred); a choice that resets for every posting.
By: user (the toggle) and Claude (its place and default) · revisit if: the lookup is turned off more often than not

### 2026-12-24 — A job finder gets jobs from the open data of job boards, started by a click
Why: real, current postings with their full text, and fetching them costs no tokens. The owner enters the criteria, and only those reach the job boards.
Rejected: an AI web search (tokens for every search, outdated links); both together; a daily check in the background.
By: user (brainstorming-planner) · revisit if: a job board closes or changes its interface, or too many suitable jobs are only on LinkedIn, StepStone, or Indeed

### 2026-12-24 — The job finder first covers a place in Germany, remote in Germany, and remote in Europe
Why: these need no account and no key. Germany's public job board covers places; Himalayas and Jobicy cover remote jobs.
Rejected: on-site jobs outside Germany in the first version (they need an Adzuna account and a stored key, and bring only an excerpt of each job); Arbeitnow for remote jobs (no search of its own, 53 remote jobs among its newest 900).
By: user (the scope) and Claude (the two remote boards, after a test) · revisit if: the first version is in use and jobs abroad are still wanted

### 2026-12-24 — A search works without a profile; comparing with the profile is a choice, on by default
Why: criteria come first, and a plain list is useful on its own. The comparison needs a profile and costs an AI run, so it can be turned off.
Rejected: asking for the profile before any search.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-24 — The AI sorts the 25 newest found jobs into good, possible, and poor fit, and more on request
Why: one AI run per search, with a reason for each job. The full analysis runs only for jobs the owner picks.
Rejected: filters without AI (does not say what suits the owner); a full analysis of every job; comparing all found jobs; comparing only ticked jobs.
By: user (brainstorming-planner) · revisit if: good jobs often sit below the first 25

### 2026-12-24 — Search criteria are job title, place, radius, remote, words or companies to exclude, working hours, no agencies, and the posting's language
Why: the owner wants all of them in the first version.
Rejected: none considered.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-24 — The job finder is its own first tab, "Find jobs"
Why: criteria, found jobs, and the selected job fit the three panes the app already uses.
Rejected: a third way in New posting beside a link and pasted text (fuller page, less room for a list).
By: user (brainstorming-planner) · revisit if: a redesign is asked for

### 2026-12-24 — A found job is analysed through New posting, filled in with its link and text
Why: the owner can check the text and the company lookup before tokens are spent. An unfinished posting is only replaced after asking.
Rejected: starting the analysis at once from the found job.
By: user (brainstorming-planner) · revisit if: the extra click gets in the way

### 2026-12-24 — The job finder remembers one set of criteria, the last results, and dismissed jobs
Why: the list is still there on return, new jobs are marked, and dismissed jobs stay away. The results are not part of a backup, because the next search replaces them.
Rejected: several named searches (more screens, can be added later); remembering only the criteria.
By: user (brainstorming-planner) · revisit if: the owner keeps switching between two sets of criteria

### 2026-12-24 — "Remote in Germany" always includes home office by agreement, clearly marked
Why: more results, without another checkbox. On Germany's public job board, 86 of 101 home-office jobs in a test were by agreement and 10 were fully remote.
Rejected: only fully remote jobs unless the owner asks for the others; only fully remote jobs.
By: user (planning-architect) · revisit if: office jobs far away crowd out the first 25

### 2026-12-24 — The icon opens Find jobs
Why: the owner wants to start with the list of found jobs.
Rejected: opening New posting, as before.
By: user (planning-architect) · revisit if: never

### 2026-12-24 — The gaps found after Find jobs become stories that are built one at a time
Why: reading more from postings, checking what the AI claims, tracking after applying, keeping analyses current, and startup jobs are too much for one plan. The stories go into `docs/plans/`; the prompt that writes them is `docs/plans/2026-12-24-roadmap-prompt.md`.
Rejected: choosing one gap and leaving the others unplanned.
By: user (brainstorming-planner) · revisit if: a real application shows a more urgent gap

### 2026-12-24 — The AI suggests startups from rankings, the owner confirms them, and their jobs come from their own job lists
Why: many startup jobs are only on the companies' own websites. The AI looks for companies without getting the profile; the jobs themselves are read without AI, so they are current and cost no tokens.
Rejected: only companies the owner adds; a list built into the app (goes out of date).
By: user (brainstorming-planner) · revisit if: too few startups offer an open job list

### 2026-12-24 — After applying, app-ply tracks the outcome, a follow-up date, and notes
Why: the app stopped at "applied", although it asks for the date so that the owner knows when to follow up. Follow-ups are shown in the app only.
Rejected: none; the owner chose all three.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-24 — The PDF files that were sent are kept with the application
Why: before an interview the owner must see exactly what the company received, also after a template or the photo has changed.
Rejected: locking the texts when marked as applied (a changed template would still change the page); leaving texts editable without a copy.
By: user (brainstorming-planner) · revisit if: backups get too large

### 2026-12-24 — The stories are built in the order that helps to send the first application
Why: jobs have been analysed, but no application has been sent yet. More from postings, the check of numbers, and email come before tracking, and startup jobs come last.
Rejected: startup jobs first; the smallest story of each theme first.
By: user (product-architect) · revisit if: applications go out and tracking becomes urgent

### 2026-12-24 — An application asks to follow up 14 days after applying
Why: it gives the company time to answer while the posting is still fresh. The day can be changed for each application.
Rejected: 7 days; 21 days.
By: user (product-architect) · revisit if: most companies answer later than that

### 2026-12-24 — "Analyse again" replaces the analysis, with one step of undo
Why: the same behaviour as letters and CVs, and a worse result can be taken back.
Rejected: replacing without undo; keeping all versions.
By: user (product-architect) · revisit if: comparing analyses becomes useful

### 2026-12-24 — Applying by email gets a text to copy and one PDF with letter, CV, and certificates
Why: the owner also applies by email, and today letter and CV are two files. A package for joining PDFs is asked for before it is added.
Rejected: only the text; leaving email out.
By: user (product-architect) · revisit if: no suitable package exists

### 2026-12-24 — Plans, the roadmap, and stories in `docs/plans/` are kept out of git
Why: they are working notes. The security notes and test records stay tracked, because the README links to them.
Rejected: tracking the dated plans; ignoring all of `docs/`, which would break the README links in a fresh clone.
By: user · revisit if: someone else has to work from the plans

### 2026-12-24 — The analysis keeps the job title as the posting writes it
Why: the title goes into the subject of an application email. The analysis is written in English, so a German title could be translated there.
Rejected: leaving the prompt as it is and correcting the title in the email.
By: user (planning-architect) · revisit if: a real AI still translates titles, or the English pages become hard to read

### 2026-12-24 — Certificates are joined with the package `@cantoo/pdf-lib`
Why: scripts and embedded files in a certificate must not reach the joined file. The installed pdf.js can merge PDFs, but it copies both. In a test the package gave identical pages for 15 ordinary PDFs, and nothing harmful was left of a hostile one.
Rejected: `@pdfme/pdf-lib` (same results, but one maintainer and fewer users); no new package, which would have ended the story.
By: user (planning-architect) · revisit if: the package is no longer maintained, or pdf.js can leave out scripts and embedded files

### 2026-12-24 — All certificates are ticked until the owner chooses for an application
Why: none is forgotten, and the choice is then remembered for each application.
Rejected: none ticked at first, which means ticking them again for every application.
By: user (planning-architect) · revisit if: most applications need only a few of them

### 2026-12-24 — The order of the certificates can be changed with two buttons
Why: they follow the CV in the order of the list, and a new certificate would otherwise always come last.
Rejected: the order of adding, where changing it means removing and adding again.
By: user (planning-architect) · revisit if: never

### 2026-12-26 — The letter and the CV are kept as two files, without the one PDF
Why: certificates can add up to 30 MB to every application, and a backup holds 200 MB. They stay in the profile.
Rejected: also keeping the one PDF with the certificates; a list of the ticked certificates, which can be wrong when the files were sent separately.
By: user (planning-architect) · revisit if: it matters which certificates a company received

### 2026-12-26 — New photos are stored as JPEG
Why: Chrome unpacks a WebP photo inside a PDF. In a test, a letter with a photo had 1.5 MB with WebP and 0.2 MB with JPEG, which matters for downloads and for the kept files.
Rejected: keeping WebP, which would fill a backup after roughly 50 to 75 applications.
By: user (planning-architect) · revisit if: Chrome keeps WebP photos packed in a PDF

### 2026-12-28 — A followed company's job matches a wanted title by all its words, loosely compared
Why: in 689 open jobs at 13 companies, any one word gave 205 jobs for "Senior Web Engineer", most of them unrelated. Levels such as Senior do not count, and Developer, Engineer, and Entwickler are the same.
Rejected: every word as typed, which misses "Frontend Engineer" for "Frontend Developer"; any one word.
By: user (planning-architect) · revisit if: suitable jobs are often among those left out

### 2026-12-28 — Jobs of followed companies are kept when they are open in Germany, in the EU as a whole, or name no country
Why: their lists give a place in words but no distance. The rest is counted as left out.
Rejected: following the choices under Where, which misses suburbs and other spellings of a city; every place, which lists jobs only open in the US.
By: user (planning-architect) · revisit if: on-site jobs far away crowd the list

### 2026-12-28 — Jobs of followed companies have no age limit and are compared first
Why: the lists hold open jobs only, and most of them are older than the 28 days that apply to job boards.
Rejected: comparing the newest jobs first, where they would wait behind the job boards; the 28 days for all jobs.
By: user (planning-architect) · revisit if: followed companies regularly fill the first 25

### 2026-12-28 — Recruitee is built although its open access ends on 10 February 2027
Why: the owner wants all three systems of the story. Until that day the lists can be read without a key; after it, a request needs a token that only the hiring company can create.
Rejected: Personio and Greenhouse only; Recruitee's XML feed, which may be meant for partner job boards and may close too; Personio only.
By: user (planning-architect) · revisit if: Recruitee answers with 401, or moves the date

### 2026-12-28 — Suggested startups appear in the middle pane of Find jobs
Why: each one has a sentence, a source, the number of open jobs, titles, and a checkbox, which needs width. The owner asks in the box on the left, and closing the result leaves the job list as it was.
Rejected: in the box on the left (ten startups in the narrow column get very long); a page of its own (the owner has to leave Find jobs, and it is the largest change).
By: user (planning-architect) · revisit if: the result pushes the job list out of reach too often

### 2026-12-28 — The AI that suggests startups gets the names of the followed companies
Why: it can then look for others, so a repeated run brings new ones. The page says so before the click. app-ply also removes followed companies itself, because the AI may ignore the rule.
Rejected: sending only the field or region and removing followed companies afterwards, which leaves few or none on a repeated run.
By: user (planning-architect) · revisit if: the names of followed companies should stay on the computer

### 2026-12-29 — app-ply supports Chrome from Flatpak, although that weakens Chrome's sandbox
Why: the owner uses this Chrome, and it can start the helper only with the permission `org.freedesktop.Flatpak`, which lets it run any program on the computer. The README and `docs/security.md` say so and show how to take it back.
Rejected: supporting only Chrome outside Flatpak, such as Google's own package, which keeps the sandbox closed.
By: user (rolling-history) · revisit if: Chrome from Flatpak can start a native helper without this permission, or the owner moves to another Chrome

### 2026-12-29 — Find jobs shows which sources a search asked, what each got, and what it brought
Why: it answers whether everything was asked, so the list can be trusted and gaps are seen.
Rejected: a focus on why jobs were removed; a focus on watching the search run.
By: user (brainstorming-planner) · revisit if: the question is more often why a job is missing

### 2026-12-29 — The results of all sources appear together when the search ends
Why: the helper sends one reply per task, and every task shares that way of answering. The rows say what is being asked from the start.
Rejected: each source updating when it answers, which changes the messages between the helper and the pages.
By: user (brainstorming-planner) · revisit if: one slow source often holds up the others

### 2026-12-29 — After a search, the view folds to one line above the job list and is saved with it
Why: the jobs stay within reach, and the details are still there on return.
Rejected: staying open, which pushes the list down; disappearing after the search.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-29 — Each source shows how many jobs it sent and how many are in the list
Why: this shows whether a source is worth asking. A source that reached its limit says that there may be more.
Rejected: only the jobs in the list; every step of the filtering, which is the most work in every source.
By: user (brainstorming-planner) · revisit if: the two numbers are often far apart and nobody can tell why

### 2026-12-29 — Followed companies share one row in the view of a search
Why: it stays short with up to 20 companies. Those without an answer are named.
Rejected: one row for each company, which would show the ones that never bring a job.
By: user (brainstorming-planner) · revisit if: it is unclear which companies are worth following

### 2026-12-29 — What a source got is described in the words of the form
Why: it is readable, and it leaves out the filters that a source does not get.
Rejected: the exact addresses that were called.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-29 — The folded line names sources without a complete answer and replaces the notices about them
Why: nothing is said twice, and a gap is seen without opening anything.
Rejected: opening the view by itself; keeping the notices as well.
By: user (brainstorming-planner) · revisit if: a missing source is overlooked

### 2026-12-29 — The form always shows who the next search asks, beside the Search button
Why: the effect of each choice under Where is visible before anything is sent. In the form it cannot be taken for the result of the last search.
Rejected: showing it only from the search on; only on a first visit; above the job list, where one place would have two meanings.
By: user (brainstorming-planner) · revisit if: the form gets too long

### 2026-12-29 — Before a search, the form names who is asked and who is not, without what each gets
Why: the form above already shows the titles, place, and filters. For a source that is left out, it says what would include it.
Rejected: also listing what each source gets, which is long in the narrow pane.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-29 — The text for a first visit to Find jobs no longer lists the sources
Why: the form lists them now. What is sent, that the profile never goes to a job board, and how the comparison works stay.
Rejected: leaving the text as it is.
By: user (brainstorming-planner) · revisit if: never

### 2026-12-30 — When the profile holds too little for an application question, the app asks the owner and then writes
Why: questions such as "Describe a time you…" need a real story, and a CV profile rarely holds one. The app names the experience that fits best and asks a few short questions; the answer uses only the profile and what the owner typed.
Rejected: the owner always writes notes first, without help finding the fitting experience; answers from the profile alone, which are thin for such questions.
By: user (brainstorming-planner) · revisit if: the app asks for details that the profile already holds

### 2026-12-30 — Application questions are pasted as one block, and the app splits them
Why: rules such as "answer only one" or "four paragraphs or less" stay with the questions, and the app can say which question the owner's experience supports best. The owner chooses.
Rejected: adding one question at a time, which saves an AI run but gives no help choosing.
By: user (brainstorming-planner) · revisit if: questions are often split wrongly

### 2026-12-30 — Details typed for an answer stay with the application, and one button saves them as a story for reuse
Why: similar questions come up at other companies. Nothing gets into the profile without a click.
Rejected: keeping them only with the application; always saving them, which fills the profile with rough notes.
By: user (brainstorming-planner) · revisit if: the button is never used

### 2026-12-30 — Saved stories have their own list in the profile, and only Questions uses them
Why: analyses, letters, CVs, and the job comparison stay as they are, and saving a story does not make an analysis look outdated.
Rejected: using them in letters too; treating them as part of the profile everywhere.
By: user (brainstorming-planner) · revisit if: letters stay too general although a fitting story is saved

### 2026-12-30 — Questions is built as two stories: first the view, then stories for reuse
Why: the first one can already be used for real applications, and each fits one session and one commit.
Rejected: one larger plan with both.
By: user (brainstorming-planner) · revisit if: never
