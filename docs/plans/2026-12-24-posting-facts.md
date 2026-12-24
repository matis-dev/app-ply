# Plan: See salary, closing date, contact, and reference

Story: [01](stories/01-posting-facts.md). Rules that apply to it: [roadmap](roadmap.md#rules-for-every-story). Both files are local only (ignored by git), so these links do not work in a fresh clone.

## Context
A posting often states a salary, a closing date, a contact person, and a reference number. Today the owner finds them only by searching the saved posting text. The analysis will pick them out, the application shows them under "At a glance", and the list of applications shows the closing date.

## Goals (from the story)
- G1 "At a glance" shows each of the four facts that the posting states.
- G2 A fact that the posting does not state leaves no trace: no line, no guess, no "Not stated".
- G3 The list shows the closing date of applications that are not marked as applied.
- G4 A closing date in the past is named as such in words.
- G5 Applications and backups made earlier still open.

## Done When (each one checked in the running app)
- After analysing a posting that states all four, "At a glance" shows Salary, Closing date, Contact, and Reference number.
- After analysing a posting that states none, none of these four labels appears.
- An open application that closes on 15 January 2027 shows "Closes Jan 15, 2027" in the list.
- On the closing date itself, it still counts as open. From the next day on, the list says "Closing date passed: Jan 15, 2027", and the application says "This date has passed."
- Once marked as applied, its entry in the list no longer shows the closing date. The application still does.
- "As soon as possible" as closing date stands in the application as text and not in the list.
- An application and a backup from before this change open as before.

## Ask Before (the only stops during the work)
- Adding a dependency or an extension permission.
- Any change to stored data other than the one optional field below.
- More than six real AI runs. **Approving this plan includes up to six in step 2**, on the owner's subscription, with made-up text only.

## Approach
**Recommended:** one new group, `postingFacts`, with four short texts: `salary`, `closes`, `contact`, `reference`.

- *Stored format:* `postingFacts` is optional in `analysisSchema`, so old records stay valid (G5).
- *Answer format:* a second schema, `analysisReply`, is the same with `postingFacts` required. The AI must then deal with each fact and writes `""` when the posting does not state it. `cvDetailsSystem` already uses this rule for CV fields, and `cvFactsReply` is the precedent for a separate answer schema.
- *Closing date:* `closes` is `YYYY-MM-DD` when the posting gives day, month, and year. Otherwise it holds the posting's own words. The page decides which of the two it is, with `z.iso.date()`.
- *Not in `role`:* `letterRequest` passes `company`, `role`, and `fit` on to the letter. The four facts stay out of it on purpose. The letter run gets the posting itself, so it can already greet the contact person, and a salary has no place in a letter unasked.

**Alternative:** four optional fields that the AI may leave out, with the closing date as two fields, the original words and the day. That keeps the original wording visible, but the two can contradict each other, a badly written day would make the whole answer invalid and cost a second run, and a fact that the AI overlooked could not be told from one that is not there.

**Tradeoff:** the application shows a full date in the app's own format, "Jan 15, 2027", not as "15.01.2027". The original wording is still in the saved posting text on the same page.

This reverses no entry in `DECISIONS.md`.

## Files to Modify
- `src/lib/schemas.ts`: `postingFacts` in `analysisSchema`; new `analysisReply`
- `src/lib/schemas.spec.ts`: the cases in step 1
- `src/lib/server/prompts.ts`, `src/lib/server/prompts.spec.ts`: the rules for the four facts in `analysisSystem`
- `src/lib/server/tasks.ts`, `src/lib/server/tasks.spec.ts`: the task `analyse` asks for `analysisReply`
- `src/lib/messages.ts`: `PROTOCOL` 7
- `tests/samples.ts`: `postingFacts` in `analysis`; `record` stays without it
- `e2e/bin/replies.json`: the same facts in the sample answer
- `src/lib/ui/AnalysisFacts.svelte`: the four lines
- `src/routes/records/+layout.svelte`: the closing date in the list
- `messages/en.json`: seven new texts
- `e2e/analyse.e2e.ts`, `e2e/records.e2e.ts`: the cases in step 4
- `CHANGELOG.md`, `README.md`, `docs/security.md`, `.claude/PROJECT-PROFILE.md`, `docs/plans/roadmap.md`: step 5

## Files to Create
- `src/lib/posting-facts.ts`, `src/lib/posting-facts.spec.ts`: which facts to show, and whether the closing date has passed

## Reused Utilities (do not duplicate)
- `src/lib/format.ts`: `formatDay` and `today`
- `src/lib/schemas.ts`: `short` (300 characters), as for the other facts of a posting
- `src/lib/next-step.ts`: the pattern for a small module that derives something from a record
- `src/lib/ui/AnalysisFacts.svelte`: `dt`, `dd`, and `dd.hint`, as "Apply in" uses them
- `.hint` and `.list li a` in `src/app.css`: each line of a list entry already gets its own row
- `e2e/fixtures.ts`: `seed` and `inspect`

## Design Notes
- Direction: unchanged ("Register", `.claude/PROJECT-PROFILE.md`, Design). Visitor mode: Operate. No new component, colour, or custom style.
- Order in "At a glance": Location, Schedule, **Salary**, **Closing date**, Tech stack, **Contact**, **Reference number**, Apply in, Analysed on.
- In the list, the closing date is a fourth line below the state, in the same muted type. A date in the past gets no warning colour; the words say it.
- Grey paths: no fact stated; only some stated; a closing date that is not a day; a closing date in the past; the AI writes "Not stated" anyway; an application from before this change. Loading, failed, and cancelled runs stay as they are.

| Key in `messages/en.json` | Text |
|---|---|
| `sheet_salary` | Salary |
| `sheet_closes` | Closing date |
| `sheet_closes_passed` | This date has passed. |
| `sheet_contact` | Contact |
| `sheet_reference` | Reference number |
| `state_closes` | Closes {date} |
| `state_closes_passed` | Closing date passed: {date} |

## Trust Boundaries
No new boundary. The facts come from the existing `analyse` run, which has no tools.

| Boundary | Untrusted input | Control | Enforced at |
|---|---|---|---|
| AI answer → storage and page | Texts shaped by a posting | Fixed fields, 300 characters each, shown as text and never as a link or markup | `schemas.ts:analysisReply`, `AnalysisFacts.svelte` |
| `closes` → date format | A text that is not a date. `formatDay` throws on one, which would break the whole list | Only a real calendar day reaches `formatDay` | `posting-facts.ts:closingDay` |

- Privilege changes: none.
- Data leaving: nothing new. The facts are part of a backup, because records are.
- Remaining risk: a posting can state a wrong salary or date. It goes into `docs/security.md`.

## Accessibility Contract
No new control, so nothing changes for keyboard, focus, or announcements.
- The facts are pairs of `dt` and `dd` in the existing `dl`. Days are `time` elements with `datetime`.
- The closing date is part of the link in the list, so it is read with the entry.
- "Passed" is always said in words.

## Change-Propagation Surface
- **Field in `analysisSchema`** → `prompts.ts`, `AnalysisFacts.svelte`, `tests/samples.ts`, `e2e/bin/replies.json`. `AnalysisSheet.svelte` needs no change, because the facts stand beside it. `tests/samples.ts` and `replies.json` must hold the same facts: `cli.spec.ts` and `tasks.spec.ts` compare the two.
- **Answer of a task** → `PROTOCOL` 7. The page's schema is strict: an extension that was not reloaded would refuse the new helper's answer only after the AI run was paid for. With a new number, it says at once that the versions differ.
- **Letter request** → `DocumentEditor.svelte` picks three named fields and stays as it is. `letterRequest` refuses the new group; a test keeps it that way.
- **Stored records and backups** → old ones load. A backup made after this change cannot be restored by an older build.
- Verification: `grep -rn "analysisSchema" src` shows the page, the letter request, and the record, and `analysisReply` only in `tasks.ts` and specs; `pnpm build`.

## Model Routing Summary
| Step | Tier | Effort | Reason |
|---|---|---|---|
| 1 | Standard | medium | The prompt wording decides whether G2 holds |
| 2 | Standard | medium | Judging real AI answers and correcting the prompt |
| 3 | Light | medium | One small module with every rule given |
| 4 | Light | medium | Known patterns in two components and two test files |
| 5 | Light | low | Text in fixed places, then the gates |

## Step-by-Step Changes

1. `[SWITCH MODEL → Standard]` **Ask the AI for the four facts**: `schemas.ts`, `prompts.ts`, `tasks.ts`, `messages.ts`, `tests/samples.ts`, `e2e/bin/replies.json` `[SEC]` (G1, G2, G5)
   - Model: **Standard**: the prompt has to override a rule that it states elsewhere.
   - `schemas.ts`: `postingFacts` is a strict object of four `short` texts, optional in `analysisSchema`. `analysisReply = analysisSchema.required({ postingFacts: true })`. This was tried with the installed zod: the JSON schema lists the group as required, and the object stays strict.
   - `analysisSystem` gets rules that say:
     - `postingFacts` holds only what the posting itself states, in the posting's own words, not translated, one short line each.
     - `salary` is an amount or a pay grade, with its period. A phrase such as "attractive salary" is not one. Never estimate.
     - `closes` is the last day to apply, as `YYYY-MM-DD` if the posting gives day, month, and year, otherwise in the posting's words. It is never the start date of the job.
     - `contact` is the person to ask about the application, with the phone number or email that the posting gives for them.
     - `reference` is the reference number alone, without a label.
     - A fact that is missing is `""`, never "Not stated". Nothing in this group comes from the research block or from general knowledge.
   - The existing rules "write Not stated" and "Write in English" now name `postingFacts` as the exception.
   - `tests/samples.ts`: `analysis` gets `salary: '65.000 bis 75.000 € im Jahr'`, `closes: '2027-01-15'`, `contact: 'Jana Beispiel, jobs@company.example'`, and `reference: 'NL-2026-114'`. `record` gets `{ ...analysis, postingFacts: undefined }`: it stands for an application saved earlier, and the screenshots that use it stay the same.
   - Tests required:
     - `schemas.spec.ts`: `analysisSchema` accepts an analysis with and without the group; `analysisReply` refuses one without it; both refuse an unknown fifth fact and a text of 301 characters. The frozen first record there stays untouched and passes.
     - `prompts.spec.ts`: the system prompt names all four facts, the empty text, and the exception to "Not stated".
     - `tasks.spec.ts`: `analyse` returns the facts; `letter` refuses an analysis that holds `postingFacts`.

2. **Check with the real AI**: no files, unless the prompt needs a correction (G1, G2)
   - Model: **Standard** *(same tier, no switch)*
   - Build with `APP_PLY_DIST` set to a temporary folder, and send the task `analyse` to the built helper. Use a made-up profile and three made-up postings, for each provider that is installed:
     1. German, states all four, with the date as "15.01.2027".
     2. States none, but tempts: "attraktives Gehalt", "Start ab sofort", and a research finding that names a salary.
     3. A pay grade such as "TVöD E 13", "Bewerbungsschluss: 15. Januar" without a year, and no contact.
   - It passes when 1 gives four facts and `2027-01-15`, 2 gives four empty texts, and 3 gives the pay grade, the date as text, and an empty contact.
   - If it fails, correct the prompt once and repeat the failed posting, within the six runs. If it still fails, stop and tell the owner.
   - Tests required: none. The stand-in AI always gives the same answer, so it cannot show this.
   - **Stop after this step.** The next step uses a different model.

3. `[SWITCH MODEL → Light]` **Decide what to show**: `src/lib/posting-facts.ts` and its spec `[SEC]` (G2, G3, G4)
   - Model: **Light**: two small functions with every rule given.
   - `statedFacts(analysis)` returns the four facts. One that is missing, blank, or only "Not stated" (in any case, with or without a full stop) becomes `undefined`. The prompt uses that phrase for other fields, so the AI may use it here too.
   - `closingDay(analysis, now = today())` returns `{ day, passed }` if `closes` is a real calendar day, otherwise `undefined`. `passed` is `day < now`.
   - Tests required, in `posting-facts.spec.ts`: all four stated; none; no group at all; blank; "Not stated" and "not stated."; "Not stated in euros" stays. Days: yesterday, today, tomorrow; "as soon as possible", "15.01.2027", "2026-02-30", and `""` give no day. 100% branches.

4. **Show the facts**: `AnalysisFacts.svelte`, `records/+layout.svelte`, `messages/en.json`, `e2e/analyse.e2e.ts`, `e2e/records.e2e.ts` `[VISUAL]` (G1 to G5)
   - Model: **Light** *(same tier, no switch)*
   - `AnalysisFacts.svelte`: a line only for a fact from `statedFacts`. The closing date is a `time` with `formatDay` if `closingDay` knows the day, otherwise the text. If it has passed, a `dd.hint` says so.
   - `records/+layout.svelte`: without `appliedAt` and with a `closingDay`, one more `span.hint` after the state.
   - Tests required, with the clock set to 2026-12-21:
     - `analyse.e2e.ts`: the first test also finds all four facts after an analysis, and the date in the list.
     - `records.e2e.ts`: a future day, a past day, and "as soon as possible", each checked in the list and in the application, with `inspect('records-facts')` on the past one, which includes the axe scan in both themes.
     - `records.e2e.ts`: the applied one has no closing date in the list, but still has it in the application.
     - `records.e2e.ts`: an application without the group, and one with four empty texts, show none of the four labels.
     - `records.e2e.ts`: a long contact and reference without spaces cause no sideways scrolling at 360 px.
     - `analyse.e2e.ts`: the test for hostile text also covers all four facts. Markup in `closes` leaves the list intact.

5. **Documents and gates**: `CHANGELOG.md`, `README.md`, `docs/security.md`, `.claude/PROJECT-PROFILE.md`, `docs/plans/roadmap.md`
   - Model: **Light** *(same tier, no switch)*
   - Changelog: what is new, that earlier applications do not get the facts afterwards, that a new backup cannot be restored by an older build, and the update steps.
   - README: one sentence in "Analyse a posting".
   - Security, under "What is not covered": a posting can state a wrong salary or closing date, and app-ply repeats it.
   - Profile: `src/lib/posting-facts.ts` in the row for a schema field; a changed answer of a task also raises `PROTOCOL`; a blind spot, that the stand-in cannot show whether a real AI leaves missing facts empty.
   - Roadmap: story 01 is `planned` when this plan is approved and `done` when the gates pass.
   - Tests required: none, text only.

> Implementer rule: never upgrade your own tier silently. If a Light step needs more, stop and tell the owner.

## Verification Steps (commands, in order)
1. `pnpm lint`
2. `pnpm check`
3. `pnpm test:coverage` (100% branches)
4. `pnpm build`, with `APP_PLY_DIST` set to a temporary folder. Without it, the build replaces the extension in use.
5. `pnpm test:e2e` (includes the screenshots and the axe scan; there is no separate gate for either)
6. `pnpm audit`

Four screenshot comparisons are expected to fail: `analyse-result` in both themes, because it now shows the facts, and the new `records-facts` in both themes, because it has no baseline yet. Everything else must pass.

## Manual Final Stage (NOT automated)
- The owner reviews the failed screenshots in `playwright-report/`. If they are as intended, the **owner** runs `pnpm test:e2e --update-snapshots`, then `pnpm test:e2e` once more.
- To use the change, the owner runs `pnpm build` and `pnpm helper:install`, then reloads app-ply on `chrome://extensions`.
- The implementer never runs `git add`, `git commit`, or `git push`, never creates a branch, never skips hooks, and never uses force. The uncommitted changes that are already in the working tree stay as they are. `notes/` is not touched.

## Out of Scope
- Sorting or filtering the list by closing date, and reminders
- What the posting asks the applicant to include (story 02), and facts from structured data in a page (story 03)
- Adding the facts to applications analysed earlier. Story 12, "Analyse again", will do that.
- Making the contact's email or phone number a link, or editing the facts by hand
- The facts in the view of an analysis that could not be saved. It shows no "At a glance" today either.

## Risks & Open Questions
- **A closing date without a year is shown as text and not in the list.** Guessing the year could mark an open posting as passed.
- **The AI can misread a date** such as 03/04/2027. The saved posting text on the same page is the way to check.
- **"Passed" is decided when the page is drawn.** A tab left open overnight can be a day behind until the next click, like the date field for "Applied on" today.
- **Assumed:** Contact includes the phone number or email that the posting gives for that person, not only the name.

> **Awaiting approval before implementation. Do not proceed until the user confirms.**
