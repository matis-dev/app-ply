# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- 2026-12-22: apply is now a Chrome extension. A click on its icon opens it, and there is no server to start. A small helper, which Chrome starts for each task, runs Claude Code, fetches links, and prints PDFs. **To move your data,** download a backup in the old app before updating and restore it in the extension. `pnpm start` and `pnpm dev` are gone; see the README for `pnpm build` and `pnpm helper:install`.

### Fixed

- 2026-12-22: The browser tests no longer time out on a busy machine, so a red run points at the app more reliably. Each test now gets 60 s instead of 20 s in `playwright.config.ts`; each assertion keeps its 5 s. The screenshot baselines are refreshed, and the ones for the extension tests are added.

### Added

- 2026-12-22: Records reminds you to back up when there are changes that are not in a backup and the last one is more than a week old or was never made.
- 2026-12-22: Cover letters and one-page CVs for each record, in German or English, in the owner's design or a plain one-column template, with or without the photo. Texts can be edited by hand or revised by request, with one step of undo. Download as PDF, PNG, or JPEG; PDFs need Chrome or Chromium. CV details hold the employers, titles, and dates, which the AI cannot change. Records can be marked as applied with a date. Backup and restore in Settings.
- 2026-12-21: First working slice. Setup connects to Claude Code and picks a model and effort level; a CV in PDF form becomes an editable profile; a posting from a link or pasted text gets an analysis of the company, the role, your fit, and the hurdles; every analysis is saved with its date and the posting text. Light and dark themes. Gemini CLI is not supported yet.
- 2026-12-21: Project kickoff. Settled the base decisions: SvelteKit with TypeScript and pnpm, data in the browser (IndexedDB), and AI through a local bridge to Claude Code and Gemini CLI. Scoped the first slice as setup, profile from CV, posting analysis, and a saved record. See [DECISIONS.md](DECISIONS.md).
