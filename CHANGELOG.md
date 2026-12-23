# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- 2026-12-23: The backup reminder is now a **Not backed up** button at the top of every page, so you see it wherever you work and not only in Applications. It opens a short note with a link to the download in Settings, and it disappears as soon as a backup is made or restored. On a phone it shows only its icon. The rule for when it appears is the same as before. In windows up to 1024 px wide the tabs now always take their own row, so the open tab stays attached to its page. apply now needs Chrome 129 or later, because the note is placed with the CSS property `position-area`. Technically: `src/lib/ui/BackupReminder.svelte` listens through `watchBackup` in `src/lib/storage/db.ts`, and a browser test checks the header at window widths from 360 to 1280 px.
- 2026-12-22: The theme button names the theme it switches to, with a moon or a sun beside it: **Dark theme** while the app is light, **Light theme** while it is dark. It is now plain lettering on the cover, so it no longer looks like a tab or a button on the page.
- 2026-12-22: A new look, and a clearer way through the app. Four tabs lead to New posting, Applications (called Records before), Profile and CV, and Settings, and every page says what it is for. A finished analysis opens as an application that names its next step. Analysis, letter, and CV are three views of it, and a text keeps being written while you look at the other document. Profile and CV has six sections, with your CV beside them: click a part to edit it. The photo and the CV details are there too. Letters and CVs look the same as before. Bookmarks to the old CV details and documents pages no longer work.
- 2026-12-22: Setup is two steps instead of three. No AI provider is preselected, and after you choose one you check its connection in the same step. Choosing another provider or leaving the page cancels a check that is still running.
- 2026-12-22: apply is now a Chrome extension. A click on its icon opens it, and there is no server to start. A small helper, which Chrome starts for each task, runs Claude Code, fetches links, and prints PDFs. **To move your data,** download a backup in the old app before updating and restore it in the extension. `pnpm start` and `pnpm dev` are gone; see the README for `pnpm build` and `pnpm helper:install`.

### Fixed

- 2026-12-22: The CV preview on Profile and CV no longer shakes at certain window heights, and Chrome no longer lists `ResizeObserver` errors for it. The preview takes its height from its aspect ratio in `src/lib/ui/PagePreview.svelte`, not from its measured width, and a browser test covers it with visible scrollbars.
- 2026-12-22: Screenshot tests no longer fail at random because of the mouse pointer. It moves away before each picture, so a hover highlight cannot appear in one run and be missing from the next. The baselines are refreshed for the new look.
- 2026-12-22: A downloaded file is now named after the page you started it from. Before, switching between cover letter and CV while the file was being made could save the letter under the CV's name, or save nothing.
- 2026-12-22: The browser tests no longer time out on a busy machine, so a red run points at the app more reliably. Each test now gets 60 s instead of 20 s in `playwright.config.ts`; each assertion keeps its 5 s. The screenshot baselines are refreshed, and the ones for the extension tests are added.

### Added

- 2026-12-23: apply looks up the company on the web before each analysis, so recent news such as layoffs can reach the verdict. The application lists the findings under The company, each with a link labelled by the site it leads to. The run that searches gets the posting and never your profile, and the runs that get your profile cannot search. If the search fails or passes two minutes, you still get the analysis, marked as based on the posting only. Cover letters are told never to mention bad news about the company. Each analysis is now two AI runs, so it takes longer and uses more of your subscription. Technically: a new helper task `research` (`src/lib/server/tasks.ts`), not retried after an unusable answer; `src/lib/server/source-links.ts` replaces Gemini's redirect links with real addresses, drops a link that leads nowhere, and keeps one that Google answers with 429 or a server error. Saved applications and older backups still load. **After updating,** run `pnpm build` and `pnpm helper:install`, then reload the extension: the old helper does not work with the new version.
- 2026-12-22: Gemini as a second AI provider, through the Antigravity CLI and your Google subscription, with the models Helium and Neon. Choose it at first launch or switch in Settings. The AI gets no tools, and the copy that the CLI keeps of each conversation is deleted after every run. **After updating,** run `pnpm build` and `pnpm helper:install`, then reload the extension: the old helper does not work with the new version.
- 2026-12-22: [docs/security.md](docs/security.md) explains how apply handles postings with hidden instructions, what is not covered, and how to repeat the check.
- 2026-12-22: Records reminds you to back up when there are changes that are not in a backup and the last one is more than a week old or was never made.
- 2026-12-22: Cover letters and one-page CVs for each record, in German or English, in the owner's design or a plain one-column template, with or without the photo. Texts can be edited by hand or revised by request, with one step of undo. Download as PDF, PNG, or JPEG; PDFs need Chrome or Chromium. CV details hold the employers, titles, and dates, which the AI cannot change. Records can be marked as applied with a date. Backup and restore in Settings.
- 2026-12-21: First working slice. Setup connects to Claude Code and picks a model and effort level; a CV in PDF form becomes an editable profile; a posting from a link or pasted text gets an analysis of the company, the role, your fit, and the hurdles; every analysis is saved with its date and the posting text. Light and dark themes. Gemini CLI is not supported yet.
- 2026-12-21: Project kickoff. Settled the base decisions: SvelteKit with TypeScript and pnpm, data in the browser (IndexedDB), and AI through a local bridge to Claude Code and Gemini CLI. Scoped the first slice as setup, profile from CV, posting analysis, and a saved record. See [DECISIONS.md](DECISIONS.md).

### Security

- 2026-12-23: `domutils`, which `linkedom` brings in, is raised to 4.1 through an override in `pnpm-workspace.yaml`, so `pnpm audit` reports no known vulnerabilities. Remove the override once `linkedom` asks for `htmlparser2` 11 or later.
