# Prompt: turn the gaps found on 2026-12-24 into stories

Paste everything below the line into a session that runs `/m-skills:product-architect` in `decompose` mode. It writes stories. It does not write code.

---

Act as a Lead Product Architect. Cut the work below into small stories that the owner can go through one at a time. Each story later gets its own plan from `planning-architect` and is then built by `implementing-architect`. There is no technical plan yet, so state outcomes and constraints, and leave the technical approach to the plan of each story.

## What to produce

1. `docs/plans/roadmap.md`: one table with number, story, theme, depends on, and status (`open`, `planned`, `done`), in the order to build them. Below it, one paragraph on why this order.
2. `docs/plans/stories/NN-short-name.md`: one file per story, so that it can be pasted into a fresh session alone. Each holds: value, priority, depends on, acceptance criteria (Given / When / Then), out of scope, grey paths, trust boundaries, assistive path, and notes for implementation with file paths.

Rules for the cut:

- Five themes, at most four stories each. Every story changes something the owner can see. No setup, test-only, or cleanup stories.
- A story must be small enough to build, review, and commit in one session. Otherwise cut it again.
- Each theme starts with its thinnest useful story.
- Read before writing: `.claude/PROJECT-PROFILE.md` (above all "Recurring Propagation Sites"), `DECISIONS.md`, `docs/security.md`, `docs/plans/2026-12-22-slice-4.md`, and `docs/plans/2026-12-24-find-jobs.md`.
- Check the working tree first. Find jobs is new and not committed, and eight review findings on it were being fixed in another session on 2026-12-24. Do not write stories for those.

## Project context

- Stack: TypeScript, a Chrome extension with SvelteKit pages, IndexedDB, and a local Node helper that Chrome starts per task. The helper runs Claude Code or the Antigravity CLI.
- Design system: own primitives in `src/lib/ui/` on native elements, tokens in `src/lib/styles/tokens.css`. No stat-card dashboards, no scores.
- Test layers: Vitest (100% branches in `src/lib`), Playwright with screenshots in light and dark, axe.
- Gates, in order: `pnpm lint`, `pnpm check`, `pnpm test:coverage`, `pnpm build`, `pnpm test:e2e`, `pnpm audit`.
- `pnpm build` replaces the extension the owner is using. For trying things out, set `APP_PLY_DIST` to another folder.

## Guardrails (non-negotiable)

- Do not stage, commit, push, or branch. Leave changes unstaged.
- Never update screenshot baselines. That is the owner's step.
- Do not touch `notes/`. It holds the owner's personal documents.
- YAGNI: only what is described here. No new dependency without asking.
- Every story updates its docs (`README.md`, `CHANGELOG.md`, `DECISIONS.md`, `docs/security.md`) where they are affected.

## Starting point

The owner has analysed jobs with app-ply but has not sent an application with it yet. Applications will go out through company web forms, by email, and through portals such as LinkedIn and Indeed.

## The themes

### A. Read more from a posting

- Today `analysisSchema` (`src/lib/schemas.ts`) has no field for salary, application deadline, contact person, or reference number. Nothing tells the owner that a posting asks for a salary expectation or a start date.
- Wanted: show these facts in the application when the posting states them, and point out what the posting asks the applicant to include.
- Many job pages carry the posting as structured data (`<script type="application/ld+json">`, type `JobPosting`), which can also hold `baseSalary` and `validThrough`. `src/lib/server/fetch-posting.ts` removes all scripts before reading. Tested on 2026-12-24 with a made-up page whose text existed only there: `readableText` returned 0 characters, so the link would fail as unreadable.
- Wanted: use that data when the page itself has too little text, and take deadline and salary from it.

### B. Check what the AI claims

- `src/lib/documents/build-cv.ts` protects employers, titles, dates, and skills in code. Letter text, CV summary, and bullets are protected only by the prompt.
- Wanted: without another AI run, mark every number in those texts that is not in the profile text or the CV details.
- A number that appears only in the posting is still marked, and the mark says so: "five years of experience" copied from the posting is exactly the risk.
- Cover number formats (`1.000`, `1,000`, `20 %`) and decide openly whether number words are covered.

### C. After applying

- `status` in `recordSchema` knows only `considering` and `applied`. The app says to enter the date "so you know later when to follow up", and then "Nothing is left to do here".
- Decided: an outcome (waiting, interview, offer, rejected, withdrawn), each with its date; one notes field; a follow-up date. Applications without a reply move up in the list after a time the owner chooses. Shown in the app only, no notifications.
- Decided: keep the PDF files that were sent. Today documents can still be edited after applying, and the photo is read from the profile, so an old application changes with it.
- Constraints for the PDFs: `listRecords` loads every record at once, so files do not belong inside a record. Backups are one JSON file limited by `BACKUP_MAX` (200 MB) and must contain the files. A template can change later, so a file cannot be made again reliably.
- If the PDF cannot be made, the application is still marked as applied, and the page says that the copy is missing and offers to try again.

### D. Keep things current

- Find jobs says when ratings are older than the profile. Applications do not, and a saved application has no way to be analysed again, for example after a profile change or a failed company lookup.
- The Find jobs list does not show which jobs were already analysed or applied for. Only an opened job says so, and only when the address is identical (`findRecordByUrl`). The same job on another board looks new.
- Wanted: a notice and "Analyse again" on an application that keeps its letter, CV, and dates; and a mark in the list, also for the same job from another source.

