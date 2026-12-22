# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- 2026-12-21: First working slice. Setup connects to Claude Code and picks a model and effort level; a CV in PDF form becomes an editable profile; a posting from a link or pasted text gets an analysis of the company, the role, your fit, and the hurdles; every analysis is saved with its date and the posting text. Light and dark themes. Gemini CLI is not supported yet.
- 2026-12-21: Project kickoff. Settled the base decisions: SvelteKit with TypeScript and pnpm, data in the browser (IndexedDB), and AI through a local bridge to Claude Code and Gemini CLI. Scoped the first slice as setup, profile from CV, posting analysis, and a saved record. See [DECISIONS.md](DECISIONS.md).