### E. Jobs at startups

- The owner wants jobs that startups publish only on their own websites.
- Decided: an AI web search reads current rankings and suggests companies. The owner ticks the ones to follow and can add others. Jobs then come from each company's own public job list, without AI, and join the existing Find jobs list and comparison.
- This keeps the decision of 2026-12-24 against AI web search for jobs: the AI finds companies, never jobs.
- Tested on 2026-12-24, public and without a key:

  | System | Address | Result |
  |---|---|---|
  | Greenhouse | `https://boards-api.greenhouse.io/v1/boards/{name}/jobs?content=true` | works, has `application_deadline` |
  | Ashby | `https://api.ashbyhq.com/posting-api/job-board/{name}` | works, has plain text and remote |
  | Personio | `https://{name}.jobs.personio.de/xml` | works, XML |
  | Recruitee | `https://{name}.recruitee.com/api/offers/` | works |

- Of 13 companies from German startup rankings, 9 had an open list with jobs on Ashby or Personio under a name guessed from the company name. Not found: Stark, SWARM Biotactics, Neura Robotics, Agile Robots. A guessed name can belong to another company, so the owner confirms each match by seeing its website or its jobs.
- Not checked: the terms of use of these four interfaces, and their request limits. Put this into the first story of the theme.
- The rankings found measure funding and growth, not how good an employer is. The page must not suggest otherwise.

## Constraints that every story must respect

- Stored data and backups made earlier must still load. `recordSchema` and `analysisSchema` are strict, and a record that no longer matches is hidden, so new fields are optional. `tests/backup-slice-2.json` guards this.
- A new stored key goes into `exportAll`, `importAll`, and `backupSchema`, or it is missing from backups.
- A changed message between page and helper raises `PROTOCOL` in `src/lib/messages.ts`.
- Reuse: `updateRecord`, `findRecordByUrl`, and `listRecords` in `src/lib/storage/db.ts`; `nextStep` in `src/lib/next-step.ts`; `postForPdf` in `src/lib/api.ts`; `toPage` in `src/lib/documents/edit.ts`; `merge` and `arrange` in `src/lib/jobs.ts`; `getJson`, `inTurns`, `readJobs`, and `isFrom` in `src/lib/server/jobs/get-json.ts`; the task `research` in `src/lib/server/tasks.ts` as the pattern for a search without the profile.
- `src/extension/manifest.ts` asks for Chrome 129, but the changelog says the page breaks need Chrome 145. Correct it in the first story that touches the manifest or the documents.

## Grey paths to cover

- A posting states no salary, deadline, or contact: show nothing, never a guess. A deadline that has passed.
- Structured data that is broken, comes several times on a page, or describes another job.
- The helper is missing, or a run is cancelled or closed halfway.
- Storage is full while a PDF is saved.
- "I have not applied yet" on an application that has an outcome and stored files.
- A followed company closes its job list, moves to another system, or has no open jobs. One that does not answer must not hide the others.
- Empty states: no suggestions, no followed companies, nothing to follow up.

## Trust boundaries

- New untrusted input: structured data in job pages, replies of four more job systems, and company names suggested by the AI. Treat all of it as plain data and show it as text.
- For Personio and Recruitee the company name becomes part of the host name. It must match a strict pattern, and requests go only to these four fixed hosts, without following redirects.
- The search for startups must not get the profile. It may get only what the owner typed for it. Follow `researchRequest`, which refuses a request that holds a profile.
- Nothing new leaves the computer in themes B, C, and D, except the existing AI runs that the owner starts.
- When a check fails, the feature leaves the item out and says so. It never shows it unchecked.

## Assistive path

- Every story can be completed with the keyboard alone. Use native elements first: radio buttons for the outcome, a date field for dates, checkboxes for companies.
- Saved, moved, and marked entries are announced through `notify` in `src/lib/ui/notifications.svelte.ts`. Marks never rely on colour alone.
- When a list is sorted again, the focus stays on the same application.

## Not part of this work

- Filling in application forms. `docs/plans/2026-12-22-slice-4.md` covers it. Give it a row in the roadmap that points to that plan, and say where it fits in the order. Do not rewrite it.
- System notifications, statistics, and scores.
- AI web search for jobs, and reading LinkedIn, StepStone, or Indeed.
- Blocking a download because of a marked number.
- Encrypted or automatic backups.

## Ask the owner before writing the stories

Ask these in one round, with a recommendation for each:

1. The order. Recommended: A, B, C, D, E, because no application has been sent yet and A and B help to send the first one.
2. After how many days without a reply an application moves up, as the starting value.
3. Whether "Analyse again" replaces the old analysis or keeps it beside the new one.
4. Whether applications by email need a story of their own: a short email text, and one PDF with letter, CV, and certificates. Earlier plans left merging out.

Do not ask again about anything marked "Decided". Log the answers in `DECISIONS.md`.

## Done when

- `docs/plans/roadmap.md` and all story files exist, and every point of themes A to E is in a story or named as left out.
- Every acceptance criterion can fail. Every path and name in a story was read in the repository, not remembered.
- The last line of the reply names the first story and the command that plans it.
